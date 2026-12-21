import {
  createDefaultModuleParamsForTrack,
  createNoiseBuffers,
  getSynthModule,
  toProjectConfigShim,
  toTrackConfigShim,
} from './grooveboxAdapter';
import {
  buildInsertFxNode,
  type BuiltInsertFxNode,
} from './insertFx';
import type {
  ModulizerInsertFxUnit,
  ModulizerProject,
  ModulizerTrack,
  VoiceModOverrides,
} from '../types';
import { midiToFreq } from '../types';

export interface TrackChannelGraph {
  input: GainNode;
  preFilter: BiquadFilterNode;
  insertChain: BuiltInsertFxNode[];
  insertSignature: string;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  gain: GainNode;
  panner: StereoPannerNode;
  reverbSendGain: GainNode;
  delaySendGain: GainNode;
  analyser: AnalyserNode;
  meterBuf: Uint8Array<ArrayBuffer>;
}

const ENGINE_INPUT_TRIM: Record<string, number> = {
  'tr-808': 0.72,
  'tr-909': 0.70,
  'linndrum': 0.65,
  'tb-303': 0.60,
  'sh-101': 0.68,
  'minimoog-d': 0.62,
  'bass-station-2': 0.60,
  'juno-106': 0.82,
  'jupiter-8': 0.78,
  'prophet-5': 0.78,
  'oberheim-obxa': 0.78,
  'korg-ms20': 0.58,
  'korg-ms2000': 0.72,
  'arp-odyssey': 0.64,
  'yamaha-dx7': 0.76,
  'pro-synth': 0.75,
};

function createReverbImpulse(ctx: AudioContext, durationSec = 2.4, decay = 2.8): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * durationSec));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      data[i] = (Math.random() * 2 - 1) * env * 0.65;
    }
  }
  return impulse;
}

export class ModulizerAudioEngine {
  private ctx: AudioContext | null = null;
  private channels: TrackChannelGraph[] = [];
  private masterFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;

  private reverbInput: GainNode | null = null;
  private reverbReturn: GainNode | null = null;

  private delayInput: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayReturn: GainNode | null = null;

  private noiseBuffers: Record<'white' | 'pink' | 'metallic', AudioBuffer> | null = null;
  private activeOscs = new Set<OscillatorNode>();
  private activeGains = new Set<GainNode>();
  private lastMonoFreq: number[] = Array(8).fill(110);
  private projectRef: ModulizerProject | null = null;

  public get audioContext(): AudioContext | null {
    return this.ctx;
  }

