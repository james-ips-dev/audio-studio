/**
 * src/instruments/groovebox/audio/GrooveboxAudioEngine.ts
 *
 * Pure TypeScript 48kHz Web Audio DSP Engine & Sample-Accurate Lookahead Scheduler
 * for Groovebox v4.
 *
 * Strictly decoupled from React state:
 * - Zero `useState` updates on lookahead ticks or 60fps VU/Oscilloscope reads.
 * - Full 8-track synthesis (OSC 1 + OSC 2 FM + SUB 1 + SUB 2 + Noise + Filter + Drive + 3 Envs).
 * - Multi-step extendable note gates, ratchets (4 curves), Elektron conditions, P-locks, and micro-timing.
 * - Per-Track Clip Pointer Routing, Dual-Deck A/B Crossfader, Momentary Punch-In FX, Build & Drop.
 * - Internal Live Resampler, Master WAV Exporter, and 8-Track Stem Exporter.
 */

import { audioGuard } from '../../../core/audioGuard';
import {
  downloadAudioBlob,
  encodeWav16BitStereo,
} from '../../../shared-ui/WavExporter';
import { midiToFreq } from '../presets/factoryPresets';
import { getSynthModule, resolveTrackEngineId } from './synthModules/registry';
import type { SynthVoiceContext } from './synthModules/types';
import type {
  GrooveboxProject,
  KaossAxisDest,
  NoteEvent,
  PunchInFxType,
  RatchetCurve,
  StepData,
  TrackConfig,
  TrigCondition,
} from '../types';

export type StepPlayheadListener = (
  globalStep: number,
  trackSteps: number[]
) => void;

export interface PerformanceMixerOverrides {
  volumes: number[]; // 0..1 (neutral unity = 0.8 -> scalar 1.0x)
  pans: number[]; // -1..1 additive pan offset
  reverbSends: number[]; // 0..1 additive reverb send
  mutes: boolean[];
  solos: boolean[];
}

interface TrackChannelGraph {
  inputGain: GainNode;
  driveShaper: WaveShaperNode;
  driveToneFilter: BiquadFilterNode;
  driveConnected: boolean;
  lastDriveCurveKey: string;
  lastOversample: OverSampleType;
  eqLow: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  mmFilter: BiquadFilterNode;
  mmFilterLfo: OscillatorNode;
  mmFilterLfoGain: GainNode;
  phaserDryGain: GainNode;
  phaserWetGain: GainNode;
  phaserFeedbackGain: GainNode;
  phaserStages: BiquadFilterNode[];
  phaserLfo: OscillatorNode;
  phaserLfoGain: GainNode;
  phaserOut: GainNode;
  phaserConnected: boolean;
  flangerDryGain: GainNode;
  flangerWetGain: GainNode;
  flangerDelay: DelayNode;
  flangerFeedbackGain: GainNode;
  flangerLfo: OscillatorNode;
  flangerLfoGain: GainNode;
  flangerOut: GainNode;
  flangerConnected: boolean;
  echoDryGain: GainNode;
  echoWetGain: GainNode;
  echoDelay: DelayNode;
  echoFeedbackGain: GainNode;
  echoToneFilter: BiquadFilterNode;
  echoWowLfo: OscillatorNode;
  echoWowGain: GainNode;
  echoOut: GainNode;
  echoConnected: boolean;
  ppDryGain: GainNode;
  ppWetGain: GainNode;
  ppDelayL: DelayNode;
  ppDelayR: DelayNode;
  ppFeedbackGain: GainNode;
  ppFilter: BiquadFilterNode;
  ppOut: GainNode;
  ppConnected: boolean;
  sidechainGain: GainNode;
  panner: StereoPannerNode;
  faderGain: GainNode;
  reverbSendGain: GainNode;
  delaySendGain: GainNode;
  analyser: AnalyserNode;
  meterData: Float32Array<ArrayBuffer>;
}

const GROOVEBOX_DRIVE_CURVE_CACHE = new Map<string, Float32Array<ArrayBuffer>>();

function getCachedDriveCurve(
  amount: number,
  crushBits: number = 16
): { key: string; curve: Float32Array<ArrayBuffer> } {
  const amtBucket = Math.round(Math.max(0, Math.min(1.5, amount)) * 100);
  const bitsBucket = crushBits < 16 ? Math.round(Math.max(2, Math.min(12, crushBits)) * 2) / 2 : 16;
  const key = `${amtBucket}:${bitsBucket}`;
  const cached = GROOVEBOX_DRIVE_CURVE_CACHE.get(key);
  if (cached) return { key, curve: cached };

  const k = Math.max(0.01, amtBucket / 100) * 35;
  const n = 513;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const steps = bitsBucket < 16 ? Math.pow(2, bitsBucket) : 0;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    let y = ((1 + k) * x) / (1 + k * Math.abs(x));
    if (steps > 0) {
      y = Math.round(y * steps) / steps;
    }
    curve[i] = y;
  }
  GROOVEBOX_DRIVE_CURVE_CACHE.set(key, curve);
  return { key, curve };
}

function makeImpulseResponse(
  ctx: BaseAudioContext,
  durationSec: number = 1.8,
  decay: number = 2.6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  for (let i = 0; i < length; i++) {
    const env = Math.pow(1 - i / length, decay);
    left[i] = (Math.random() * 2 - 1) * env;
    right[i] = (Math.random() * 2 - 1) * env;
  }
  return impulse;
}

function makeNoiseBuffer(
  ctx: BaseAudioContext,
  type: 'white' | 'pink' | 'metallic'
): AudioBuffer {
  const length = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (type === 'white') {
      data[i] = white;
    } else if (type === 'pink') {
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 0.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.25;
    } else {
      // Metallic ring-modulated square-comb texture for hi-hats/cymbals
      const s1 = Math.sin(i * 0.31) > 0 ? 0.6 : -0.6;
      const s2 = Math.sin(i * 0.73) > 0 ? 0.6 : -0.6;
      const s3 = Math.sin(i * 1.19) > 0 ? 0.6 : -0.6;
      data[i] = (s1 * s2 + s3 + white * 0.45) * 0.5;
    }
  }
  return buffer;
}

export class GrooveboxAudioEngine {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private masterTiltLow: BiquadFilterNode | null = null;
  private masterTiltHigh: BiquadFilterNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;

  private reverbConvolver: ConvolverNode | null = null;
  private isConvolverConnected: boolean = true;
  private isEcoReverbConnected: boolean = false;
  private reverbEcoFeedback: GainNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedbackGain: GainNode | null = null;
  private delayReturnGain: GainNode | null = null;

  private trackChannels: TrackChannelGraph[] = [];
  private noiseBuffers: Record<'white' | 'pink' | 'metallic', AudioBuffer> | null =
    null;

  private projectRef: GrooveboxProject;
  private isPlaying: boolean = false;
  private isFillHeld: boolean = false;
  private isBuildDropHeld: boolean = false;
  private kaossActive: {
    x: number;
    y: number;
    targets: number[];
    master: boolean;
    xDest: KaossAxisDest;
    yDest: KaossAxisDest;
  } | null = null;
  private perfKaossActive: {
    x: number;
    y: number;
    targets: number[];
    master: boolean;
    xDest: KaossAxisDest;
    yDest: KaossAxisDest;
  } | null = null;
  private perfMixerOverrides: PerformanceMixerOverrides | null = null;
  private performanceOverridesActive: boolean = false;

  private schedulerTimer: number | null = null;
  private playheadRafId: number | null = null;
  private scheduledPlayheads: Array<{
    time: number;
    globalStep: number;
    trackSteps: number[];
    songCell: number | null;
  }> = [];
  private lastNotifiedGlobalStep: number = -1;
  private playheadTimeouts: Set<number> = new Set();
  private activeVoiceGains: Set<GainNode> = new Set();
  private activeVoicesByTrack: Array<Array<{ vca: GainNode; startTime: number }>> =
    Array.from({ length: 8 }, () => []);
  private activeVoiceOscs: Set<OscillatorNode> = new Set();
  private paramCache: Map<AudioParam, number> = new Map();
  private beatRepeatRate: '1/8' | '1/16' | '1/32' = '1/16';
  private liveAuditionUntilTime: number = 0;
  private nextStepTime: number = 0;
  private currentGlobalStep: number = 0;
  private loopCycleCount: number = 0;
  private prevStepTriggeredByTrack: boolean[] = Array(8).fill(false);
  private sustainedStepsRemaining: number[] = Array(8).fill(0);
  private lastMonophonicFreqByTrack: number[] = Array(8).fill(110);

  private playheadListeners: Set<StepPlayheadListener> = new Set();
  private clipCommitListeners: Set<
    (activeClips: string[], queuedClips: (string | null)[]) => void
  > = new Set();
  private songPlayheadListeners: Set<(cellIndex: number | null) => void> =
    new Set();
  private songPreviewListeners: Set<(patternId: string | null) => void> =
    new Set();
  private songModeActive: boolean = false;
  private songPreviewOnce: boolean = false;
  private songPreviewPatternId: string | null = null;
  private songQueue: { cellIndex: number; patternId: string }[] = [];
  private songQueueCursor: number = 0;
  private songStepInCell: number = 0;
  private lastNotifiedSongCell: number | null = null;

  // Internal Live Resampler state
  private resamplerBuffer: AudioBuffer | null = null;
  private resamplerProcessor: ScriptProcessorNode | null = null;
  private resamplerChunksL: Float32Array[] = [];
  private resamplerChunksR: Float32Array[] = [];
  private isResamplingFlag: boolean = false;

  constructor(initialProject: GrooveboxProject) {
    this.projectRef = initialProject;
  }

  public updateProject(project: GrooveboxProject): void {
    const wasPlaying = this.isPlaying;
    this.projectRef = project;
    this.syncMixerAndMasterGraph();
    // Ensure isPlaying flag is preserved and not reset on project state sync
    this.isPlaying = wasPlaying;
  }

  /** Perceptual audio taper (power 2.4) so the master volume slider fades smoothly across 0–100%. */
  private masterVolToGain(vol: number): number {
    const v = Math.max(0, Math.min(1, vol));
    return v <= 0.002 ? 0 : Math.pow(v, 2.4);
  }

  public getAudioContext(): AudioContext | null {
    return this.audioCtx;
  }

  public getMasterGain(): GainNode | null {
    return this.masterGain;
  }

  public getMasterAnalyser(): AnalyserNode | null {
    return this.masterAnalyser;
  }

  public isEnginePlaying(): boolean {
    return this.isPlaying;
  }

  public setFillHeld(held: boolean): void {
    this.isFillHeld = held;
  }

  public setBuildDropHeld(held: boolean): void {
    this.isBuildDropHeld = held;
    if (!this.audioCtx || !this.masterFilter || !this.reverbReturnGain) return;
    this.paramCache.clear();
    const now = this.audioCtx.currentTime;
    if (held) {
      this.masterFilter.type = 'highpass';
      this.masterFilter.frequency.setTargetAtTime(620, now, 0.12);
      this.reverbReturnGain.gain.setTargetAtTime(0.75, now, 0.12);
    } else {
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.setTargetAtTime(
        this.projectRef.globalFx.masterFilterCutoff,
        now,
        0.04
      );
      this.reverbReturnGain.gain.setTargetAtTime(
        this.projectRef.globalFx.reverbReturn,
        now,
        0.05
      );
    }
  }

