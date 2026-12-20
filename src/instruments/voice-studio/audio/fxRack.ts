import type { FxRackState, SongState } from '../state/types';
import { getSharedReverbImpulse } from './synthVoices';

const SHAPER_CURVE_CACHE = new Map<string, Float32Array<ArrayBuffer>>();

function getCachedDriveCrushCurve(
  drive: number,
  crush: number
): Float32Array<ArrayBuffer> {
  const driveBucket = Math.round(Math.min(1, Math.max(0, drive)) * 40);
  const crushBucket = Math.round(Math.min(1, Math.max(0, crush)) * 32);
  const key = `${driveBucket}:${crushBucket}`;

  const cached = SHAPER_CURVE_CACHE.get(key);
  if (cached) return cached;

  const n = 1025;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const d = driveBucket / 40;
  const c = crushBucket / 32;
  const k = 1 + d * 18;
  const norm = Math.tanh(k);
  // Step levels from smooth 256 levels down to gritty 4-bit (12 levels)
  const quantSteps = c > 0.01 ? Math.max(6, Math.round(96 * Math.pow(1 - c, 2.2))) : 0;

  for (let i = 0; i < n; i++) {
    let x = (i * 2) / (n - 1) - 1;
    if (d > 0.005) {
      x = Math.tanh(x * k) / norm;
    }
    if (quantSteps > 0) {
      x = Math.round(x * quantSteps) / quantSteps;
    }
    curve[i] = x;
  }

  SHAPER_CURVE_CACHE.set(key, curve);
  return curve;
}

/**
 * Bypassable Insert & Master FX Rack for Voice 3D Studio v2.0.
 * - Cached WaveShaper curves for Drive + Bitcrusher (true dry bypass when both < 0.01).
 * - Multimode Master Filter (lowpass / highpass / bandpass) + linked drum filter.
 * - 4-Stage Allpass Phaser (disconnected when phaserWet < 0.01).
 * - Modulated Delay Flanger (disconnected when flangerWet < 0.01).
 * - Dual-mode Tempo-Synced Stereo Delay (Ping-Pong vs Warm Tape Echo with wow/flutter).
 * - Stereo Algorithmic Convolver Reverb.
 */
export class VoiceStudioFxRack {
  private ctx: AudioContext;
  public readonly melodicInput: GainNode;
  public readonly drumsInput: GainNode;
  public readonly vocalsInput: GainNode;

  private melodicFilter: BiquadFilterNode;
  private drumsFilter: BiquadFilterNode;
  private preDriveSum: GainNode;

  // Drive / Bitcrusher stage (true dry bypass when inactive)
  private shaperNode: WaveShaperNode;
  private postDriveSum: GainNode;
  private shaperActive: boolean = false;
  private lastShaperKey: string = '';

  // Phaser branch
  private phaserStages: BiquadFilterNode[] = [];
  private phaserFeedback: GainNode;
  private phaserWetGain: GainNode;
  private phaserLfo: OscillatorNode;
  private phaserLfoGain: GainNode;
  private phaserConnected: boolean = false;

  // Flanger branch
  private flangerDelay: DelayNode;
  private flangerFeedback: GainNode;
  private flangerWetGain: GainNode;
  private flangerLfo: OscillatorNode;
  private flangerLfoGain: GainNode;
  private flangerConnected: boolean = false;

  // Delay / Tape Echo send
  private delaySendGain: GainNode;
  private delayLp: BiquadFilterNode;
  private delayLeft: DelayNode;
  private delayRight: DelayNode;
  private delayFeedback: GainNode;
  private tapeWowLfo: OscillatorNode;
  private tapeWowGain: GainNode;

  // Reverb send
  private reverbConvolver: ConvolverNode;
  private reverbWetGain: GainNode;

  // Diff cache
  private lastFilterType: FxRackState['filterType'] = 'lowpass';
  private lastCutoff: number = -1;
  private lastRes: number = -1;
  private lastDelaySend: number = -1;
  private lastDelayMode: FxRackState['delayMode'] = 'pingPong';
  private lastReverbWet: number = -1;
  private lastBpm: number = -1;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    const now = ctx.currentTime;