  public isActive(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public setProjectRef(project: ModulizerProject): void {
    this.projectRef = project;
    this.syncMixerAndFx(project);
  }

  public async ensureStarted(project?: ModulizerProject): Promise<AudioContext> {
    if (project) {
      this.projectRef = project;
    }
    if (!this.ctx) {
      this.initGraph();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (this.projectRef) {
      this.syncMixerAndFx(this.projectRef);
    }
    return this.ctx!;
  }

  private initGraph(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.noiseBuffers = createNoiseBuffers(ctx);

    // Master Chain
    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 19500;
    masterFilter.Q.value = 0.7;

    const masterComp = ctx.createDynamicsCompressor();
    masterComp.threshold.value = -14;
    masterComp.knee.value = 12;
    masterComp.ratio.value = 3;
    masterComp.attack.value = 0.008;
    masterComp.release.value = 0.16;

    const masterLimiter = ctx.createDynamicsCompressor();
    masterLimiter.threshold.value = -0.6;
    masterLimiter.knee.value = 0;
    masterLimiter.ratio.value = 20;
    masterLimiter.attack.value = 0.001;
    masterLimiter.release.value = 0.06;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.85;

    const masterAnalyser = ctx.createAnalyser();
    masterAnalyser.fftSize = 1024;
    masterAnalyser.smoothingTimeConstant = 0.82;

    masterFilter.connect(masterComp);
    masterComp.connect(masterLimiter);
    masterLimiter.connect(masterGain);
    masterGain.connect(masterAnalyser);
    masterAnalyser.connect(ctx.destination);

    this.masterFilter = masterFilter;
    this.masterGain = masterGain;
    this.masterAnalyser = masterAnalyser;

    // Parallel Reverb Send Bus
    const reverbInput = ctx.createGain();
    reverbInput.gain.value = 1;
    const reverbConvolver = ctx.createConvolver();
    reverbConvolver.buffer = createReverbImpulse(ctx, 2.2, 2.6);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.28;
    reverbInput.connect(reverbConvolver);
    reverbConvolver.connect(reverbReturn);
    reverbReturn.connect(masterFilter);
    this.reverbInput = reverbInput;
    this.reverbReturn = reverbReturn;

    // Parallel Dub Delay Send Bus
    const delayInput = ctx.createGain();
    delayInput.gain.value = 1;
    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = 0.375;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 3200;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.42;
    const delayReturn = ctx.createGain();
    delayReturn.gain.value = 0.32;

    delayInput.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayReturn);
    delayReturn.connect(masterFilter);

    this.delayInput = delayInput;
    this.delayNode = delayNode;
    this.delayFeedback = delayFeedback;
    this.delayReturn = delayReturn;

    // 8 Track Channel Graphs
    this.channels.forEach((ch) => {
      ch.insertChain.forEach((fx) => fx.dispose());
      ch.insertChain = [];
    });
    this.channels = [];
    for (let i = 0; i < 8; i++) {
      const input = ctx.createGain();
      input.gain.value = 1;

      const preFilter = ctx.createBiquadFilter();
      preFilter.type = 'lowpass';
      preFilter.frequency.value = 19500;
      preFilter.Q.value = 0.7;

      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 110;
      eqLow.gain.value = 0;

      const eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = 1000;
      eqMid.Q.value = 1.0;
      eqMid.gain.value = 0;

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 5200;
      eqHigh.gain.value = 0;

      const gain = ctx.createGain();
      gain.gain.value = 0.85;

      const panner = ctx.createStereoPanner();
      panner.pan.value = 0;

      const reverbSendGain = ctx.createGain();
      reverbSendGain.gain.value = 0;

      const delaySendGain = ctx.createGain();
      delaySendGain.gain.value = 0;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      input.connect(preFilter);
      preFilter.connect(eqLow);
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(gain);
      gain.connect(panner);
      panner.connect(analyser);
      analyser.connect(masterFilter);

      // Post-fader sends
      gain.connect(reverbSendGain);
      reverbSendGain.connect(reverbInput);
      gain.connect(delaySendGain);
      delaySendGain.connect(delayInput);

      this.channels.push({
        input,
        preFilter,
        insertChain: [],
        insertSignature: '[]',
        eqLow,
        eqMid,
        eqHigh,
        gain,
        panner,
        reverbSendGain,
        delaySendGain,
        analyser,
        meterBuf: new Uint8Array(new ArrayBuffer(256)),
      });
    }
  }

  public getTrackChannel(trackIndex: number): TrackChannelGraph | null {
    return this.channels[trackIndex] ?? null;
  }

  public getMasterAnalyser(): AnalyserNode | null {
    return this.masterAnalyser;
  }

  public getTrackLevels(): number[] {
    return this.channels.map((ch) => {
      ch.analyser.getByteTimeDomainData(ch.meterBuf);
      let peak = 0;
      for (let i = 0; i < ch.meterBuf.length; i++) {
        const amp = Math.abs(ch.meterBuf[i] - 128) / 128;
        if (amp > peak) peak = amp;
      }
      return Math.min(1, peak * 1.4);
    });
  }

  private rebuildInsertChainIfNeeded(
    ch: TrackChannelGraph,
    units: ModulizerInsertFxUnit[]
  ): void {
    if (!this.ctx) return;
    const sig = JSON.stringify(units);
    if (sig === ch.insertSignature) return;
    ch.insertSignature = sig;

    // Disconnect previous chain cleanly
    try {
      ch.preFilter.disconnect();
    } catch {
      // Ignore
    }
    ch.insertChain.forEach((node) => node.dispose());
    ch.insertChain = [];

    if (!units || units.length === 0) {
      ch.preFilter.connect(ch.eqLow);
      return;
    }

    let prev: AudioNode = ch.preFilter;
    for (const unit of units) {
      const built = buildInsertFxNode(this.ctx, unit);
      prev.connect(built.input);
      prev = built.output;
      ch.insertChain.push(built);
    }
    prev.connect(ch.eqLow);
  }

  public triggerSidechainPulse(sourceTrackIndex: number, startTime: number): void {
    if (!this.ctx) return;
    const when = Math.max(this.ctx.currentTime, startTime);
    for (const ch of this.channels) {
      for (const fx of ch.insertChain) {
        if (
          fx.duckGain &&
          fx.sidechainSourceTrack === sourceTrackIndex
        ) {
          const amt = fx.sidechainAmount ?? 0.72;
          const rel = fx.sidechainRelease ?? 0.18;
          const floor = Math.max(0.05, 1 - amt * 0.9);
          fx.duckGain.gain.cancelScheduledValues(when);
          fx.duckGain.gain.setValueAtTime(1, when);
          fx.duckGain.gain.linearRampToValueAtTime(floor, when + 0.008);
          fx.duckGain.gain.exponentialRampToValueAtTime(1, when + Math.max(0.05, rel));
        }
      }
    }
  }

  public applyContinuousChannelParam(
    trackIndex: number,
    target: 'channelFilterCutoff' | 'channelFilterRes' | 'pan' | 'volume' | 'reverbSend' | 'delaySend',
    value: number
  ): void {
    if (!this.ctx) return;
    const ch = this.channels[trackIndex];
    if (!ch) return;
    const now = this.ctx.currentTime;
    switch (target) {
      case 'channelFilterCutoff':
        ch.preFilter.frequency.setTargetAtTime(value, now, 0.025);
        break;
      case 'channelFilterRes':
        ch.preFilter.Q.setTargetAtTime(value, now, 0.025);
        break;
      case 'pan':
        ch.panner.pan.setTargetAtTime(value, now, 0.02);
        break;
      case 'volume':
        ch.gain.gain.setTargetAtTime(value, now, 0.02);
        break;
      case 'reverbSend':
        ch.reverbSendGain.gain.setTargetAtTime(value, now, 0.025);
        break;
      case 'delaySend':
        ch.delaySendGain.gain.setTargetAtTime(value, now, 0.025);
        break;
    }
  }

  public syncMixerAndFx(project: ModulizerProject): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const anySolo = project.tracks.some((t) => t.mixer.solo);

    for (let i = 0; i < this.channels.length; i++) {
      const ch = this.channels[i];
      const track = project.tracks[i];
      if (!ch || !track) continue;

      this.rebuildInsertChainIfNeeded(ch, track.insertFx);

      const trim = ENGINE_INPUT_TRIM[track.engineId] ?? 0.72;
      ch.input.gain.setTargetAtTime(trim, now, 0.02);

      const audible = anySolo ? track.mixer.solo : !track.mixer.mute;
      const targetVol = audible ? Math.max(0, Math.min(1.5, track.mixer.volume)) : 0;
      ch.gain.gain.setTargetAtTime(targetVol, now, 0.015);
      ch.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, track.mixer.pan)), now, 0.015);
      ch.eqLow.gain.setTargetAtTime(track.mixer.eqLow, now, 0.02);
      ch.eqMid.gain.setTargetAtTime(track.mixer.eqMid, now, 0.02);
      ch.eqHigh.gain.setTargetAtTime(track.mixer.eqHigh, now, 0.02);
      ch.reverbSendGain.gain.setTargetAtTime(audible ? track.mixer.reverbSend : 0, now, 0.02);
      ch.delaySendGain.gain.setTargetAtTime(audible ? track.mixer.delaySend : 0, now, 0.02);
    }

    if (this.masterFilter) {
      this.masterFilter.frequency.setTargetAtTime(
        Math.max(80, Math.min(20000, project.globalFx.masterFilterCutoff)),
        now,
        0.02
      );
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0, Math.min(1.5, project.globalFx.masterVolume)),
        now,
        0.02
      );
    }
    if (this.reverbReturn) {
      this.reverbReturn.gain.setTargetAtTime(project.globalFx.reverbReturn, now, 0.03);
    }
    if (this.delayNode) {
      this.delayNode.delayTime.setTargetAtTime(
        Math.max(0.02, Math.min(1.8, project.globalFx.delayTimeSec)),
        now,
        0.04
      );
    }
    if (this.delayFeedback) {
      this.delayFeedback.gain.setTargetAtTime(
        Math.max(0, Math.min(0.9, project.globalFx.delayFeedback)),
        now,
        0.03
      );
    }
    if (this.delayReturn) {
      this.delayReturn.gain.setTargetAtTime(project.globalFx.delayReturn, now, 0.03);
    }
  }

  public triggerStepNote(
    trackIndex: number,
    midiNote: number,
    velocity: number,
    gateDurationSec: number,
    startTime?: number,
    overrides?: VoiceModOverrides
  ): void {
    if (!this.ctx || !this.projectRef) return;
    const ch = this.channels[trackIndex];
    const track = this.projectRef.tracks[trackIndex];
    if (!ch || !track) return;

    const when = startTime !== undefined ? Math.max(this.ctx.currentTime, startTime) : this.ctx.currentTime;
    const finalMidi = Math.max(0, Math.min(127, midiNote + (overrides?.pitchOffset ?? 0)));
    const vel = Math.max(0.01, Math.min(1, velocity));
    const dur = Math.max(0.03, Math.min(6, gateDurationSec));

    this.invokeSynthModule(track, ch, finalMidi, vel, dur, when, overrides);
    this.triggerSidechainPulse(trackIndex, when);
  }

  /**
   * Used by UI audition buttons AND by Groovebox SynthModulePanels via grooveboxAdapter.
   */
  public triggerLiveNote(
    trackIndex: number,
    midiNote: number,
    velocity = 0.9,
    durationSec = 0.25
  ): void {
    void this.ensureStarted().then(() => {
      if (!this.ctx || !this.projectRef) return;
      const ch = this.channels[trackIndex];
      const track = this.projectRef.tracks[trackIndex];
      if (!ch || !track) return;
      this.invokeSynthModule(track, ch, midiNote, velocity, durationSec, this.ctx.currentTime);
    });
  }

  private invokeSynthModule(
    track: ModulizerTrack,
    ch: TrackChannelGraph,
    midiNote: number,
    velocity: number,
    gateDurationSec: number,
    startTime: number,
    overrides?: VoiceModOverrides
  ): void {
    if (!this.ctx || !this.projectRef) return;
    const mod = getSynthModule(track.engineId);
    const savedParams = track.moduleParams[track.engineId];
    const params =
      savedParams && Object.keys(savedParams).length > 0
        ? savedParams
        : createDefaultModuleParamsForTrack(track.engineId, track);

    const trackShim = toTrackConfigShim(track);
    const projectShim = toProjectConfigShim(this.projectRef);

    const baseFreq = midiToFreq(midiNote);
    const cutoff =
      overrides?.cutoff !== undefined
        ? overrides.cutoff
        : typeof params.cutoff === 'number'
        ? params.cutoff
        : 2400;
    const resonance =
      overrides?.resonance !== undefined
        ? overrides.resonance
        : typeof params.resonance === 'number'
        ? params.resonance
        : 2.0;
    const fmDepth = overrides?.fmDepth ?? 0;
    const ampDecay = overrides?.ampDecay ?? 0.35;

    const voiceCtx = {
      ctx: this.ctx,
      destination: ch.input,
      reverbSendDest: this.reverbInput ?? undefined,
      delaySendDest: this.delayInput ?? undefined,
      kaossCoords: null,
      track: trackShim,
      trackIndex: track.index,
      project: projectShim,
      noteEvent: {
        midiNote,
        velocity,
        durationSteps: 1,
        glide: false,
      },
      startTime,
      gateDurationSec,
      velocity,
      pLocks: {},
      cutoff,
      resonance,
      fmDepth,
      ampDecay,
      overrides: {
        cutoff: overrides?.cutoff,
        resonance: overrides?.resonance,
        fmDepth: overrides?.fmDepth,
        ampDecay: overrides?.ampDecay,
      },
      baseFreq,
      slopCents: 0,
      transAtk: 0,
      transSus: 0,
      isTied: false,
      isTapeStop: false,
      noiseBuffers: this.noiseBuffers,
      prevMonophonicFreq: this.lastMonoFreq[track.index] ?? baseFreq,
      setLastMonophonicFreq: (freq: number) => {
        this.lastMonoFreq[track.index] = freq;
      },
      registerOsc: (osc: OscillatorNode) => {
        this.activeOscs.add(osc);
      },
      unregisterOsc: (osc: OscillatorNode) => {
        this.activeOscs.delete(osc);
      },
      registerGain: (g: GainNode) => {
        this.activeGains.add(g);
      },
      unregisterGain: (g: GainNode) => {
        this.activeGains.delete(g);
      },
    };

    try {
      mod.triggerVoice(voiceCtx, params);
    } catch (err) {
      // Prevent a malformed module param from killing the scheduler loop
      console.warn(`[MODULIZER] triggerVoice error on track ${track.index} (${track.engineId}):`, err);
    }
  }

  public panic(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    this.activeOscs.forEach((osc) => {
      try {
        osc.stop(now + 0.01);
      } catch {
        // Already stopped
      }
    });
    this.activeOscs.clear();

    this.activeGains.forEach((g) => {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0, now, 0.005);
      } catch {
        // Ignore
      }
    });
    this.activeGains.clear();

    if (this.delayFeedback) {
      this.delayFeedback.gain.cancelScheduledValues(now);
      this.delayFeedback.gain.setTargetAtTime(0, now, 0.01);
      if (this.projectRef) {
        this.delayFeedback.gain.setTargetAtTime(
          this.projectRef.globalFx.delayFeedback,
          now + 0.25,
          0.05
        );
      }
    }
  }

  public async suspendAndCleanup(): Promise<void> {
    this.panic();
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.ctx = null;

    if (this.masterGain) {
      try {
        const now = ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0, now, 0.008);
      } catch {
        // Ignore
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 25));
    try {
      await ctx.close();
    } catch {
      // Ignore already closed
    }
    this.channels.forEach((ch) => {
      ch.insertChain.forEach((fx) => fx.dispose());
      ch.insertChain = [];
    });
    this.channels = [];
    this.masterFilter = null;
    this.masterGain = null;
    this.masterAnalyser = null;
    this.reverbInput = null;
    this.reverbReturn = null;
    this.delayInput = null;
    this.delayNode = null;
    this.delayFeedback = null;
    this.delayReturn = null;
    this.noiseBuffers = null;
  }
}