  public setPunchInFx(
    fx: PunchInFxType,
    stutterRate: '1/8' | '1/16' | '1/32' = '1/16'
  ): void {
    this.projectRef.performance.activePunchInFx = fx;
    this.beatRepeatRate = stutterRate;
    const ctx = this.ensureInitialized();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (!this.masterFilter || !this.reverbReturnGain) return;
    this.paramCache.clear();
    const now = ctx.currentTime;

    if (fx === 'tape-stop') {
      // Vinyl/Tape Brake: rapid lowpass muffle + pitch-dive all active oscillators + brake spindown sweep
      this.masterFilter.type = 'lowpass';
      this.masterFilter.Q.setTargetAtTime(3.2, now, 0.03);
      this.masterFilter.frequency.setTargetAtTime(110, now, 0.12);
      for (const osc of this.activeVoiceOscs) {
        try {
          osc.detune.cancelScheduledValues(now);
          osc.detune.setTargetAtTime(-2400, now, 0.14);
        } catch {
          // Ignore stopped oscs
        }
      }
      this.triggerTapeStopSweep(now);
    } else if (fx === 'beat-repeat') {
      // Break any long sustain ties immediately so every track stutters on the grid
      this.sustainedStepsRemaining = Array(8).fill(0);
      this.masterFilter.type = 'highpass';
      this.masterFilter.Q.setTargetAtTime(2.4, now, 0.03);
      this.masterFilter.frequency.setTargetAtTime(210, now, 0.04);
      if (this.delayFeedbackGain && this.delayReturnGain) {
        this.delayFeedbackGain.gain.setTargetAtTime(0.68, now, 0.03);
        this.delayReturnGain.gain.setTargetAtTime(0.55, now, 0.03);
      }
    } else if (fx === 'hpf-riser') {
      this.masterFilter.type = 'highpass';
      this.masterFilter.Q.setTargetAtTime(4.2, now, 0.04);
      this.masterFilter.frequency.setValueAtTime(
        Math.max(180, this.masterFilter.frequency.value),
        now
      );
      this.masterFilter.frequency.exponentialRampToValueAtTime(2400, now + 1.2);
      this.reverbReturnGain.gain.setTargetAtTime(0.82, now, 0.08);
    } else if (fx === 'dub-wash') {
      // Massive Dub Delay + Space Reverb Wash Out: feed all audible tracks into self-oscillating dub tank
      this.masterFilter.type = 'highpass';
      this.masterFilter.Q.setTargetAtTime(2.8, now, 0.04);
      this.masterFilter.frequency.setTargetAtTime(340, now, 0.06);
      this.reverbReturnGain.gain.setTargetAtTime(0.95, now, 0.04);
      if (this.delayFeedbackGain) {
        this.delayFeedbackGain.gain.setTargetAtTime(0.88, now, 0.04);
      }
      if (this.delayReturnGain) {
        this.delayReturnGain.gain.setTargetAtTime(0.88, now, 0.04);
      }
      for (let i = 0; i < 8; i++) {
        const trk = this.projectRef.tracks[i];
        const ch = this.trackChannels[i];
        if (trk && ch && !trk.mixer.mute) {
          ch.reverbSendGain.gain.setTargetAtTime(0.85, now, 0.03);
          ch.delaySendGain.gain.setTargetAtTime(0.85, now, 0.03);
        }
      }
    } else if (fx === 'sub-drop') {
      this.triggerSubDropImpact(now);
    } else {
      // Restore normal pitch on any remaining oscillators and resync mixer/master FX
      for (const osc of this.activeVoiceOscs) {
        try {
          osc.detune.cancelScheduledValues(now);
          osc.detune.setTargetAtTime(0, now, 0.04);
        } catch {
          // Ignore
        }
      }
      this.syncMixerAndMasterGraph();
    }
  }

  public setKaossWarp(
    x: number | null,
    y: number | null,
    targets: number[],
    master: boolean,
    xDest: KaossAxisDest = 'cutoff',
    yDest: KaossAxisDest = 'resonance'
  ): void {
    if (x === null || y === null) {
      this.kaossActive = null;
      this.syncMixerAndMasterGraph();
      return;
    }
    this.kaossActive = { x, y, targets, master, xDest, yDest };
    this.applyKaossLiveValues(x, y, targets, master, xDest, yDest);
  }

  public setPerformanceOverridesActive(active: boolean): void {
    if (this.performanceOverridesActive === active) return;
    this.performanceOverridesActive = active;
    this.syncMixerAndMasterGraph();
  }

  public setPerformanceMixerOverrides(
    overrides: PerformanceMixerOverrides | null
  ): void {
    this.perfMixerOverrides = overrides;
    if (this.performanceOverridesActive) {
      this.syncMixerAndMasterGraph();
    }
  }

  public setPerfKaossWarp(
    x: number | null,
    y: number | null,
    targets: number[],
    master: boolean,
    xDest: KaossAxisDest = 'cutoff',
    yDest: KaossAxisDest = 'resonance'
  ): void {
    if (x === null || y === null) {
      this.perfKaossActive = null;
      this.syncMixerAndMasterGraph();
      return;
    }
    this.perfKaossActive = { x, y, targets, master, xDest, yDest };
    if (this.performanceOverridesActive) {
      this.applyKaossLiveValues(x, y, targets, master, xDest, yDest);
    }
  }

  private applyKaossLiveValues(
    x: number,
    y: number,
    targets: number[],
    master: boolean,
    xDest: KaossAxisDest,
    yDest: KaossAxisDest
  ): void {
    if (!this.audioCtx) return;
    this.paramCache.clear();
    const now = this.audioCtx.currentTime;

    const applyAxisLive = (dest: KaossAxisDest, val: number) => {
      if (dest === 'cutoff' && this.masterFilter && master) {
        const freq = 120 * Math.pow(18000 / 120, val);
        this.masterFilter.frequency.setTargetAtTime(freq, now, 0.02);
      } else if (dest === 'resonance' && this.masterFilter && master) {
        this.masterFilter.Q.setTargetAtTime(0.7 + val * 10, now, 0.02);
      } else if (dest === 'reverbSend') {
        if (master && this.reverbReturnGain) {
          this.reverbReturnGain.gain.setTargetAtTime(val * 0.85, now, 0.03);
        }
        for (const tIdx of targets) {
          this.trackChannels[tIdx]?.reverbSendGain.gain.setTargetAtTime(
            val * 0.85,
            now,
            0.02
          );
        }
      } else if (dest === 'delaySend') {
        if (master && this.delayFeedbackGain && this.delayReturnGain) {
          this.delayFeedbackGain.gain.setTargetAtTime(
            Math.min(0.86, val * 0.85),
            now,
            0.03
          );
          this.delayReturnGain.gain.setTargetAtTime(val * 0.75, now, 0.03);
        }
        for (const tIdx of targets) {
          this.trackChannels[tIdx]?.delaySendGain.gain.setTargetAtTime(
            val * 0.8,
            now,
            0.02
          );
        }
      } else if (dest === 'pan') {
        const panVal = Math.max(-1, Math.min(1, val * 2 - 1));
        for (const tIdx of targets) {
          this.trackChannels[tIdx]?.panner.pan.setTargetAtTime(
            panVal,
            now,
            0.02
          );
        }
      }
    };

    applyAxisLive(xDest, x);
    applyAxisLive(yDest, y);
  }

  /**
   * Emergency All Notes Off (!PANIC):
   * Silences all active voices, flushes delay/reverb feedback tanks, and resets momentary FX.
   */
  public panic(): void {
    for (const tid of this.playheadTimeouts) {
      window.clearTimeout(tid);
    }
    this.playheadTimeouts.clear();
    this.sustainedStepsRemaining = Array(8).fill(0);
    this.kaossActive = null;
    this.isBuildDropHeld = false;
    this.isFillHeld = false;
    this.projectRef.performance.activePunchInFx = 'none';

    const ctx = this.audioCtx;
    if (!ctx) return;
    const now = ctx.currentTime;

    for (const vca of this.activeVoiceGains) {
      try {
        vca.gain.cancelScheduledValues(now);
        vca.gain.setValueAtTime(Math.max(0.0001, vca.gain.value), now);
        vca.gain.exponentialRampToValueAtTime(0.0001, now + 0.008);
      } catch {
        // Ignore
      }
    }
    this.activeVoiceGains.clear();
    this.activeVoicesByTrack = Array.from({ length: 8 }, () => []);
    this.paramCache.clear();

    if (this.delayFeedbackGain) {
      this.delayFeedbackGain.gain.cancelScheduledValues(now);
      this.delayFeedbackGain.gain.setValueAtTime(0, now);
    }
    if (this.delayReturnGain) {
      this.delayReturnGain.gain.cancelScheduledValues(now);
      this.delayReturnGain.gain.setValueAtTime(0, now);
    }
    if (this.reverbReturnGain) {
      this.reverbReturnGain.gain.cancelScheduledValues(now);
      this.reverbReturnGain.gain.setValueAtTime(0, now);
    }
    if (this.reverbEcoFeedback) {
      this.reverbEcoFeedback.gain.cancelScheduledValues(now);
      this.reverbEcoFeedback.gain.setValueAtTime(0, now);
    }

    window.setTimeout(() => {
      this.syncMixerAndMasterGraph();
    }, 65);
  }

  public onPlayheadStep(listener: StepPlayheadListener): () => void {
    this.playheadListeners.add(listener);
    return () => {
      this.playheadListeners.delete(listener);
    };
  }

  public onQueuedClipsCommitted(
    listener: (activeClips: string[], queuedClips: (string | null)[]) => void
  ): () => void {
    this.clipCommitListeners.add(listener);
    return () => {
      this.clipCommitListeners.delete(listener);
    };
  }

  /**
   * Reads instantaneous RMS/Peak level (0..1) for each of the 8 tracks for LED VU meters.
   */
  public getTrackLevels(outLevels: Float32Array): void {
    for (let i = 0; i < 8; i++) {
      const ch = this.trackChannels[i];
      if (!ch || !this.audioCtx || this.audioCtx.state !== 'running') {
        outLevels[i] = 0;
        continue;
      }
      ch.analyser.getFloatTimeDomainData(ch.meterData);
      let peak = 0;
      for (let s = 0; s < ch.meterData.length; s += 4) {
        const abs = Math.abs(ch.meterData[s]);
        if (abs > peak) peak = abs;
      }
      outLevels[i] = Math.min(1, peak * 1.4);
    }
  }

  public ensureInitialized(): AudioContext {
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      return this.audioCtx;
    }

    const { audioCtx, masterGain } =
      audioGuard.createIsolatedAudioContext('groovebox');
    this.audioCtx = audioCtx;
    this.masterGain = masterGain;
    this.paramCache.clear();

    this.noiseBuffers = {
      white: makeNoiseBuffer(audioCtx, 'white'),
      pink: makeNoiseBuffer(audioCtx, 'pink'),
      metallic: makeNoiseBuffer(audioCtx, 'metallic'),
    };

    // Build 3-Stage Master Bus Mastering Chain:
    // Glue Compressor -> Tilt EQ -> Master DJ Filter -> Brickwall Limiter (-0.3 dBFS) -> Master Analyser -> Master Gain
    const comp = audioCtx.createDynamicsCompressor();
    const tiltLow = audioCtx.createBiquadFilter();
    tiltLow.type = 'lowshelf';
    tiltLow.frequency.value = 250;

    const tiltHigh = audioCtx.createBiquadFilter();
    tiltHigh.type = 'highshelf';
    tiltHigh.frequency.value = 3200;

    const djFilter = audioCtx.createBiquadFilter();
    djFilter.type = 'lowpass';
    djFilter.frequency.value = 18500;

    const limiter = audioCtx.createDynamicsCompressor();
    limiter.threshold.value = -0.3;
    limiter.knee.value = 0.0;
    limiter.ratio.value = 20.0;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.05;

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0;

    comp.connect(tiltLow);
    tiltLow.connect(tiltHigh);
    tiltHigh.connect(djFilter);
    djFilter.connect(limiter);
    limiter.connect(masterGain);
    masterGain.connect(analyser);

    this.masterCompressor = comp;
    this.masterTiltLow = tiltLow;
    this.masterTiltHigh = tiltHigh;
    this.masterFilter = djFilter;
    this.masterLimiter = limiter;
    this.masterAnalyser = analyser;

    // Global Reverb Send Buses (Full Convolver in Studio, Zero-Cost Schroeder Delay in Eco)
    const revReturn = audioCtx.createGain();
    const convolver = audioCtx.createConvolver();
    convolver.buffer = makeImpulseResponse(audioCtx, 1.9, 2.5);
    convolver.connect(revReturn);