    this.melodicInput = ctx.createGain();
    this.drumsInput = ctx.createGain();
    this.vocalsInput = ctx.createGain();

    this.melodicFilter = ctx.createBiquadFilter();
    this.melodicFilter.type = 'lowpass';

    this.drumsFilter = ctx.createBiquadFilter();
    this.drumsFilter.type = 'lowpass';
    this.drumsFilter.Q.setValueAtTime(0.7, now);

    this.preDriveSum = ctx.createGain();
    this.postDriveSum = ctx.createGain();

    this.melodicInput.connect(this.melodicFilter);
    this.vocalsInput.connect(this.melodicFilter);
    this.drumsInput.connect(this.drumsFilter);

    this.melodicFilter.connect(this.preDriveSum);
    this.drumsFilter.connect(this.preDriveSum);

    // Start in clean dry bypass (preDriveSum -> postDriveSum directly)
    this.shaperNode = ctx.createWaveShaper();
    this.shaperNode.oversample = '2x';
    this.preDriveSum.connect(this.postDriveSum);

    // Dry path reaches destination
    this.postDriveSum.connect(destination);

    // 4-Stage Allpass Phaser (kept disconnected until phaserWet >= 0.01)
    const centerFreqs = [380, 760, 1520, 3040];
    for (let i = 0; i < 4; i++) {
      const ap = ctx.createBiquadFilter();
      ap.type = 'allpass';
      ap.frequency.setValueAtTime(centerFreqs[i], now);
      ap.Q.setValueAtTime(0.85, now);
      this.phaserStages.push(ap);
      if (i > 0) {
        this.phaserStages[i - 1].connect(ap);
      }
    }
    this.phaserFeedback = ctx.createGain();
    this.phaserFeedback.gain.setValueAtTime(0.42, now);
    this.phaserStages[3].connect(this.phaserFeedback);
    this.phaserFeedback.connect(this.phaserStages[0]);

    this.phaserWetGain = ctx.createGain();
    this.phaserWetGain.gain.setValueAtTime(0, now);
    this.phaserStages[3].connect(this.phaserWetGain);
    this.phaserWetGain.connect(destination);

    this.phaserLfo = ctx.createOscillator();
    this.phaserLfo.type = 'sine';
    this.phaserLfo.frequency.setValueAtTime(0.7, now);
    this.phaserLfoGain = ctx.createGain();
    this.phaserLfoGain.gain.setValueAtTime(650, now);
    this.phaserLfo.connect(this.phaserLfoGain);
    for (const ap of this.phaserStages) {
      this.phaserLfoGain.connect(ap.frequency);
    }
    this.phaserLfo.start(now);

    // Flanger (kept disconnected until flangerWet >= 0.01)
    this.flangerDelay = ctx.createDelay(0.05);
    this.flangerDelay.delayTime.setValueAtTime(0.0035, now);
    this.flangerFeedback = ctx.createGain();
    this.flangerFeedback.gain.setValueAtTime(0.48, now);
    this.flangerDelay.connect(this.flangerFeedback);
    this.flangerFeedback.connect(this.flangerDelay);

    this.flangerWetGain = ctx.createGain();
    this.flangerWetGain.gain.setValueAtTime(0, now);
    this.flangerDelay.connect(this.flangerWetGain);
    this.flangerWetGain.connect(destination);

    this.flangerLfo = ctx.createOscillator();
    this.flangerLfo.type = 'sine';
    this.flangerLfo.frequency.setValueAtTime(0.35, now);
    this.flangerLfoGain = ctx.createGain();
    this.flangerLfoGain.gain.setValueAtTime(0.0022, now);
    this.flangerLfo.connect(this.flangerLfoGain);
    this.flangerLfoGain.connect(this.flangerDelay.delayTime);
    this.flangerLfo.start(now);

    // Stereo Ping-Pong / Tape Echo Delay
    this.delaySendGain = ctx.createGain();
    this.delaySendGain.gain.setValueAtTime(0.3, now);

    const delayHp = ctx.createBiquadFilter();
    delayHp.type = 'highpass';
    delayHp.frequency.setValueAtTime(280, now);

    this.delayLp = ctx.createBiquadFilter();
    this.delayLp.type = 'lowpass';
    this.delayLp.frequency.setValueAtTime(3900, now);

    this.delayLeft = ctx.createDelay(2.0);
    this.delayRight = ctx.createDelay(2.0);
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.setValueAtTime(0.38, now);

    this.tapeWowLfo = ctx.createOscillator();
    this.tapeWowLfo.type = 'sine';
    this.tapeWowLfo.frequency.setValueAtTime(0.55, now);
    this.tapeWowGain = ctx.createGain();
    this.tapeWowGain.gain.setValueAtTime(0, now);
    this.tapeWowLfo.connect(this.tapeWowGain);
    this.tapeWowGain.connect(this.delayLeft.delayTime);
    this.tapeWowLfo.start(now);

    const merger = ctx.createChannelMerger(2);
    this.postDriveSum.connect(this.delaySendGain);
    this.delaySendGain.connect(delayHp);
    delayHp.connect(this.delayLp);
    this.delayLp.connect(this.delayLeft);
    this.delayLeft.connect(this.delayRight);
    this.delayRight.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayLp);

    this.delayLeft.connect(merger, 0, 0);
    this.delayRight.connect(merger, 0, 1);
    merger.connect(destination);

    // Stereo Convolver Reverb
    this.reverbConvolver = ctx.createConvolver();
    this.reverbConvolver.buffer = getSharedReverbImpulse(ctx);
    this.reverbWetGain = ctx.createGain();
    this.reverbWetGain.gain.setValueAtTime(0.34, now);

    this.postDriveSum.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbWetGain);
    this.reverbWetGain.connect(destination);
  }

  public syncParameters(
    state: SongState,
    targetTime: number,
    immediate: boolean = false
  ): void {
    const tau = immediate ? 0.006 : 0.032;
    const sd = state.soundDesign;
    const fx = state.fx;
    const bpm = state.transport.bpm;

    // 1. Multimode Filter
    if (fx.filterType !== this.lastFilterType) {
      this.lastFilterType = fx.filterType;
      this.melodicFilter.type = fx.filterType;
    }

    if (sd.filterCutoff !== this.lastCutoff) {
      this.lastCutoff = sd.filterCutoff;
      this.melodicFilter.frequency.setTargetAtTime(sd.filterCutoff, targetTime, tau);
      const drumCut =
        fx.filterType === 'highpass'
          ? 18000
          : Math.min(18000, Math.max(360, sd.filterCutoff * 1.85));
      this.drumsFilter.frequency.setTargetAtTime(drumCut, targetTime, tau);
    }

    if (sd.filterResonance !== this.lastRes) {
      this.lastRes = sd.filterResonance;
      this.melodicFilter.Q.setTargetAtTime(sd.filterResonance, targetTime, tau);
    }

    // 2. Drive + Bitcrusher (cached WaveShaper + true dry bypass when off)
    const needsShaper = fx.drive >= 0.01 || fx.bitcrush >= 0.01;
    if (needsShaper) {
      const shaperKey = `${Math.round(fx.drive * 40)}:${Math.round(fx.bitcrush * 32)}`;
      if (shaperKey !== this.lastShaperKey) {
        this.lastShaperKey = shaperKey;
        this.shaperNode.curve = getCachedDriveCrushCurve(fx.drive, fx.bitcrush);
        this.shaperNode.oversample = fx.bitcrush >= 0.05 ? 'none' : '2x';
      }
      if (!this.shaperActive) {
        this.shaperActive = true;
        try {
          this.preDriveSum.disconnect(this.postDriveSum);
        } catch {
          // Ignore
        }
        this.preDriveSum.connect(this.shaperNode);
        this.shaperNode.connect(this.postDriveSum);
      }
    } else if (this.shaperActive) {
      this.shaperActive = false;
      try {
        this.preDriveSum.disconnect(this.shaperNode);
        this.shaperNode.disconnect(this.postDriveSum);
      } catch {
        // Ignore
      }
      this.preDriveSum.connect(this.postDriveSum);
    }

    // 3. Bypassable 4-Stage Phaser
    const wantPhaser = fx.phaserWet >= 0.01;
    if (wantPhaser && !this.phaserConnected) {
      this.phaserConnected = true;
      this.postDriveSum.connect(this.phaserStages[0]);
    } else if (!wantPhaser && this.phaserConnected) {
      this.phaserConnected = false;
      try {
        this.postDriveSum.disconnect(this.phaserStages[0]);
      } catch {
        // Ignore
      }
    }
    if (wantPhaser) {
      this.phaserWetGain.gain.setTargetAtTime(fx.phaserWet, targetTime, tau);
      this.phaserLfo.frequency.setTargetAtTime(fx.phaserRate, targetTime, tau);
    } else {
      this.phaserWetGain.gain.setTargetAtTime(0, targetTime, 0.01);
    }

    // 4. Bypassable Modulated Flanger
    const wantFlanger = fx.flangerWet >= 0.01;
    if (wantFlanger && !this.flangerConnected) {
      this.flangerConnected = true;
      this.postDriveSum.connect(this.flangerDelay);
    } else if (!wantFlanger && this.flangerConnected) {
      this.flangerConnected = false;
      try {
        this.postDriveSum.disconnect(this.flangerDelay);
      } catch {
        // Ignore
      }
    }
    if (wantFlanger) {
      this.flangerWetGain.gain.setTargetAtTime(fx.flangerWet, targetTime, tau);
      this.flangerLfo.frequency.setTargetAtTime(fx.flangerRate, targetTime, tau);
    } else {
      this.flangerWetGain.gain.setTargetAtTime(0, targetTime, 0.01);
    }

    // 5. Delay / Tape Echo
    if (sd.delaySend !== this.lastDelaySend) {
      this.lastDelaySend = sd.delaySend;
      this.delaySendGain.gain.setTargetAtTime(sd.delaySend, targetTime, tau);
    }

    if (fx.delayMode !== this.lastDelayMode) {
      this.lastDelayMode = fx.delayMode;
      const isTape = fx.delayMode === 'tapeEcho';
      this.delayLp.frequency.setTargetAtTime(isTape ? 2150 : 4100, targetTime, tau);
      this.tapeWowGain.gain.setTargetAtTime(isTape ? 0.0016 : 0, targetTime, tau);
      this.delayFeedback.gain.setTargetAtTime(isTape ? 0.46 : 0.36, targetTime, tau);
    }

    if (bpm !== this.lastBpm) {
      this.lastBpm = bpm;
      const dottedEighth = Math.min(1.5, (60 / bpm) * 0.75);
      const quarter = Math.min(1.5, 60 / bpm);
      this.delayLeft.delayTime.setTargetAtTime(dottedEighth, targetTime, 0.04);
      this.delayRight.delayTime.setTargetAtTime(quarter, targetTime, 0.04);
    }

    // 6. Reverb
    if (sd.reverbWet !== this.lastReverbWet) {
      this.lastReverbWet = sd.reverbWet;
      this.reverbWetGain.gain.setTargetAtTime(sd.reverbWet, targetTime, tau);
    }
  }

  public flushFeedback(now: number): void {
    this.delayFeedback.gain.cancelScheduledValues(now);
    this.delayFeedback.gain.setValueAtTime(0, now);
  }

  public restoreFeedback(now: number, delayMode: FxRackState['delayMode']): void {
    this.delayFeedback.gain.setTargetAtTime(
      delayMode === 'tapeEcho' ? 0.46 : 0.36,
      now,
      0.015
    );
  }

  public dispose(): void {
    for (const osc of [this.phaserLfo, this.flangerLfo, this.tapeWowLfo]) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore
      }
    }
    void this.ctx;
  }
}