    // Eco Mode Lightweight Algorithmic Reverb Tank (disconnected unless Eco Mode is active)
    const ecoDly = audioCtx.createDelay(0.3);
    ecoDly.delayTime.value = 0.085;
    const ecoFb = audioCtx.createGain();
    ecoFb.gain.value = 0.0;
    ecoDly.connect(ecoFb);
    ecoFb.connect(ecoDly);

    revReturn.connect(comp);
    this.reverbConvolver = convolver;
    this.isConvolverConnected = true;
    this.isEcoReverbConnected = false;
    this.reverbEcoFeedback = ecoFb;
    this.reverbReturnGain = revReturn;

    const dly = audioCtx.createDelay(2.0);
    const dlyFb = audioCtx.createGain();
    const dlyFilter = audioCtx.createBiquadFilter();
    dlyFilter.type = 'lowpass';
    dlyFilter.frequency.value = 3600;
    const dlyReturn = audioCtx.createGain();

    dly.connect(dlyFilter);
    dlyFilter.connect(dlyFb);
    dlyFb.connect(dly);
    dlyFilter.connect(dlyReturn);
    dlyReturn.connect(comp);

    this.delayNode = dly;
    this.delayFeedbackGain = dlyFb;
    this.delayReturnGain = dlyReturn;

    // Build 8 Track Channel Strips
    this.trackChannels = [];
    for (let i = 0; i < 8; i++) {
      const inputGain = audioCtx.createGain();
      const driveShaper = audioCtx.createWaveShaper();
      const initDrive = getCachedDriveCurve(0.2, 16);
      driveShaper.curve = initDrive.curve;
      driveShaper.oversample = 'none';

      const driveToneFilter = audioCtx.createBiquadFilter();
      driveToneFilter.type = 'lowpass';
      driveToneFilter.frequency.value = 18000;

      const eqLow = audioCtx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 160;

      const eqHigh = audioCtx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 4500;

      // Multimode Filter + LFO
      const mmFilter = audioCtx.createBiquadFilter();
      mmFilter.type = 'lowpass';
      mmFilter.frequency.value = 20000;
      mmFilter.Q.value = 0.707;
      const mmFilterLfo = audioCtx.createOscillator();
      mmFilterLfo.type = 'sine';
      mmFilterLfo.frequency.value = 0.8;
      const mmFilterLfoGain = audioCtx.createGain();
      mmFilterLfoGain.gain.value = 0;
      mmFilterLfo.connect(mmFilterLfoGain);
      mmFilterLfoGain.connect(mmFilter.frequency);
      mmFilterLfo.start();

      // 4-Stage Allpass Phaser
      const phaserDryGain = audioCtx.createGain();
      phaserDryGain.gain.value = 1;
      const phaserWetGain = audioCtx.createGain();
      phaserWetGain.gain.value = 0;
      const phaserFeedbackGain = audioCtx.createGain();
      phaserFeedbackGain.gain.value = 0;
      const phaserOut = audioCtx.createGain();
      const phaserLfo = audioCtx.createOscillator();
      phaserLfo.type = 'sine';
      phaserLfo.frequency.value = 0.6;
      const phaserLfoGain = audioCtx.createGain();
      phaserLfoGain.gain.value = 0;
      phaserLfo.connect(phaserLfoGain);
      const phaserStages: BiquadFilterNode[] = [];
      for (let sIdx = 0; sIdx < 4; sIdx++) {
        const st = audioCtx.createBiquadFilter();
        st.type = 'allpass';
        st.frequency.value = 900;
        st.Q.value = 0.8;
        phaserLfoGain.connect(st.frequency);
        phaserStages.push(st);
      }
      phaserLfo.start();

      // Stereo Jet Flanger
      const flangerDryGain = audioCtx.createGain();
      flangerDryGain.gain.value = 1;
      const flangerWetGain = audioCtx.createGain();
      flangerWetGain.gain.value = 0;
      const flangerDelay = audioCtx.createDelay(0.05);
      flangerDelay.delayTime.value = 0.0028;
      const flangerFeedbackGain = audioCtx.createGain();
      flangerFeedbackGain.gain.value = 0;
      const flangerOut = audioCtx.createGain();
      const flangerLfo = audioCtx.createOscillator();
      flangerLfo.type = 'sine';
      flangerLfo.frequency.value = 0.45;
      const flangerLfoGain = audioCtx.createGain();
      flangerLfoGain.gain.value = 0;
      flangerLfo.connect(flangerLfoGain);
      flangerLfoGain.connect(flangerDelay.delayTime);
      flangerLfo.start();

      // Dub / Tape Echo
      const echoDryGain = audioCtx.createGain();
      echoDryGain.gain.value = 1;
      const echoWetGain = audioCtx.createGain();
      echoWetGain.gain.value = 0;
      const echoDelay = audioCtx.createDelay(2.0);
      echoDelay.delayTime.value = 0.32;
      const echoToneFilter = audioCtx.createBiquadFilter();
      echoToneFilter.type = 'lowpass';
      echoToneFilter.frequency.value = 3400;
      const echoFeedbackGain = audioCtx.createGain();
      echoFeedbackGain.gain.value = 0;
      const echoOut = audioCtx.createGain();
      const echoWowLfo = audioCtx.createOscillator();
      echoWowLfo.type = 'sine';
      echoWowLfo.frequency.value = 1.4;
      const echoWowGain = audioCtx.createGain();
      echoWowGain.gain.value = 0;
      echoWowLfo.connect(echoWowGain);
      echoWowGain.connect(echoDelay.delayTime);
      echoWowLfo.start();

      // Stereo Ping-Pong Delay
      const ppDryGain = audioCtx.createGain();
      ppDryGain.gain.value = 1;
      const ppWetGain = audioCtx.createGain();
      ppWetGain.gain.value = 0;
      const ppDelayL = audioCtx.createDelay(2.0);
      ppDelayL.delayTime.value = 0.25;
      const ppDelayR = audioCtx.createDelay(2.0);
      ppDelayR.delayTime.value = 0.375;
      const ppFilter = audioCtx.createBiquadFilter();
      ppFilter.type = 'lowpass';
      ppFilter.frequency.value = 5200;
      const ppFeedbackGain = audioCtx.createGain();
      ppFeedbackGain.gain.value = 0;
      const ppMerger = audioCtx.createChannelMerger(2);
      const ppOut = audioCtx.createGain();

      const sidechainGain = audioCtx.createGain();
      const panner = audioCtx.createStereoPanner();
      const faderGain = audioCtx.createGain();
      const reverbSendGain = audioCtx.createGain();
      const delaySendGain = audioCtx.createGain();
      const trkAnalyser = audioCtx.createAnalyser();
      trkAnalyser.fftSize = 256;

      // Dry bypass by default: `inputGain -> eqLow` (WaveShaper is connected only when Drive/Bitcrusher is enabled)
      inputGain.connect(eqLow);
      driveShaper.connect(driveToneFilter);
      driveToneFilter.connect(eqLow);
      eqLow.connect(eqHigh);
      eqHigh.connect(mmFilter);

      // Multimode Filter -> Phaser (wet branch disconnected while Phaser is disabled)
      mmFilter.connect(phaserDryGain);
      phaserDryGain.connect(phaserOut);
      phaserStages[0].connect(phaserStages[1]);
      phaserStages[1].connect(phaserStages[2]);
      phaserStages[2].connect(phaserStages[3]);
      phaserStages[3].connect(phaserWetGain);
      phaserStages[3].connect(phaserFeedbackGain);
      phaserFeedbackGain.connect(phaserStages[0]);

      // Phaser -> Flanger (wet branch disconnected while Flanger is disabled)
      phaserOut.connect(flangerDryGain);
      flangerDryGain.connect(flangerOut);
      flangerDelay.connect(flangerWetGain);
      flangerDelay.connect(flangerFeedbackGain);
      flangerFeedbackGain.connect(flangerDelay);

      // Flanger -> Tape Echo (wet branch disconnected while Tape Echo is disabled)
      flangerOut.connect(echoDryGain);
      flangerDryGain.connect(echoOut);
      echoDelay.connect(echoToneFilter);
      echoToneFilter.connect(echoWetGain);
      echoToneFilter.connect(echoFeedbackGain);
      echoFeedbackGain.connect(echoDelay);

      // Tape Echo -> Ping-Pong Delay (wet branch disconnected while Ping-Pong is disabled)
      echoOut.connect(ppDryGain);
      ppDryGain.connect(ppOut);
      ppDelayL.connect(ppDelayR);
      ppDelayR.connect(ppFilter);
      ppFilter.connect(ppFeedbackGain);
      ppFeedbackGain.connect(ppDelayL);
      ppDelayL.connect(ppMerger, 0, 0);
      ppDelayR.connect(ppMerger, 0, 1);
      ppMerger.connect(ppWetGain);

      // Ping-Pong -> Sidechain -> Panner -> Fader
      ppOut.connect(sidechainGain);
      sidechainGain.connect(panner);
      panner.connect(faderGain);

      faderGain.connect(comp);
      faderGain.connect(trkAnalyser);
      faderGain.connect(reverbSendGain);
      faderGain.connect(delaySendGain);

      reverbSendGain.connect(convolver);
      reverbSendGain.connect(ecoDly);
      delaySendGain.connect(dly);

      this.trackChannels.push({
        inputGain,
        driveShaper,
        driveToneFilter,
        driveConnected: false,
        lastDriveCurveKey: initDrive.key,
        lastOversample: 'none',
        eqLow,
        eqHigh,
        mmFilter,
        mmFilterLfo,
        mmFilterLfoGain,
        phaserDryGain,
        phaserWetGain,
        phaserFeedbackGain,
        phaserStages,
        phaserLfo,
        phaserLfoGain,
        phaserOut,
        phaserConnected: false,
        flangerDryGain,
        flangerWetGain,
        flangerDelay,
        flangerFeedbackGain,
        flangerLfo,
        flangerLfoGain,
        flangerOut,
        flangerConnected: false,
        echoDryGain,
        echoWetGain,
        echoDelay,
        echoFeedbackGain,
        echoToneFilter,
        echoWowLfo,
        echoWowGain,
        echoOut,
        echoConnected: false,
        ppDryGain,
        ppWetGain,
        ppDelayL,
        ppDelayR,
        ppFeedbackGain,
        ppFilter,
        ppOut,
        ppConnected: false,
        sidechainGain,
        panner,
        faderGain,
        reverbSendGain,
        delaySendGain,
        analyser: trkAnalyser,
        meterData: new Float32Array(new ArrayBuffer(256 * 4)),
      });
    }

    this.syncMixerAndMasterGraph();
    return audioCtx;
  }

  private setParamTarget(
    param: AudioParam,
    target: number,
    now: number,
    timeConstant: number
  ): void {
    const prev = this.paramCache.get(param);
    if (prev !== undefined && Math.abs(prev - target) < 1e-5) {
      return;
    }
    this.paramCache.set(param, target);
    param.cancelScheduledValues(now);
    param.setTargetAtTime(target, now, timeConstant);
  }

  public syncMixerAndMasterGraph(): void {
    const ctx = this.audioCtx;
    if (!ctx || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const p = this.projectRef;
    const isEco = Boolean(p.ecoMode);

    const perfMix = this.performanceOverridesActive
      ? this.perfMixerOverrides
      : null;
    const anyMainSolo = p.tracks.some((t) => t.mixer.solo);
    const anyPerfSolo = Boolean(perfMix?.solos.some(Boolean));

    for (let i = 0; i < 8; i++) {
      const trk = p.tracks[i];
      const ch = this.trackChannels[i];
      if (!trk || !ch) continue;

      const perfMute = perfMix ? Boolean(perfMix.mutes[i]) : false;
      const perfSolo = perfMix ? Boolean(perfMix.solos[i]) : false;
      const audibleMain = anyMainSolo ? trk.mixer.solo : !trk.mixer.mute;
      const audiblePerf = anyPerfSolo ? perfSolo : !perfMute;
      const audible = audibleMain && audiblePerf;

      const perfVolTrim = perfMix ? (perfMix.volumes[i] ?? 0.8) / 0.8 : 1;
      const targetVol = audible
        ? Math.min(1.25, trk.mixer.volume * perfVolTrim)
        : 0.0;
      const punchFx = p.performance.activePunchInFx;

      const perfPanOff = perfMix ? (perfMix.pans[i] ?? 0) : 0;
      const targetPan = Math.min(1, Math.max(-1, trk.mixer.pan + perfPanOff));
      const perfRevAdd = perfMix ? (perfMix.reverbSends[i] ?? 0) : 0;
      const targetRevSend = Math.min(1, trk.mixer.reverbSend + perfRevAdd);

      const chorusUnit = trk.insertFx.find((fx) => fx.type === 'chorusTape');
      const chorusSendBoost =
        chorusUnit && chorusUnit.enabled && !trk.mixer.mute
          ? (chorusUnit.params.mix ?? 0.35) * 0.25
          : 0;

      this.setParamTarget(ch.faderGain.gain, targetVol, now, 0.015);
      this.setParamTarget(ch.panner.pan, targetPan, now, 0.015);
      this.setParamTarget(
        ch.reverbSendGain.gain,
        audible
          ? punchFx === 'dub-wash'
            ? 0.85
            : targetRevSend * 0.65
          : 0,
        now,
        0.02
      );
      this.setParamTarget(
        ch.delaySendGain.gain,
        audible
          ? punchFx === 'dub-wash'
            ? 0.85
            : Math.min(1, trk.mixer.delaySend * 0.6 + chorusSendBoost)
          : 0,
        now,
        0.02
      );

      // Drive / Bitcrusher (true dry bypass when both are disabled; cached curve swap when enabled)
      const driveUnit = trk.insertFx.find((fx) => fx.type === 'drive');
      const crushUnit = trk.insertFx.find((fx) => fx.type === 'bitcrusher');
      const driveEnabled = Boolean(driveUnit?.enabled);
      const crushEnabled = Boolean(crushUnit?.enabled);
      const shaperActive = driveEnabled || crushEnabled;

      if (shaperActive) {
        if (!ch.driveConnected) {
          try {
            ch.inputGain.disconnect(ch.eqLow);
            ch.inputGain.connect(ch.driveShaper);
            ch.driveConnected = true;
          } catch {
            // Ignore
          }
        }
        const driveAmt = driveEnabled
          ? (driveUnit!.params.drive ?? 0.3) * (driveUnit!.params.mix ?? 0.7)
          : 0.04;
        const crushBits = crushEnabled
          ? Math.max(2, Math.min(12, crushUnit!.params.bits ?? 8))
          : 16;
        const { key: curveKey, curve } = getCachedDriveCurve(driveAmt, crushBits);
        if (ch.lastDriveCurveKey !== curveKey) {
          ch.driveShaper.curve = curve;
          ch.lastDriveCurveKey = curveKey;
        }
        const targetOversample: OverSampleType =
          isEco || crushEnabled ? 'none' : '2x';
        if (ch.lastOversample !== targetOversample) {
          ch.driveShaper.oversample = targetOversample;
          ch.lastOversample = targetOversample;
        }
        const toneTarget = crushEnabled
          ? crushUnit!.params.tone ?? 7500
          : driveUnit!.params.tone ?? 8500;
        this.setParamTarget(
          ch.driveToneFilter.frequency,
          Math.max(400, Math.min(18000, toneTarget)),
          now,
          0.02
        );
      } else if (ch.driveConnected) {
        try {
          ch.inputGain.disconnect(ch.driveShaper);
          ch.inputGain.connect(ch.eqLow);
          ch.driveConnected = false;
          if (ch.lastOversample !== 'none') {
            ch.driveShaper.oversample = 'none';
            ch.lastOversample = 'none';
          }
        } catch {
          // Ignore
        }
      }

      const eqUnit = trk.insertFx.find((fx) => fx.type === 'eq4');
      if (eqUnit && eqUnit.enabled) {
        const midWarmth = (eqUnit.params.mid1Gain ?? 0) * 0.45;
        const midPresence = (eqUnit.params.mid2Gain ?? 0) * 0.45;
        this.setParamTarget(
          ch.eqLow.gain,
          (eqUnit.params.lowGain ?? 0) + midWarmth,
          now,
          0.02
        );
        this.setParamTarget(
          ch.eqHigh.gain,
          (eqUnit.params.highGain ?? 0) + midPresence,
          now,
          0.02
        );
      } else {
        this.setParamTarget(ch.eqLow.gain, 0, now, 0.02);
        this.setParamTarget(ch.eqHigh.gain, 0, now, 0.02);
      }

      // Multimode Filter
      const mmUnit = trk.insertFx.find((fx) => fx.type === 'multimodeFilter');
      if (mmUnit && mmUnit.enabled) {
        const modeIdx = Math.round(mmUnit.params.mode ?? 0);
        const targetType: BiquadFilterType =
          modeIdx === 1
            ? 'bandpass'
            : modeIdx === 2
              ? 'highpass'
              : modeIdx === 3
                ? 'notch'
                : 'lowpass';
        if (ch.mmFilter.type !== targetType) ch.mmFilter.type = targetType;
        const cutoff = Math.max(40, Math.min(16000, mmUnit.params.cutoff ?? 3200));
        this.setParamTarget(ch.mmFilter.frequency, cutoff, now, 0.02);
        this.setParamTarget(
          ch.mmFilter.Q,
          Math.max(0.5, Math.min(18, mmUnit.params.resonance ?? 3.5)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.mmFilterLfo.frequency,
          Math.max(0.05, Math.min(12, mmUnit.params.lfoRate ?? 0.8)),
          now,
          0.03
        );
        this.setParamTarget(
          ch.mmFilterLfoGain.gain,
          (mmUnit.params.lfoAmt ?? 0) * cutoff * 0.65,
          now,
          0.03
        );
      } else {
        if (ch.mmFilter.type !== 'lowpass') ch.mmFilter.type = 'lowpass';
        this.setParamTarget(ch.mmFilter.frequency, 20000, now, 0.02);
        this.setParamTarget(ch.mmFilter.Q, 0.707, now, 0.02);
        this.setParamTarget(ch.mmFilterLfoGain.gain, 0, now, 0.02);
      }

      // 4-Stage Phaser (disconnect wet branch completely when disabled)
      const phaserUnit = !isEco
        ? trk.insertFx.find((fx) => fx.type === 'phaser')
        : undefined;
      if (phaserUnit && phaserUnit.enabled) {
        if (!ch.phaserConnected) {
          try {
            ch.mmFilter.connect(ch.phaserStages[0]);
            ch.phaserWetGain.connect(ch.phaserOut);
            ch.phaserConnected = true;
          } catch {
            // Ignore
          }
        }
        const mix = Math.max(0, Math.min(1, phaserUnit.params.mix ?? 0.5));
        const centerFreq = Math.max(
          200,
          Math.min(4000, phaserUnit.params.centerFreq ?? 900)
        );
        const depth = Math.max(0, Math.min(1, phaserUnit.params.depth ?? 0.65));
        this.setParamTarget(ch.phaserDryGain.gain, 1 - mix * 0.45, now, 0.02);
        this.setParamTarget(ch.phaserWetGain.gain, mix, now, 0.02);
        this.setParamTarget(
          ch.phaserFeedbackGain.gain,
          Math.max(-0.85, Math.min(0.85, phaserUnit.params.feedback ?? 0.45)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.phaserLfo.frequency,
          Math.max(0.05, Math.min(8, phaserUnit.params.rate ?? 0.6)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.phaserLfoGain.gain,
          depth * centerFreq * 0.75,
          now,
          0.02
        );
        ch.phaserStages.forEach((st, idx) => {
          this.setParamTarget(
            st.frequency,
            centerFreq * (0.7 + idx * 0.25),
            now,
            0.02
          );
        });
      } else {
        if (ch.phaserConnected) {
          try {
            ch.mmFilter.disconnect(ch.phaserStages[0]);
            ch.phaserWetGain.disconnect();
            ch.phaserConnected = false;
          } catch {
            // Ignore
          }
        }
        this.setParamTarget(ch.phaserDryGain.gain, 1, now, 0.02);
      }

      // Stereo Jet Flanger (disconnect wet branch completely when disabled)
      const flangerUnit = !isEco
        ? trk.insertFx.find((fx) => fx.type === 'flanger')
        : undefined;
      if (flangerUnit && flangerUnit.enabled) {
        if (!ch.flangerConnected) {
          try {
            ch.phaserOut.connect(ch.flangerDelay);
            ch.flangerWetGain.connect(ch.flangerOut);
            ch.flangerConnected = true;
          } catch {
            // Ignore
          }
        }
        const mix = Math.max(0, Math.min(1, flangerUnit.params.mix ?? 0.5));
        const baseDelay =
          Math.max(0.4, Math.min(12, flangerUnit.params.delayMs ?? 2.8)) / 1000;
        const depth = Math.max(0, Math.min(1, flangerUnit.params.depth ?? 0.6));
        this.setParamTarget(ch.flangerDryGain.gain, 1 - mix * 0.4, now, 0.02);
        this.setParamTarget(ch.flangerWetGain.gain, mix, now, 0.02);
        this.setParamTarget(ch.flangerDelay.delayTime, baseDelay, now, 0.02);
        this.setParamTarget(
          ch.flangerFeedbackGain.gain,
          Math.max(-0.88, Math.min(0.88, flangerUnit.params.feedback ?? 0.55)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.flangerLfo.frequency,
          Math.max(0.05, Math.min(6, flangerUnit.params.rate ?? 0.45)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.flangerLfoGain.gain,
          depth * baseDelay * 0.65,
          now,
          0.02
        );
      } else {
        if (ch.flangerConnected) {
          try {
            ch.phaserOut.disconnect(ch.flangerDelay);
            ch.flangerWetGain.disconnect();
            ch.flangerConnected = false;
          } catch {
            // Ignore
          }
        }
        this.setParamTarget(ch.flangerDryGain.gain, 1, now, 0.02);
      }

      // Dub / Tape Echo (disconnect wet branch completely when disabled)
      const echoUnit = !isEco
        ? trk.insertFx.find((fx) => fx.type === 'tapeEcho')
        : undefined;
      if (echoUnit && echoUnit.enabled) {
        if (!ch.echoConnected) {
          try {
            ch.flangerOut.connect(ch.echoDelay);
            ch.echoWetGain.connect(ch.echoOut);
            ch.echoConnected = true;
          } catch {
            // Ignore
          }
        }
        const mix = Math.max(0, Math.min(1, echoUnit.params.mix ?? 0.4));
        const timeSec =
          Math.max(40, Math.min(1400, echoUnit.params.timeMs ?? 320)) / 1000;
        this.setParamTarget(ch.echoDryGain.gain, 1, now, 0.02);
        this.setParamTarget(ch.echoWetGain.gain, mix, now, 0.02);
        this.setParamTarget(ch.echoDelay.delayTime, timeSec, now, 0.03);
        this.setParamTarget(
          ch.echoFeedbackGain.gain,
          Math.max(0, Math.min(0.88, echoUnit.params.feedback ?? 0.48)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.echoToneFilter.frequency,
          Math.max(400, Math.min(12000, echoUnit.params.tone ?? 3400)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.echoWowGain.gain,
          (echoUnit.params.wow ?? 0.25) * 0.004,
          now,
          0.02
        );
      } else {
        if (ch.echoConnected) {
          try {
            ch.flangerOut.disconnect(ch.echoDelay);
            ch.echoWetGain.disconnect();
            ch.echoConnected = false;
          } catch {
            // Ignore
          }
        }
        this.setParamTarget(ch.echoDryGain.gain, 1, now, 0.02);
      }

      // Stereo Ping-Pong Delay (disconnect wet branch completely when disabled)
      const ppUnit = !isEco
        ? trk.insertFx.find((fx) => fx.type === 'pingPongDelay')
        : undefined;
      if (ppUnit && ppUnit.enabled) {
        if (!ch.ppConnected) {
          try {
            ch.echoOut.connect(ch.ppDelayL);
            ch.ppWetGain.connect(ch.ppOut);
            ch.ppConnected = true;
          } catch {
            // Ignore
          }
        }
        const mix = Math.max(0, Math.min(1, ppUnit.params.mix ?? 0.4));
        this.setParamTarget(ch.ppDryGain.gain, 1, now, 0.02);
        this.setParamTarget(ch.ppWetGain.gain, mix, now, 0.02);
        this.setParamTarget(
          ch.ppDelayL.delayTime,
          Math.max(0.03, Math.min(1.5, (ppUnit.params.leftMs ?? 250) / 1000)),
          now,
          0.03
        );
        this.setParamTarget(
          ch.ppDelayR.delayTime,
          Math.max(0.03, Math.min(1.5, (ppUnit.params.rightMs ?? 375) / 1000)),
          now,
          0.03
        );
        this.setParamTarget(
          ch.ppFeedbackGain.gain,
          Math.max(0, Math.min(0.88, ppUnit.params.feedback ?? 0.45)),
          now,
          0.02
        );
        this.setParamTarget(
          ch.ppFilter.frequency,
          Math.max(600, Math.min(14000, ppUnit.params.hiCut ?? 5200)),
          now,
          0.02
        );
      } else {
        if (ch.ppConnected) {
          try {
            ch.echoOut.disconnect(ch.ppDelayL);
            ch.ppWetGain.disconnect();
            ch.ppConnected = false;
          } catch {
            // Ignore
          }
        }
        this.setParamTarget(ch.ppDryGain.gain, 1, now, 0.02);
      }
    }

    // Master FX & Mastering Strip
    const stepSec = 60 / Math.max(40, p.bpm) / 4;
    const delayMult =
      p.globalFx.delayDiv === '1/8D'
        ? 3
        : p.globalFx.delayDiv === '1/8'
          ? 2
          : 1;

    const punchFx = p.performance.activePunchInFx;

    if (this.delayNode) {
      this.setParamTarget(
        this.delayNode.delayTime,
        Math.min(1.8, stepSec * delayMult),
        now,
        0.03
      );
    }
    if (this.delayFeedbackGain) {
      const targetFb =
        punchFx === 'dub-wash'
          ? 0.88
          : punchFx === 'beat-repeat'
            ? 0.68
            : Math.min(0.88, p.globalFx.delayFeedback);
      this.setParamTarget(this.delayFeedbackGain.gain, targetFb, now, 0.03);
    }
    if (this.delayReturnGain) {
      const targetDelayRet =
        punchFx === 'dub-wash'
          ? 0.88
          : punchFx === 'beat-repeat'
            ? Math.max(0.55, p.globalFx.delayReturn)
            : p.globalFx.delayReturn;
      this.setParamTarget(this.delayReturnGain.gain, targetDelayRet, now, 0.03);
    }
    if (this.reverbReturnGain && !this.isBuildDropHeld) {
      const targetRevRet =
        punchFx === 'dub-wash'
          ? 0.95
          : punchFx === 'hpf-riser'
            ? 0.82
            : p.globalFx.reverbReturn;
      this.setParamTarget(this.reverbReturnGain.gain, targetRevRet, now, 0.03);
    }
    // Manage Eco vs Studio Reverb Paths (only pull whichever reverb tank is active)
    if (this.reverbConvolver && this.reverbReturnGain && this.reverbEcoFeedback) {
      try {
        if (isEco) {
          if (this.isConvolverConnected) {
            this.reverbConvolver.disconnect();
            this.isConvolverConnected = false;
          }
          if (!this.isEcoReverbConnected) {
            this.reverbEcoFeedback.connect(this.reverbReturnGain);
            this.isEcoReverbConnected = true;
          }
          this.setParamTarget(this.reverbEcoFeedback.gain, 0.42, now, 0.05);
        } else {
          if (!this.isConvolverConnected) {
            this.reverbConvolver.connect(this.reverbReturnGain);
            this.isConvolverConnected = true;
          }
          if (this.isEcoReverbConnected) {
            this.reverbEcoFeedback.disconnect(this.reverbReturnGain);
            this.isEcoReverbConnected = false;
          }
          this.setParamTarget(this.reverbEcoFeedback.gain, 0.0, now, 0.05);
        }
      } catch {
        // Safe fallback
      }
    }
    if (this.masterCompressor) {
      this.setParamTarget(
        this.masterCompressor.threshold,
        p.globalFx.masterCompressorThreshold,
        now,
        0.03
      );
      this.setParamTarget(
        this.masterCompressor.ratio,
        p.globalFx.masterCompressorRatio,
        now,
        0.03
      );
    }
    if (this.masterTiltLow && this.masterTiltHigh) {
      const tiltDb = p.globalFx.masterTiltEq * 6;
      this.setParamTarget(this.masterTiltLow.gain, -tiltDb, now, 0.03);
      this.setParamTarget(this.masterTiltHigh.gain, tiltDb, now, 0.03);
    }
    const perfKaossMasterActive =
      this.performanceOverridesActive && Boolean(this.perfKaossActive?.master);
    if (
      this.masterFilter &&
      !this.isBuildDropHeld &&
      !this.kaossActive?.master &&
      !perfKaossMasterActive &&
      punchFx === 'none'
    ) {
      if (this.masterFilter.type !== 'lowpass') {
        this.masterFilter.type = 'lowpass';
      }
      this.setParamTarget(
        this.masterFilter.frequency,
        p.globalFx.masterFilterCutoff,
        now,
        0.03
      );
      this.setParamTarget(this.masterFilter.Q, 0.707, now, 0.03);
    }
    const isAuditioning = !this.isPlaying && now < this.liveAuditionUntilTime;
    if (this.masterGain && !isAuditioning) {
      this.setParamTarget(
        this.masterGain.gain,
        this.isPlaying ? this.masterVolToGain(p.globalFx.masterVolume) : 0.0,
        now,
        0.02
      );
    }
    if (this.performanceOverridesActive && this.perfKaossActive) {
      const k = this.perfKaossActive;
      this.applyKaossLiveValues(k.x, k.y, k.targets, k.master, k.xDest, k.yDest);
    }
  }

  public async start(): Promise<void> {
    this.songModeActive = false;
    this.songPreviewOnce = false;
    this.songPreviewPatternId = null;
    this.songQueue = [];
    this.lastNotifiedSongCell = null;
    this.notifySongCell(null);
    this.notifySongPreview(null);

    const ctx = this.ensureInitialized();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Handled on subsequent user gesture
      }
    }
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.syncMixerAndMasterGraph();
    this.currentGlobalStep = 0;
    this.loopCycleCount = 0;
    this.sustainedStepsRemaining = Array(8).fill(0);
    this.scheduledPlayheads = [];
    this.lastNotifiedGlobalStep = -1;
    this.nextStepTime = ctx.currentTime + 0.04;

    this.schedulerTick();
    this.startPlayheadLoop();

    const timerIntervalMs = this.projectRef.ecoMode ? 35 : 20;
    this.schedulerTimer = window.setInterval(
      () => this.schedulerTick(),
      timerIntervalMs
    );
  }

  private startPlayheadLoop(): void {
    if (this.playheadRafId !== null) {
      window.cancelAnimationFrame(this.playheadRafId);
      this.playheadRafId = null;
    }

    const tick = () => {
      if (!this.isPlaying || !this.audioCtx) {
        this.playheadRafId = null;
        return;
      }

      // Compensate for hardware output latency so the visual playhead lands when the step is heard.
      const outLatency =
        typeof this.audioCtx.outputLatency === 'number' &&
        this.audioCtx.outputLatency > 0
          ? this.audioCtx.outputLatency
          : 0.015;
      const now = this.audioCtx.currentTime - outLatency;
      let latest: {
        time: number;
        globalStep: number;
        trackSteps: number[];
        songCell: number | null;
      } | null = null;

      while (
        this.scheduledPlayheads.length > 0 &&
        this.scheduledPlayheads[0].time <= now
      ) {
        const item = this.scheduledPlayheads.shift()!;
        if (
          this.songModeActive &&
          item.songCell !== null &&
          item.songCell >= 0 &&
          item.songCell !== this.lastNotifiedSongCell
        ) {
          this.lastNotifiedSongCell = item.songCell;
          this.notifySongCell(item.songCell);
        }
        latest = item;
      }

      if (latest && latest.globalStep !== this.lastNotifiedGlobalStep) {
        this.lastNotifiedGlobalStep = latest.globalStep;
        this.notifyPlayhead(latest.globalStep, latest.trackSteps);
      }

      this.playheadRafId = window.requestAnimationFrame(tick);
    };

    this.playheadRafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    this.isPlaying = false;
    this.songModeActive = false;
    this.songPreviewOnce = false;
    this.songPreviewPatternId = null;
    this.lastNotifiedSongCell = null;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.playheadRafId !== null) {
      window.cancelAnimationFrame(this.playheadRafId);
      this.playheadRafId = null;
    }
    this.scheduledPlayheads = [];
    this.lastNotifiedGlobalStep = -1;
    for (const tid of this.playheadTimeouts) {
      window.clearTimeout(tid);
    }
    this.playheadTimeouts.clear();
    this.currentGlobalStep = 0;
    this.songQueueCursor = 0;
    this.songStepInCell = 0;
    this.sustainedStepsRemaining = Array(8).fill(0);
    this.syncMixerAndMasterGraph();
    this.notifyPlayhead(0, Array(8).fill(0));
    this.notifySongCell(null);
    this.notifySongPreview(null);
  }

  public onSongPlayhead(
    listener: (cellIndex: number | null) => void
  ): () => void {
    this.songPlayheadListeners.add(listener);
    return () => {
      this.songPlayheadListeners.delete(listener);
    };
  }

  public onSongPreview(
    listener: (patternId: string | null) => void
  ): () => void {
    this.songPreviewListeners.add(listener);
    return () => {
      this.songPreviewListeners.delete(listener);
    };
  }

  public async previewPatternOnce(patternId: string): Promise<void> {
    if (this.isSongPlaybackActive()) return;
    if (this.songPreviewOnce && this.songPreviewPatternId === patternId) {
      this.stop();
      return;
    }

    if (this.isPlaying) {
      this.stop();
    }

    const ctx = this.ensureInitialized();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Handled on subsequent user gesture
      }
    }

    this.songQueue = [{ cellIndex: -1, patternId }];
    this.songQueueCursor = 0;
    this.songStepInCell = 0;
    this.lastNotifiedSongCell = null;
    this.songModeActive = true;
    this.songPreviewOnce = true;
    this.songPreviewPatternId = patternId;
    this.isPlaying = true;
    this.currentGlobalStep = 0;
    this.loopCycleCount = 0;
    this.sustainedStepsRemaining = Array(8).fill(0);
    this.scheduledPlayheads = [];
    this.lastNotifiedGlobalStep = -1;
    this.syncMixerAndMasterGraph();
    this.notifySongPreview(patternId);
    this.nextStepTime = ctx.currentTime + 0.04;

    this.schedulerTick();
    this.startPlayheadLoop();

    const timerIntervalMs = this.projectRef.ecoMode ? 35 : 20;
    this.schedulerTimer = window.setInterval(
      () => this.schedulerTick(),
      timerIntervalMs
    );
  }

  public updateSongMatrix(cells: (string | null)[]): void {
    if (this.songPreviewOnce) return;
    const prevCellIndex = this.songQueue[this.songQueueCursor]?.cellIndex;
    const nextQueue: { cellIndex: number; patternId: string }[] = [];
    cells.forEach((patternId, cellIndex) => {
      if (patternId) nextQueue.push({ cellIndex, patternId });
    });
    this.songQueue = nextQueue;
    if (prevCellIndex !== undefined) {
      const preservedIdx = nextQueue.findIndex(
        (item) => item.cellIndex === prevCellIndex
      );
      if (preservedIdx >= 0) {
        this.songQueueCursor = preservedIdx;
      } else if (this.songQueueCursor >= nextQueue.length) {
        this.songQueueCursor = 0;
        this.songStepInCell = 0;
      }
    } else if (this.songQueueCursor >= nextQueue.length) {
      this.songQueueCursor = 0;
      this.songStepInCell = 0;
    }
    if (this.songModeActive && nextQueue.length === 0) {
      this.stopSongPlayback();
    }
  }

  public async startSongPlayback(cells: (string | null)[]): Promise<boolean> {
    const queue: { cellIndex: number; patternId: string }[] = [];
    cells.forEach((patternId, cellIndex) => {
      if (patternId) queue.push({ cellIndex, patternId });
    });
    if (queue.length === 0) return false;

    if (this.isPlaying) {
      this.stop();
    }

    const ctx = this.ensureInitialized();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Handled on subsequent user gesture
      }
    }

    this.songQueue = queue;
    this.songQueueCursor = 0;
    this.songStepInCell = 0;
    this.lastNotifiedSongCell = null;
    this.songModeActive = true;
    this.songPreviewOnce = false;
    this.songPreviewPatternId = null;
    this.isPlaying = true;
    this.currentGlobalStep = 0;
    this.loopCycleCount = 0;
    this.sustainedStepsRemaining = Array(8).fill(0);
    this.scheduledPlayheads = [];
    this.lastNotifiedGlobalStep = -1;
    this.syncMixerAndMasterGraph();
    this.notifySongPreview(null);
    this.nextStepTime = ctx.currentTime + 0.04;

    this.schedulerTick();
    this.startPlayheadLoop();

    const timerIntervalMs = this.projectRef.ecoMode ? 35 : 20;
    this.schedulerTimer = window.setInterval(
      () => this.schedulerTick(),
      timerIntervalMs
    );
    return true;
  }

  public stopSongPlayback(): void {
    if (!this.songModeActive && !this.isPlaying) return;
    this.stop();
  }

  public isSongPlaybackActive(): boolean {
    return this.isPlaying && this.songModeActive && !this.songPreviewOnce;
  }

  private notifySongCell(cellIndex: number | null): void {
    for (const listener of this.songPlayheadListeners) {
      listener(cellIndex);
    }
  }

  private notifySongPreview(patternId: string | null): void {
    for (const listener of this.songPreviewListeners) {
      listener(patternId);
    }
  }

  private schedulerTick(): void {
    const ctx = this.audioCtx;
    if (!ctx || !this.isPlaying) return;

    // Generous lookahead (320ms in Eco, 200ms normal) prevents buffer underrun crackles on laptops & tablets
    const lookaheadSec = this.projectRef.ecoMode ? 0.32 : 0.20;
    // Catch-up guard if tab was backgrounded
    if (this.nextStepTime < ctx.currentTime - 0.1) {
      this.nextStepTime = ctx.currentTime + 0.02;
    }

    while (this.nextStepTime < ctx.currentTime + lookaheadSec) {
      this.scheduleStepAtTime(this.currentGlobalStep, this.nextStepTime);
      this.advanceStep();
    }
  }

  private advanceStep(): void {
    const p = this.projectRef;
    const punchFx = p.performance.activePunchInFx;
    const tempoFactor = punchFx === 'tape-stop' ? 0.38 : 1.0;
    const baseStepSec = 60 / Math.max(25, p.bpm * tempoFactor) / 4;

    if (this.songModeActive && this.songQueue.length > 0) {
      const curItem =
        this.songQueue[this.songQueueCursor] ?? this.songQueue[0];
      const cellPat =
        p.patterns[curItem.patternId] ?? Object.values(p.patterns)[0];
      const cellSteps = (cellPat?.bars ?? 2) * 16;

      const isOddStep = this.songStepInCell % 2 === 1;
      const swingOffset = p.swing * 0.33 * baseStepSec;
      const stepDuration = isOddStep
        ? baseStepSec - swingOffset
        : baseStepSec + swingOffset;

      this.nextStepTime += Math.max(0.02, stepDuration);
      this.songStepInCell++;
      this.currentGlobalStep++;

      if (this.songStepInCell >= cellSteps) {
        if (this.songPreviewOnce && this.audioCtx) {
          const stopDelayMs = Math.max(
            0,
            (this.nextStepTime - this.audioCtx.currentTime) * 1000
          );
          this.isPlaying = false;
          this.songModeActive = false;
          if (this.schedulerTimer !== null) {
            window.clearInterval(this.schedulerTimer);
            this.schedulerTimer = null;
          }
          const stopTid = window.setTimeout(() => {
            this.playheadTimeouts.delete(stopTid);
            this.stop();
          }, stopDelayMs);
          this.playheadTimeouts.add(stopTid);
          return;
        }
        this.songStepInCell = 0;
        this.currentGlobalStep = 0;
        this.sustainedStepsRemaining.fill(0);
        this.songQueueCursor =
          (this.songQueueCursor + 1) % this.songQueue.length;
        if (this.songQueueCursor === 0) {
          this.loopCycleCount++;
        }
      }
      return;
    }

    const activePat =
      p.patterns[p.activePatternId] ?? Object.values(p.patterns)[0];
    const totalPatternSteps = (activePat?.bars ?? 2) * 16;

    // Apply swing to even/odd 16th steps
    const isOddStep = this.currentGlobalStep % 2 === 1;
    const swingOffset = (p.swing * 0.33) * baseStepSec;
    const stepDuration = isOddStep
      ? baseStepSec - swingOffset
      : baseStepSec + swingOffset;

    this.nextStepTime += Math.max(0.02, stepDuration);
    this.currentGlobalStep++;

    if (this.currentGlobalStep >= totalPatternSteps) {
      this.currentGlobalStep = 0;
      this.loopCycleCount++;
    }

    // Commit queued per-track clip launches on quantization boundaries
    const quant = p.performance.launchQuantize;
    const isBoundary =
      quant === 'immediate' ||
      (quant === '1/16') ||
      (quant === '1-beat' && this.currentGlobalStep % 4 === 0) ||
      (quant === '1-bar' && this.currentGlobalStep % 16 === 0) ||
      (quant === '2-bars' && this.currentGlobalStep % 32 === 0);

    if (isBoundary && p.performance.queuedTrackPatterns.some(Boolean)) {
      const nextActive = [...p.performance.activeTrackPatterns];
      const nextQueued = [...p.performance.queuedTrackPatterns];
      let changed = false;
      for (let t = 0; t < 8; t++) {
        const queued = nextQueued[t];
        if (queued) {
          nextActive[t] = queued;
          nextQueued[t] = null;
          this.sustainedStepsRemaining[t] = 0;
          changed = true;
        }
      }
      if (changed) {
        p.performance = {
          ...p.performance,
          activeTrackPatterns: nextActive,
          queuedTrackPatterns: nextQueued,
        };
        if (this.audioCtx) {
          const commitDelayMs = Math.max(
            0,
            (this.nextStepTime - this.audioCtx.currentTime) * 1000
          );
          const tid = window.setTimeout(() => {
            this.playheadTimeouts.delete(tid);
            for (const fn of this.clipCommitListeners) {
              fn(nextActive, nextQueued);
            }
          }, commitDelayMs);
          this.playheadTimeouts.add(tid);
        }
      }
    }
  }

  private evaluateCondition(
    condition: TrigCondition,
    trackIndex: number
  ): boolean {
    switch (condition) {
      case 'ALWAYS':
        return true;
      case 'FILL':
        return this.isFillHeld || this.isBuildDropHeld;
      case 'PRE':
        return this.prevStepTriggeredByTrack[trackIndex];
      case '!PRE':
        return !this.prevStepTriggeredByTrack[trackIndex];
      case '1:2':
        return this.loopCycleCount % 2 === 0;
      case '2:2':
        return this.loopCycleCount % 2 === 1;
      case '1:4':
        return this.loopCycleCount % 4 === 0;
      case '2:4':
        return this.loopCycleCount % 4 === 1;
      case '3:4':
        return this.loopCycleCount % 4 === 2;
      case '4:4':
        return this.loopCycleCount % 4 === 3;
      default:
        return true;
    }
  }

  private scheduleStepAtTime(globalStep: number, baseTime: number): void {
    const p = this.projectRef;
    const stepSec = 60 / Math.max(40, p.bpm) / 4;
    const trackStepPositions: number[] = new Array(8).fill(0);

    const xfPos = p.performance.crossfaderPosition;
    const xfMode = p.performance.crossfadeMode;
    const activeSongItem =
      this.songModeActive && this.songQueue.length > 0
        ? this.songQueue[this.songQueueCursor] ?? this.songQueue[0]
        : null;

    for (let t = 0; t < 8; t++) {
      const trkConfig = p.tracks[t];
      if (!trkConfig) continue;

      // Determine pattern for this track (Song Arranger isolated pattern OR Dual-Deck A/B Crossfader)
      let routedPatternId = activeSongItem
        ? activeSongItem.patternId
        : p.performance.activeTrackPatterns[t] || p.activePatternId;
      if (!activeSongItem && xfPos > 0.01) {
        if (xfMode === 'step-probability-morph') {
          routedPatternId =
            Math.random() < xfPos
              ? p.performance.deckB[t]
              : p.performance.deckA[t];
        } else if (xfPos > 0.5) {
          routedPatternId = p.performance.deckB[t] || routedPatternId;
        }
      }

      const pat = p.patterns[routedPatternId] ?? p.patterns[p.activePatternId];
      const seq = pat?.tracks[t];
      if (!seq) continue;

      const patBars = Math.max(1, pat?.bars || 1);
      const polyLen =
        !seq.lengthSteps || seq.lengthSteps === 16
          ? patBars * 16
          : Math.max(1, seq.lengthSteps);
      const localStep = (activeSongItem ? this.songStepInCell : globalStep) % polyLen;
      trackStepPositions[t] = localStep;

      const isBeatRepeat = p.performance.activePunchInFx === 'beat-repeat';

      // If an earlier step on this track is still sustaining across multiple steps,
      // hold its continuous tie without retriggering on covered steps (unless Beat Repeat is active).
      if (!isBeatRepeat && this.sustainedStepsRemaining[t] > 0) {
        this.sustainedStepsRemaining[t]--;
        continue;
      }
      if (isBeatRepeat) {
        this.sustainedStepsRemaining[t] = 0;
      }

      let stepData: StepData | undefined = seq.steps[localStep];
      // When Beat Repeat is held, if the current step is empty, repeat the nearest active step on this track
      if (isBeatRepeat && (!stepData || !stepData.active)) {
        for (let lookback = 1; lookback <= polyLen; lookback++) {
          const candIdx = (localStep - lookback + polyLen) % polyLen;
          const cand = seq.steps[candIdx];
          if (cand && cand.active && cand.notes.length > 0) {
            stepData = cand;
            break;
          }
        }
      }

      if (!stepData || !stepData.active) {
        this.prevStepTriggeredByTrack[t] = false;
        continue;
      }

      // Check probability & condition (Beat Repeat bypasses probability skips so the stutter is solid)
      const probPass =
        isBeatRepeat ||
        stepData.probability >= 0.999 ||
        Math.random() <= stepData.probability;
      const condPass =
        isBeatRepeat || this.evaluateCondition(stepData.condition, t);

      if (!probPass || !condPass) {
        this.prevStepTriggeredByTrack[t] = false;
        continue;
      }

      this.prevStepTriggeredByTrack[t] = true;

      // Groove template micro-timing feel (Drunken Hip-Hop / UK Garage pocket)
      let grooveMicroOffset = 0;
      let grooveVelScale = 1.0;
      if (p.grooveTemplate === 'Drunken Hip-Hop') {
        if (t === 1) grooveMicroOffset = 0.14; // Laid-back J-Dilla snare
        else if (t === 2) {
          grooveMicroOffset = localStep % 2 === 1 ? 0.09 : -0.03;
          grooveVelScale = localStep % 2 === 1 ? 0.82 : 1.05;
        } else if (t === 4) grooveMicroOffset = 0.08; // Deep pocket bass
      } else if (p.grooveTemplate === 'UK Garage') {
        if (t === 2 || t === 3) {
          grooveMicroOffset = localStep % 2 === 1 ? 0.07 : 0;
          grooveVelScale = localStep % 4 === 2 ? 1.12 : 0.88;
        }
      }

      const microOffsetSec =
        ((stepData.microTiming || 0) + grooveMicroOffset) * stepSec;
      const triggerTime = Math.max(
        this.audioCtx?.currentTime ?? baseTime,
        baseTime + microOffsetSec
      );

      // Momentary Beat Repeat override or Step Ratchet subdivisions
      const repeatDiv =
        this.beatRepeatRate === '1/8'
          ? 2
          : this.beatRepeatRate === '1/32'
            ? 6
            : 4;
      const effectiveRatchet = isBeatRepeat
        ? repeatDiv
        : stepData.ratchet || 1;

      const maxDurSteps = Math.max(
        1,
        ...stepData.notes.map((n) => n.durationSteps || 1)
      );
      if (maxDurSteps > 1 && effectiveRatchet === 1) {
        this.sustainedStepsRemaining[t] = maxDurSteps - 1;
      }

      const subStepDur = stepSec / effectiveRatchet;
      for (let r = 0; r < effectiveRatchet; r++) {
        const rVelScale = this.computeRatchetVelocityScale(
          r,
          effectiveRatchet,
          stepData.ratchetCurve
        );
        const rTime = triggerTime + r * subStepDur;

        for (let nIdx = 0; nIdx < stepData.notes.length; nIdx++) {
          const noteEv = stepData.notes[nIdx];
          const strumOffsetSec =
            t === 6 ? (nIdx * (trkConfig.chordStrumMs || 0)) / 1000 : 0;

          const durSteps = noteEv.durationSteps || 1;
          const gateDurationSec =
            effectiveRatchet > 1
              ? subStepDur * 0.85
              : Math.max(
                  0.04,
                  durSteps * stepSec * (durSteps > 1 ? 0.97 : 0.92)
                );

          this.triggerTrackNote(
            t,
            noteEv,
            rTime + strumOffsetSec,
            gateDurationSec,
            rVelScale * grooveVelScale * (stepData.velocity || 0.85),
            stepData.pLocks
          );
        }
      }

      // If Track 0 (Kick) fired, trigger sidechain ducking on tracks that subscribe to Kick
      if (t === 0) {
        this.triggerSidechainDuck(triggerTime);
      }
    }

    // Build & Drop snare roll on last 4 steps of bar
    if (this.isBuildDropHeld && globalStep % 16 >= 12) {
      this.triggerTrackNote(
        1,
        { midiNote: 38, velocity: 0.9, durationSteps: 1, glide: false },
        baseTime,
        stepSec * 0.45,
        0.9,
        {}
      );
      this.triggerTrackNote(
        1,
        { midiNote: 38, velocity: 0.75, durationSteps: 1, glide: false },
        baseTime + stepSec * 0.5,
        stepSec * 0.45,
        0.75,
        {}
      );
    }

    this.scheduledPlayheads.push({
      time: baseTime,
      globalStep,
      trackSteps: trackStepPositions,
      songCell:
        activeSongItem && activeSongItem.cellIndex >= 0
          ? activeSongItem.cellIndex
          : null,
    });
  }

  private computeRatchetVelocityScale(
    subIdx: number,
    totalSubs: number,
    curve: RatchetCurve
  ): number {
    if (totalSubs <= 1) return 1.0;
    const progress = subIdx / (totalSubs - 1);
    switch (curve) {
      case 'fade-out':
        return 1.0 - progress * 0.65;
      case 'swell':
        return 0.35 + progress * 0.65;
      case 'bouncing-ball':
        return 1.0 - Math.pow(progress, 1.6) * 0.6;
      case 'flat':
      default:
        return 1.0;
    }
  }

  private triggerSidechainDuck(time: number): void {
    const ctx = this.audioCtx;
    if (!ctx) return;

    for (let i = 1; i < 8; i++) {
      const trk = this.projectRef.tracks[i];
      const ch = this.trackChannels[i];
      if (!trk || !ch) continue;

      const scFx = trk.insertFx.find(
        (fx) => fx.type === 'sidechainComp' && fx.enabled
      );
      if (scFx) {
        const depth = Math.min(0.92, Math.max(0, scFx.params.depth ?? 0.55));
        const releaseSec = Math.max(0.06, scFx.params.release ?? 0.18);
        ch.sidechainGain.gain.cancelScheduledValues(time);
        ch.sidechainGain.gain.setValueAtTime(1.0, time);
        ch.sidechainGain.gain.linearRampToValueAtTime(1.0 - depth, time + 0.006);
        ch.sidechainGain.gain.exponentialRampToValueAtTime(
          1.0,
          time + releaseSec
        );
      }
    }
  }

  private triggerTapeStopSweep(time: number): void {
    const ctx = this.ensureInitialized();
    if (!this.isPlaying && this.masterGain) {
      this.paramCache.delete(this.masterGain.gain);
      this.masterGain.gain.cancelScheduledValues(time);
      this.masterGain.gain.setValueAtTime(
        this.masterVolToGain(this.projectRef.globalFx.masterVolume),
        time
      );
      this.masterGain.gain.setTargetAtTime(0.0, time + 0.65, 0.05);
    }
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const vca = ctx.createGain();
    osc.type = 'sawtooth';
    const startHz = 220 * Math.pow(2, this.projectRef.rootNote / 12);
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(24, time + 0.52);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(3.5, time);
    filter.frequency.setValueAtTime(1400, time);
    filter.frequency.exponentialRampToValueAtTime(90, time + 0.5);

    vca.gain.setValueAtTime(0.28, time);
    vca.gain.exponentialRampToValueAtTime(0.0001, time + 0.55);

    osc.connect(filter);
    filter.connect(vca);
    if (this.masterCompressor) {
      vca.connect(this.masterCompressor);
    }
    osc.start(time);
    osc.stop(time + 0.58);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      vca.disconnect();
    };
  }

  private triggerSubDropImpact(time: number): void {
    const ctx = this.ensureInitialized();
    if (!this.isPlaying && this.masterGain) {
      this.paramCache.delete(this.masterGain.gain);
      this.masterGain.gain.cancelScheduledValues(time);
      this.masterGain.gain.setValueAtTime(
        this.masterVolToGain(this.projectRef.globalFx.masterVolume),
        time
      );
      this.masterGain.gain.setTargetAtTime(0.0, time + 1.05, 0.05);
    }
    const osc = ctx.createOscillator();
    const subHarm = ctx.createOscillator();
    const vca = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, time);
    osc.frequency.exponentialRampToValueAtTime(28, time + 0.95);

    subHarm.type = 'triangle';
    subHarm.frequency.setValueAtTime(62.5, time);
    subHarm.frequency.exponentialRampToValueAtTime(28, time + 0.95);
    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.32, time);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.5);

    vca.gain.setValueAtTime(0.85, time);
    vca.gain.exponentialRampToValueAtTime(0.0001, time + 1.0);

    osc.connect(vca);
    subHarm.connect(harmGain);
    harmGain.connect(vca);
    if (this.masterCompressor) {
      vca.connect(this.masterCompressor);
    }
    osc.start(time);
    subHarm.start(time);
    osc.stop(time + 1.02);
    subHarm.stop(time + 0.55);
    osc.onended = () => {
      osc.disconnect();
      subHarm.disconnect();
      harmGain.disconnect();
      vca.disconnect();
    };
  }

  /**
   * Immediately auditions a note or chord on a track (used by Live Pads, Piano Roll, QWERTY, and Sequencer).
   */
  public triggerLiveNote(
    trackIndex: number,
    midiNote: number,
    velocity: number = 0.85,
    durationSec: number = 0.25
  ): void {
    const ctx = this.ensureInitialized();
    const fire = () => {
      const now = ctx.currentTime;
      // Temporarily open masterGain if sequencer is currently stopped so audition/hit sounds can be heard
      if (!this.isPlaying && this.masterGain) {
        this.paramCache.delete(this.masterGain.gain);
        this.liveAuditionUntilTime = Math.max(
          this.liveAuditionUntilTime,
          now + durationSec + 0.18
        );
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(
          this.masterVolToGain(this.projectRef.globalFx.masterVolume),
          now
        );
        // Gently ramp back down to 0 after the hit audition finishes
        this.masterGain.gain.setTargetAtTime(0.0, now + durationSec + 0.1, 0.05);
      }
      this.triggerTrackNote(
        trackIndex,
        { midiNote, velocity, durationSteps: 1, glide: false },
        now,
        durationSec,
        velocity,
        {}
      );
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(fire);
    } else {
      fire();
    }
  }

  private enforceTrackPolyphony(
    trackIndex: number,
    trk: TrackConfig,
    when: number
  ): void {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const isEco = Boolean(this.projectRef.ecoMode);
    const list = this.activeVoicesByTrack[trackIndex];
    if (!list) return;

    const maxPoly = trk.isDrum
      ? isEco
        ? 2
        : 3
      : trk.synth.voice.mode === 'mono'
        ? 2
        : trackIndex === 6
          ? isEco
            ? 5
            : 8
          : isEco
            ? 3
            : 5;

    if (list.length < maxPoly) return;

    const toSteal = list.length - maxPoly + 1;
    const fadeStart = Math.max(ctx.currentTime, when);
    for (let i = 0; i < toSteal; i++) {
      const victim = list.shift();
      if (!victim) break;
      this.activeVoiceGains.delete(victim.vca);
      try {
        victim.vca.gain.cancelScheduledValues(fadeStart);
        victim.vca.gain.setValueAtTime(
          Math.max(0.0001, victim.vca.gain.value),
          fadeStart
        );
        victim.vca.gain.linearRampToValueAtTime(0.0001, fadeStart + 0.005);
      } catch {
        // Ignore already-ended voice
      }
    }
  }

  private triggerTrackNote(
    trackIndex: number,
    noteEvent: NoteEvent,
    startTime: number,
    gateDurationSec: number,
    velocityScale: number,
    pLocks: Record<string, number>
  ): void {
    const ctx = this.audioCtx;
    const ch = this.trackChannels[trackIndex];
    const trk: TrackConfig | undefined = this.projectRef.tracks[trackIndex];
    if (!ctx || !ch || !trk) return;

    this.enforceTrackPolyphony(trackIndex, trk, startTime);

    const synth = trk.synth;
    const vel = Math.min(1, Math.max(0.05, noteEvent.velocity * velocityScale));

    // Track explicit overrides (P-Lock, Scene Crossfader, Kaoss) separately so
    // non-ProSynth modules only override their own parameters when modulated.
    const overrides: SynthVoiceContext['overrides'] = {
      ...(pLocks.cutoff !== undefined ? { cutoff: pLocks.cutoff } : {}),
      ...(pLocks.resonance !== undefined ? { resonance: pLocks.resonance } : {}),
      ...(pLocks.fmDirt !== undefined ? { fmDepth: pLocks.fmDirt } : {}),
      ...(pLocks.ampDecay !== undefined ? { ampDecay: pLocks.ampDecay } : {}),
    };

    // Resolve P-Lock & Kaoss overrides
    let cutoff = pLocks.cutoff ?? synth.filter.cutoff;
    let resonance = pLocks.resonance ?? synth.filter.resonance;
    let fmDepth = pLocks.fmDirt ?? synth.osc2.fmDepth;
    let ampDecay = pLocks.ampDecay ?? synth.ampEnv.decay;
    let kaossPitchSemis = 0;

    // Apply Scene Crossfader morphing
    const sceneXf = this.projectRef.sceneCrossfader;
    const cutoffPath = `tracks.${trackIndex}.synth.filter.cutoff`;
    if (
      sceneXf > 0.01 &&
      cutoffPath in this.projectRef.sceneA &&
      cutoffPath in this.projectRef.sceneB
    ) {
      const a = this.projectRef.sceneA[cutoffPath];
      const b = this.projectRef.sceneB[cutoffPath];
      cutoff = a + (b - a) * sceneXf;
      overrides.cutoff = cutoff;
    }

    // Apply Kaoss Pad per-track X/Y warp if active (main Kaoss or Performance-only Kaoss)
    const activeKaoss =
      this.performanceOverridesActive &&
      this.perfKaossActive &&
      this.perfKaossActive.targets.includes(trackIndex)
        ? this.perfKaossActive
        : this.kaossActive && this.kaossActive.targets.includes(trackIndex)
          ? this.kaossActive
          : null;

    if (activeKaoss) {
      const applyAxisVoice = (dest: KaossAxisDest, val: number) => {
        if (dest === 'cutoff') {
          cutoff = 80 * Math.pow(16000 / 80, val);
          overrides.cutoff = cutoff;
        } else if (dest === 'resonance') {
          resonance = 0.7 + val * 14;
          overrides.resonance = resonance;
        } else if (dest === 'fmDepth') {
          fmDepth = val * 0.9;
          overrides.fmDepth = fmDepth;
        } else if (dest === 'decay') {
          ampDecay = 0.04 + val * 1.4;
          overrides.ampDecay = ampDecay;
        } else if (dest === 'pitch') {
          kaossPitchSemis = Math.round((val - 0.5) * 24);
        }
      };
      applyAxisVoice(activeKaoss.xDest, activeKaoss.x);
      applyAxisVoice(activeKaoss.yDest, activeKaoss.y);
    }

    const engineId = resolveTrackEngineId(trk);

    // Compute fundamental frequency (with Key-Lock drum tuning for ProSynth drum tracks)
    let midi = noteEvent.midiNote + kaossPitchSemis;
    if (engineId === 'pro-synth' && trk.isDrum && synth.voice.keyTunedDrum) {
      midi = 36 + this.projectRef.rootNote + kaossPitchSemis;
    }
    const baseFreq = midiToFreq(midi);

    const transientUnit = trk.insertFx.find(
      (fx) => fx.type === 'transientShaper' && fx.enabled
    );
    const transAtk = transientUnit ? (transientUnit.params.attack ?? 0.35) : 0;
    const transSus = transientUnit ? (transientUnit.params.sustain ?? 0) : 0;
    const chorusUnit = trk.insertFx.find(
      (fx) => fx.type === 'chorusTape' && fx.enabled
    );
    const chorusWowCents = chorusUnit
      ? (Math.sin(startTime * Math.max(0.2, chorusUnit.params.rate ?? 0.8) * 6.28) *
          (chorusUnit.params.wow ?? 0.15) *
          26) +
        (chorusUnit.params.depth ?? 0.35) * 8
      : 0;

    // Analog slop micro-drift
    const slopCents =
      (Math.random() * 2 - 1) * (synth.voice.analogSlop || 0) * 8 +
      chorusWowCents;

    const isTied = (noteEvent.durationSteps || 1) > 1;

    const isTapeStop =
      this.projectRef.performance.activePunchInFx === 'tape-stop';
    const registerOsc = (osc: OscillatorNode) => {
      this.activeVoiceOscs.add(osc);
      if (isTapeStop) {
        osc.detune.linearRampToValueAtTime(
          -2200,
          startTime + Math.max(0.18, gateDurationSec)
        );
      }
    };

    const synthModule = getSynthModule(engineId);
    const params =
      engineId === 'pro-synth'
        ? trk.synth
        : (trk.moduleParams?.[engineId] ??
          synthModule.createDefaultParams(trackIndex, trk));

    synthModule.triggerVoice(
      {
        ctx,
        destination: ch.inputGain,
        reverbSendDest: ch.reverbSendGain,
        delaySendDest: ch.delaySendGain,
        kaossCoords: activeKaoss
          ? { x: activeKaoss.x, y: activeKaoss.y }
          : this.performanceOverridesActive && this.perfKaossActive
            ? { x: this.perfKaossActive.x, y: this.perfKaossActive.y }
            : this.kaossActive
              ? { x: this.kaossActive.x, y: this.kaossActive.y }
              : null,
        track: trk,
        trackIndex,
        project: this.projectRef,
        noteEvent,
        startTime,
        gateDurationSec,
        velocity: vel,
        pLocks,
        cutoff,
        resonance,
        fmDepth,
        ampDecay,
        overrides,
        baseFreq,
        slopCents,
        transAtk,
        transSus,
        isTied,
        isTapeStop,
        noiseBuffers: this.noiseBuffers,
        prevMonophonicFreq: this.lastMonophonicFreqByTrack[trackIndex] || baseFreq,
        setLastMonophonicFreq: (freq) => {
          this.lastMonophonicFreqByTrack[trackIndex] = freq;
        },
        registerOsc,
        unregisterOsc: (osc) => {
          this.activeVoiceOscs.delete(osc);
        },
        registerGain: (gain) => {
          this.activeVoiceGains.add(gain);
          this.activeVoicesByTrack[trackIndex]?.push({ vca: gain, startTime });
        },
        unregisterGain: (gain) => {
          this.activeVoiceGains.delete(gain);
          const list = this.activeVoicesByTrack[trackIndex];
          if (list) {
            const idx = list.findIndex((item) => item.vca === gain);
            if (idx >= 0) list.splice(idx, 1);
          }
        },
      },
      params
    );
  }

  // ==========================================================================
  // INTERNAL LIVE RESAMPLER (1-4 Bars Capture & Pad Playback)
  // ==========================================================================

  public startResampling(): void {
    const ctx = this.ensureInitialized();
    if (!this.masterLimiter || this.isResamplingFlag) return;

    this.resamplerChunksL = [];
    this.resamplerChunksR = [];
    this.isResamplingFlag = true;

    const proc = ctx.createScriptProcessor(4096, 2, 2);
    const silent = ctx.createGain();
    silent.gain.value = 0;

    proc.onaudioprocess = (ev: AudioProcessingEvent) => {
      if (!this.isResamplingFlag) return;
      const inBuf = ev.inputBuffer;
      const l = inBuf.getChannelData(0);
      const r = inBuf.numberOfChannels > 1 ? inBuf.getChannelData(1) : l;
      this.resamplerChunksL.push(new Float32Array(l));
      this.resamplerChunksR.push(new Float32Array(r));
    };

    this.masterLimiter.connect(proc);
    proc.connect(silent);
    silent.connect(ctx.destination);
    this.resamplerProcessor = proc;
  }

  public stopResampling(): boolean {
    if (!this.isResamplingFlag || !this.audioCtx) return false;
    this.isResamplingFlag = false;

    if (this.resamplerProcessor) {
      try {
        this.masterLimiter?.disconnect(this.resamplerProcessor);
        this.resamplerProcessor.disconnect();
      } catch {
        // Ignore
      }
      this.resamplerProcessor = null;
    }

    const totalLen = this.resamplerChunksL.reduce((a, b) => a + b.length, 0);
    if (totalLen === 0) return false;

    const buf = this.audioCtx.createBuffer(2, totalLen, this.audioCtx.sampleRate);
    const outL = buf.getChannelData(0);
    const outR = buf.getChannelData(1);
    let offset = 0;
    for (let i = 0; i < this.resamplerChunksL.length; i++) {
      outL.set(this.resamplerChunksL[i], offset);
      outR.set(this.resamplerChunksR[i], offset);
      offset += this.resamplerChunksL[i].length;
    }

    this.resamplerBuffer = buf;
    this.resamplerChunksL = [];
    this.resamplerChunksR = [];
    return true;
  }

  public hasResampledAudio(): boolean {
    return Boolean(this.resamplerBuffer);
  }

  public triggerResampledPad(): void {
    const ctx = this.ensureInitialized();
    if (!this.resamplerBuffer || !this.masterCompressor) return;
    const src = ctx.createBufferSource();
    src.buffer = this.resamplerBuffer;
    src.connect(this.masterCompressor);
    src.start();
  }

  public downloadResampledLoopWav(): void {
    if (!this.resamplerBuffer) return;
    const blob = encodeWav16BitStereo(
      this.resamplerBuffer.getChannelData(0),
      this.resamplerBuffer.getChannelData(1),
      this.resamplerBuffer.sampleRate
    );
    downloadAudioBlob(blob, `${this.projectRef.name}-resampled-loop.wav`);
  }

  // ==========================================================================
  // OFFLINE / SYNTHESIZED MASTER WAV & 8-TRACK STEM EXPORTER
  // ==========================================================================

  public exportRenderedPatternWav(isolatedTrackIndex?: number): void {
    const p = this.projectRef;
    const pat =
      p.patterns[p.activePatternId] ?? Object.values(p.patterns)[0];
    const sampleRate = 48000;
    const stepSec = 60 / Math.max(40, p.bpm) / 4;
    const totalSteps = (pat?.bars ?? 2) * 16;
    const durationSec = totalSteps * stepSec + 0.6;
    const totalSamples = Math.floor(sampleRate * durationSec);

    const left = new Float32Array(totalSamples);
    const right = new Float32Array(totalSamples);

    const tracksToRender =
      isolatedTrackIndex !== undefined
        ? [p.tracks[isolatedTrackIndex]]
        : p.tracks.filter((t) => !t.mixer.mute);

    for (const trk of tracksToRender) {
      if (!trk) continue;
      const seq = pat.tracks[trk.index];
      if (!seq) continue;

      for (let s = 0; s < totalSteps; s++) {
        const step = seq.steps[s % seq.lengthSteps];
        if (!step || !step.active) continue;

        const startSample = Math.floor(s * stepSec * sampleRate);
        for (const noteEv of step.notes) {
          const freq = midiToFreq(noteEv.midiNote);
          const noteDurSec = Math.max(
            0.08,
            trk.isDrum
              ? trk.synth.ampEnv.decay
              : noteEv.durationSteps * stepSec * 0.9
          );
          const noteSamples = Math.floor(noteDurSec * sampleRate);
          const gain = trk.mixer.volume * step.velocity * 0.25;
          const pan = trk.mixer.pan;
          const gainL = gain * Math.cos(((pan + 1) * Math.PI) / 4);
          const gainR = gain * Math.sin(((pan + 1) * Math.PI) / 4);

          for (let i = 0; i < noteSamples && startSample + i < totalSamples; i++) {
            const tSec = i / sampleRate;
            const env = Math.exp(-tSec / Math.max(0.04, noteDurSec * 0.45));
            const curFreq =
              trk.index === 0 ? freq * (1 + 2.2 * Math.exp(-tSec * 38)) : freq;
            const rawSample =
              trk.index === 2
                ? (Math.random() * 2 - 1) * env
                : Math.sin(2 * Math.PI * curFreq * tSec) * env;
            left[startSample + i] += rawSample * gainL;
            right[startSample + i] += rawSample * gainR;
          }
        }
      }
    }

    const blob = encodeWav16BitStereo(left, right, sampleRate);
    const safeProj = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (isolatedTrackIndex !== undefined) {
      const trkName =
        p.tracks[isolatedTrackIndex]?.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') ??
        `track-${isolatedTrackIndex + 1}`;
      downloadAudioBlob(
        blob,
        `${safeProj}-stem-0${isolatedTrackIndex + 1}-${trkName}.wav`
      );
    } else {
      downloadAudioBlob(
        blob,
        `${safeProj}-${p.activePatternId.toLowerCase()}-master-48khz.wav`
      );
    }
  }

  public exportAll8StemsWav(): void {
    for (let i = 0; i < 8; i++) {
      window.setTimeout(() => {
        this.exportRenderedPatternWav(i);
      }, i * 220);
    }
  }

  public async dispose(): Promise<void> {
    this.stop();
    if (this.resamplerProcessor) {
      try {
        this.resamplerProcessor.disconnect();
      } catch {
        // Ignore
      }
      this.resamplerProcessor = null;
    }
    this.playheadListeners.clear();
    const ctx = this.audioCtx;
    const gain = this.masterGain;
    this.audioCtx = null;
    this.masterGain = null;
    await audioGuard.gracefulCloseContext(ctx, gain, 20);
  }

  private notifyPlayhead(globalStep: number, trackSteps: number[]): void {
    for (const listener of this.playheadListeners) {
      listener(globalStep, trackSteps);
    }
  }
}
