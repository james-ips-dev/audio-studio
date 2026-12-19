/**
 * src/instruments/sample-groovebox/audio/SampleGrooveboxEngine.ts
 *
 * Master Transport Lookahead Clock, Song Arranger Engine, Performance Overrides,
 * Kaoss Live Modulator, Live Resampler, and Offline Master/8-Stem WAV Exporter.
 *
 * Delegates all sample voice generation strictly to `SampleVoiceEngine` and
 * per-track insert FX/mixing strictly to `TrackChannelStrip`.
 */

import { audioGuard } from '../../../core/audioGuard';
import {
  downloadAudioBlob,
  encodeWav16BitStereo,
} from '../../../shared-ui/WavExporter';
import type {
  KaossAxisDest,
  PunchInFxType,
  SamplerGrooveboxProject,
  StepData,
  Subdivision,
  TrigCondition,
} from '../types';
import { normalizeAudioBufferForTablet } from './sampleImportPipeline';
import { SampleVoiceEngine } from './SampleVoiceEngine';
import {
  createTrackChannelStrip,
  syncTrackChannelStrip,
  type TrackChannelStripGraph,
} from './TrackChannelStrip';

export type StepPlayheadListener = (
  globalStep: number,
  trackSteps: number[]
) => void;

export interface PerformanceMixerOverrides {
  volumes: number[];
  pans: number[];
  reverbSends: number[];
  mutes: boolean[];
  solos: boolean[];
}

function makeImpulseResponse(
  audioCtx: BaseAudioContext,
  durationSec: number = 1.8,
  decay: number = 2.6
): AudioBuffer {
  const len = Math.floor(audioCtx.sampleRate * durationSec);
  const ir = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const ch = ir.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
    }
  }
  return ir;
}

function subdivisionToDelaySeconds(div: Subdivision, bpm: number): number {
  const beat = 60 / Math.max(40, bpm);
  switch (div) {
    case '1/4':
      return beat;
    case '1/8':
      return beat * 0.5;
    case '1/8D':
      return beat * 0.75;
    case '1/8T':
      return beat / 3;
    case '1/16':
      return beat * 0.25;
    case '1/16D':
      return beat * 0.375;
    case '1/16T':
      return beat / 6;
    case '1/32':
      return beat * 0.125;
    default:
      return beat * 0.375;
  }
}

export class SampleGrooveboxEngine {
  public readonly voiceEngine: SampleVoiceEngine = new SampleVoiceEngine();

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

  private trackChannels: TrackChannelStripGraph[] = [];

  private projectRef: SamplerGrooveboxProject;
  private numTracks: number = 8;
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
  private playheadTimeouts: Set<number> = new Set();
  private playheadRafId: number | null = null;
  private scheduledPlayheads: Array<{
    time: number;
    globalStep: number;
    trackSteps: number[];
    songCell: number | null;
  }> = [];
  private lastNotifiedGlobalStep: number = -1;
  private masterParamCache: Map<AudioParam, number> = new Map();
  private beatRepeatRate: '1/8' | '1/16' | '1/32' = '1/16';
  private nextStepTime: number = 0;
  private currentGlobalStep: number = 0;
  private loopCycleCount: number = 0;
  private prevStepTriggeredByTrack: boolean[] = Array(8).fill(false);
  private sustainedStepsRemaining: number[] = Array(8).fill(0);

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
  private resamplerSilentSink: GainNode | null = null;
  private resamplerChunksL: Float32Array[] = [];
  private resamplerChunksR: Float32Array[] = [];
  private isResamplingFlag: boolean = false;

  constructor(initialProject: SamplerGrooveboxProject) {
    this.projectRef = initialProject;
    this.numTracks = initialProject.tracks.length || 8;
  }

  public updateProject(project: SamplerGrooveboxProject): void {
    const wasPlaying = this.isPlaying;
    this.projectRef = project;
    this.numTracks = project.tracks.length || 8;
    this.syncMixerAndMasterGraph();
    this.isPlaying = wasPlaying;
  }

  public registerSampleBuffer(sampleId: string, buffer: AudioBuffer): void {
    this.voiceEngine.setSampleBuffer(sampleId, buffer);
  }

  public getSampleBuffer(sampleId: string | null | undefined): AudioBuffer | null {
    return this.voiceEngine.getSampleBuffer(sampleId);
  }

  public getTrackPlayheadNormalized(trackIndex: number): number | null {
    if (!this.audioCtx || this.audioCtx.state !== 'running') return null;
    return this.voiceEngine.getActiveTrackPlayhead(
      trackIndex,
      this.audioCtx.currentTime
    );
  }

  /**
   * Immediately auditions an arbitrary `AudioBuffer` (or slice region `[startSec, endSec]`)
   * through the master bus—used by `LibraryProjectDrawer` tap-to-preview and `WaveformSlicerCanvas` slice tap.
   */
  public auditionBufferRegion(
    buffer: AudioBuffer,
    startSec: number = 0,
    endSec?: number,
    reverse: boolean = false
  ): void {
    const ctx = this.ensureInitialized();
    const fire = () => {
      const dest = this.masterCompressor ?? ctx.destination;
      const now = ctx.currentTime;

      let playBuf = buffer;
      if (reverse) {
        playBuf = ctx.createBuffer(
          buffer.numberOfChannels,
          buffer.length,
          buffer.sampleRate
        );
        for (let c = 0; c < buffer.numberOfChannels; c++) {
          const src = buffer.getChannelData(c);
          const dst = playBuf.getChannelData(c);
          for (let i = 0; i < src.length; i++) dst[i] = src[src.length - 1 - i];
        }
      }

      const s = Math.max(0, Math.min(playBuf.duration - 0.005, startSec));
      const e =
        endSec !== undefined && endSec > s + 0.005
          ? Math.min(playBuf.duration, endSec)
          : playBuf.duration;
      const dur = Math.max(0.005, e - s);
      const playOffset = reverse ? Math.max(0, playBuf.duration - e) : s;

      const srcNode = ctx.createBufferSource();
      srcNode.buffer = playBuf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.82, now);
      g.gain.setValueAtTime(0.82, Math.max(now, now + dur - 0.006));
      g.gain.linearRampToValueAtTime(0.0001, now + dur);

      srcNode.connect(g);
      g.connect(dest);
      srcNode.start(now, playOffset, dur);
      srcNode.stop(now + dur + 0.01);
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(fire);
    } else {
      fire();
    }
  }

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
    if (this.audioCtx && this.masterFilter) {
      this.masterParamCache.clear();
      const now = this.audioCtx.currentTime;
      if (held) {
        this.masterFilter.type = 'highpass';
        this.masterFilter.frequency.setTargetAtTime(900, now, 0.25);
      } else {
        this.masterFilter.type = 'lowpass';
        this.masterFilter.frequency.setTargetAtTime(
          this.projectRef.globalFx.masterFilterCutoff,
          now,
          0.03
        );
      }
    }
  }

  public setPunchInFx(
    fx: PunchInFxType,
    beatRepeatRate: '1/8' | '1/16' | '1/32' = '1/16'
  ): void {
    this.projectRef.performance.activePunchInFx = fx;
    this.beatRepeatRate = beatRepeatRate;
    const ctx = this.audioCtx;
    if (!ctx || !this.masterFilter) return;
    this.masterParamCache.clear();
    const now = ctx.currentTime;

    if (fx === 'tape-stop') {
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.cancelScheduledValues(now);
      this.masterFilter.frequency.setValueAtTime(16000, now);
      this.masterFilter.frequency.exponentialRampToValueAtTime(85, now + 0.45);
    } else if (fx === 'dub-wash') {
      if (this.delayFeedbackGain && this.reverbReturnGain) {
        this.delayFeedbackGain.gain.setTargetAtTime(0.84, now, 0.04);
        this.reverbReturnGain.gain.setTargetAtTime(0.75, now, 0.04);
      }
    } else if (fx === 'sub-drop') {
      this.triggerSubDropImpact(now);
    } else if (fx === 'hpf-riser') {
      this.masterFilter.type = 'highpass';
      this.masterFilter.frequency.setTargetAtTime(1200, now, 0.18);
    } else {
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.cancelScheduledValues(now);
      this.masterFilter.frequency.setTargetAtTime(
        this.projectRef.globalFx.masterFilterCutoff,
        now,
        0.03
      );
      this.syncMixerAndMasterGraph();
    }
  }

  private triggerSubDropImpact(when: number): void {
    const ctx = this.audioCtx;
    if (!ctx || !this.masterCompressor) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, when);
    osc.frequency.exponentialRampToValueAtTime(32, when + 0.65);
    g.gain.setValueAtTime(0.75, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.72);
    osc.connect(g);
    g.connect(this.masterCompressor);
    osc.start(when);
    osc.stop(when + 0.75);
  }

  public setKaossWarp(
    active: {
      x: number;
      y: number;
      targets: number[];
      master: boolean;
      xDest?: KaossAxisDest;
      yDest?: KaossAxisDest;
    } | null
  ): void {
    this.kaossActive = active
      ? {
          ...active,
          xDest: active.xDest ?? 'cutoff',
          yDest: active.yDest ?? 'sampleStart',
        }
      : null;
    this.syncMixerAndMasterGraph();
  }

  public setPerformanceOverridesActive(active: boolean): void {
    this.performanceOverridesActive = active;
    this.syncMixerAndMasterGraph();
  }

  public setPerformanceMixerOverrides(
    overrides: PerformanceMixerOverrides | null
  ): void {
    this.perfMixerOverrides = overrides;
    this.syncMixerAndMasterGraph();
  }

  public setPerfKaossWarp(
    active: {
      x: number;
      y: number;
      targets: number[];
      master: boolean;
      xDest?: KaossAxisDest;
      yDest?: KaossAxisDest;
    } | null
  ): void {
    this.perfKaossActive = active
      ? {
          ...active,
          xDest: active.xDest ?? 'cutoff',
          yDest: active.yDest ?? 'resonance',
        }
      : null;
    this.syncMixerAndMasterGraph();
  }

  public panic(): void {
    this.voiceEngine.panic(this.audioCtx);
    this.sustainedStepsRemaining = Array(this.numTracks).fill(0);
    this.masterParamCache.clear();
    if (this.audioCtx) {
      const now = this.audioCtx.currentTime;
      if (this.delayFeedbackGain) {
        this.delayFeedbackGain.gain.cancelScheduledValues(now);
        this.delayFeedbackGain.gain.setValueAtTime(0, now);
      }
      this.syncMixerAndMasterGraph();
    }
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

  private notifyPlayhead(globalStep: number, trackSteps: number[]): void {
    for (const fn of this.playheadListeners) {
      fn(globalStep, trackSteps);
    }
  }

  public getTrackLevels(outLevels: Float32Array): void {
    for (let i = 0; i < this.numTracks; i++) {
      const ch = this.trackChannels[i];
      if (!ch || !ch.analyser || !this.audioCtx || this.audioCtx.state !== 'running') {
        outLevels[i] = 0;
        continue;
      }
      ch.analyser.getFloatTimeDomainData(ch.meterData);
      let peak = 0;
      for (let s = 0; s < ch.meterData.length; s += 4) {
        const abs = Math.abs(ch.meterData[s]);
        if (abs > peak) peak = abs;
      }
      outLevels[i] = Math.min(1, peak * 1.45);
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
      audioGuard.createIsolatedAudioContext('sample-groovebox');
    this.audioCtx = audioCtx;
    this.masterGain = masterGain;
    this.masterParamCache.clear();

    const comp = audioCtx.createDynamicsCompressor();
    const tiltLow = audioCtx.createBiquadFilter();
    tiltLow.type = 'lowshelf';
    tiltLow.frequency.value = 250;

    const tiltHigh = audioCtx.createBiquadFilter();
    tiltHigh.type = 'highshelf';
    tiltHigh.frequency.value = 3200;

    const djFilter = audioCtx.createBiquadFilter();
    djFilter.type = 'lowpass';
    djFilter.frequency.value = 19000;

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

    const revReturn = audioCtx.createGain();
    const convolver = audioCtx.createConvolver();
    convolver.buffer = makeImpulseResponse(audioCtx, 1.8, 2.5);
    convolver.connect(revReturn);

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

    this.trackChannels = [];
    for (let i = 0; i < this.numTracks; i++) {
      this.trackChannels.push(
        createTrackChannelStrip(
          audioCtx,
          comp,
          convolver,
          ecoDly,
          dly,
          true
        )
      );
    }

    this.syncMixerAndMasterGraph();
    return audioCtx;
  }

  private setMasterParam(
    param: AudioParam,
    target: number,
    now: number,
    timeConstant: number
  ): void {
    const prev = this.masterParamCache.get(param);
    if (prev !== undefined && Math.abs(prev - target) < 1e-5) {
      return;
    }
    this.masterParamCache.set(param, target);
    param.cancelScheduledValues(now);
    param.setTargetAtTime(target, now, timeConstant);
  }

  public syncMixerAndMasterGraph(): void {
    const ctx = this.audioCtx;
    if (!ctx || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const p = this.projectRef;
    const isEco = Boolean(p.ecoMode);

    if (this.masterGain) {
      this.setMasterParam(
        this.masterGain.gain,
        this.masterVolToGain(p.globalFx.masterVolume),
        now,
        0.015
      );
    }
    if (this.masterCompressor) {
      this.setMasterParam(
        this.masterCompressor.threshold,
        p.globalFx.masterCompressorThreshold,
        now,
        0.02
      );
      this.setMasterParam(
        this.masterCompressor.ratio,
        p.globalFx.masterCompressorRatio,
        now,
        0.02
      );
    }
    if (this.masterTiltLow && this.masterTiltHigh) {
      const tilt = p.globalFx.masterTiltEq;
      this.setMasterParam(this.masterTiltLow.gain, -tilt * 6, now, 0.02);
      this.setMasterParam(this.masterTiltHigh.gain, tilt * 6, now, 0.02);
    }

    const activeKaoss = this.performanceOverridesActive
      ? this.perfKaossActive ?? this.kaossActive
      : this.kaossActive;

    if (
      this.masterFilter &&
      p.performance.activePunchInFx === 'none' &&
      !this.isBuildDropHeld
    ) {
      let cutoff = p.globalFx.masterFilterCutoff;
      if (activeKaoss && activeKaoss.master && activeKaoss.xDest === 'cutoff') {
        cutoff = 60 * Math.pow(19000 / 60, activeKaoss.x);
      }
      if (this.masterFilter.type !== 'lowpass') {
        this.masterFilter.type = 'lowpass';
      }
      this.setMasterParam(this.masterFilter.frequency, cutoff, now, 0.02);
    }

    if (this.reverbReturnGain && this.reverbEcoFeedback) {
      if (this.reverbConvolver) {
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
          } else {
            if (!this.isConvolverConnected) {
              this.reverbConvolver.connect(this.reverbReturnGain);
              this.isConvolverConnected = true;
            }
            if (this.isEcoReverbConnected) {
              this.reverbEcoFeedback.disconnect(this.reverbReturnGain);
              this.isEcoReverbConnected = false;
            }
          }
        } catch {
          // Safe fallback
        }
      }
      this.setMasterParam(
        this.reverbReturnGain.gain,
        p.globalFx.reverbReturn,
        now,
        0.02
      );
      this.setMasterParam(
        this.reverbEcoFeedback.gain,
        isEco ? 0.42 : 0,
        now,
        0.02
      );
    }

    if (this.delayNode && this.delayFeedbackGain && this.delayReturnGain) {
      this.setMasterParam(
        this.delayNode.delayTime,
        subdivisionToDelaySeconds(p.globalFx.delayDiv, p.bpm),
        now,
        0.02
      );
      this.setMasterParam(
        this.delayFeedbackGain.gain,
        Math.min(0.88, p.globalFx.delayFeedback),
        now,
        0.02
      );
      this.setMasterParam(
        this.delayReturnGain.gain,
        p.globalFx.delayReturn,
        now,
        0.02
      );
    }

    const perfMix =
      this.performanceOverridesActive && this.perfMixerOverrides
        ? this.perfMixerOverrides
        : null;
    const anyMainSolo = p.tracks.some((t) => t.mixer.solo);
    const anyPerfSolo = Boolean(perfMix?.solos.some(Boolean));

    for (let i = 0; i < this.trackChannels.length; i++) {
      const trk = p.tracks[i];
      const strip = this.trackChannels[i];
      if (!trk || !strip) continue;

      const perfMute = perfMix ? Boolean(perfMix.mutes[i]) : false;
      const perfSolo = perfMix ? Boolean(perfMix.solos[i]) : false;
      const audibleMain = anyMainSolo ? trk.mixer.solo : !trk.mixer.mute;
      const audiblePerf = anyPerfSolo ? perfSolo : !perfMute;
      const audible = audibleMain && audiblePerf;

      const perfVolTrim = perfMix ? (perfMix.volumes[i] ?? 0.8) / 0.8 : 1;
      const vol = Math.min(1.25, trk.mixer.volume * perfVolTrim);
      const perfPanOff = perfMix ? (perfMix.pans[i] ?? 0) : 0;
      const pan = Math.max(-1, Math.min(1, trk.mixer.pan + perfPanOff));
      const perfRevAdd = perfMix ? (perfMix.reverbSends[i] ?? 0) : 0;
      let revSend = Math.min(1, trk.mixer.reverbSend + perfRevAdd);
      let dlySend = trk.mixer.delaySend;

      if (activeKaoss && activeKaoss.targets.includes(i)) {
        if (activeKaoss.xDest === 'reverbSend') revSend = activeKaoss.x;
        if (activeKaoss.yDest === 'reverbSend') revSend = activeKaoss.y;
        if (activeKaoss.xDest === 'delaySend') dlySend = activeKaoss.x;
        if (activeKaoss.yDest === 'delaySend') dlySend = activeKaoss.y;
      }

      syncTrackChannelStrip(
        strip,
        trk,
        now,
        audible,
        vol,
        pan,
        revSend,
        dlySend,
        isEco
      );
    }
  }

  public async start(): Promise<void> {
    const ctx = this.ensureInitialized();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.currentGlobalStep = 0;
    this.loopCycleCount = 0;
    this.prevStepTriggeredByTrack = Array(this.numTracks).fill(false);
    this.sustainedStepsRemaining = Array(this.numTracks).fill(0);
    this.scheduledPlayheads = [];
    this.lastNotifiedGlobalStep = -1;
    this.nextStepTime = ctx.currentTime + 0.06;

    this.schedulerTick();
    this.startPlayheadLoop();

    const intervalMs = this.projectRef.ecoMode ? 35 : 20;
    this.schedulerTimer = window.setInterval(() => {
      this.schedulerTick();
    }, intervalMs);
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
          item.songCell >= 0
        ) {
          this.notifySongPlayhead(item.songCell);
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
    this.sustainedStepsRemaining = Array(this.numTracks).fill(0);
    this.voiceEngine.panic(this.audioCtx);
    this.notifyPlayhead(0, Array(this.numTracks).fill(0));
    this.notifySongPlayhead(null);
    this.notifySongPreview(null);
  }

  public onSongPlayhead(listener: (cellIndex: number | null) => void): () => void {
    this.songPlayheadListeners.add(listener);
    return () => {
      this.songPlayheadListeners.delete(listener);
    };
  }

  public onSongPreview(listener: (patternId: string | null) => void): () => void {
    this.songPreviewListeners.add(listener);
    return () => {
      this.songPreviewListeners.delete(listener);
    };
  }

  private notifySongPlayhead(cellIndex: number | null): void {
    if (this.lastNotifiedSongCell === cellIndex) return;
    this.lastNotifiedSongCell = cellIndex;
    for (const fn of this.songPlayheadListeners) fn(cellIndex);
  }

  private notifySongPreview(patternId: string | null): void {
    for (const fn of this.songPreviewListeners) fn(patternId);
  }

  public async previewPatternOnce(patternId: string): Promise<void> {
    if (this.songPreviewOnce && this.songPreviewPatternId === patternId) {
      this.stop();
      return;
    }
    this.stop();
    this.songPreviewOnce = true;
    this.songPreviewPatternId = patternId;
    this.notifySongPreview(patternId);
    await this.start();
  }

  public updateSongMatrix(cells: (string | null)[]): void {
    const prevCellIndex = this.songQueue[this.songQueueCursor]?.cellIndex;
    const queue: { cellIndex: number; patternId: string }[] = [];
    for (let i = 0; i < cells.length; i++) {
      const pid = cells[i];
      if (pid && this.projectRef.patterns[pid]) {
        queue.push({ cellIndex: i, patternId: pid });
      }
    }
    this.songQueue = queue;
    if (prevCellIndex !== undefined) {
      const preservedIdx = queue.findIndex(
        (item) => item.cellIndex === prevCellIndex
      );
      if (preservedIdx >= 0) {
        this.songQueueCursor = preservedIdx;
      } else if (this.songQueueCursor >= queue.length) {
        this.songQueueCursor = 0;
        this.songStepInCell = 0;
      }
    } else if (this.songQueueCursor >= queue.length) {
      this.songQueueCursor = 0;
      this.songStepInCell = 0;
    }
    if (this.songModeActive && queue.length === 0) {
      this.stopSongPlayback();
    }
  }

  public async startSongPlayback(cells: (string | null)[]): Promise<boolean> {
    this.updateSongMatrix(cells);
    if (this.songQueue.length === 0) return false;
    this.stop();
    this.songModeActive = true;
    this.songQueueCursor = 0;
    this.songStepInCell = 0;
    await this.start();
    return true;
  }

  public stopSongPlayback(): void {
    this.stop();
  }

  public isSongPlaybackActive(): boolean {
    return this.isPlaying && this.songModeActive;
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !this.audioCtx) return;
    const lookaheadSec = this.projectRef.ecoMode ? 0.32 : 0.20;

    // Catch-up guard if tab was backgrounded or stalled
    if (this.nextStepTime < this.audioCtx.currentTime - 0.1) {
      this.nextStepTime = this.audioCtx.currentTime + 0.02;
    }

    while (this.nextStepTime < this.audioCtx.currentTime + lookaheadSec) {
      const scheduledStepTime = this.nextStepTime;
      this.scheduleStep(this.currentGlobalStep, scheduledStepTime);
      const sixteenthDur = 60 / Math.max(40, this.projectRef.bpm) / 4;
      this.nextStepTime += sixteenthDur;

      const activePatId = this.getEffectiveMainPatternId();
      const pat = this.projectRef.patterns[activePatId];
      const maxSteps = (pat?.bars ?? 1) * 16;

      this.currentGlobalStep++;
      if (this.songModeActive && this.songQueue.length > 0) {
        this.songStepInCell++;
        if (this.songStepInCell >= maxSteps) {
          this.songStepInCell = 0;
          this.currentGlobalStep = 0;
          this.sustainedStepsRemaining.fill(0);
          this.songQueueCursor = (this.songQueueCursor + 1) % this.songQueue.length;
        }
      } else if (this.songPreviewOnce && this.currentGlobalStep >= maxSteps) {
        const stopDelayMs = Math.max(
          0,
          (this.nextStepTime - this.audioCtx.currentTime) * 1000
        );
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
      } else if (this.currentGlobalStep >= maxSteps) {
        this.currentGlobalStep = 0;
        this.loopCycleCount++;
      }

      // Commit queued per-track clip launches on quantization boundaries (e.g. start of next bar)
      const p = this.projectRef;
      const quant = p.performance.launchQuantize;
      const isBoundary =
        quant === 'immediate' ||
        quant === '1/16' ||
        (quant === '1-beat' && this.currentGlobalStep % 4 === 0) ||
        (quant === '1-bar' && this.currentGlobalStep % 16 === 0) ||
        (quant === '2-bars' && this.currentGlobalStep % 32 === 0);

      if (isBoundary && p.performance.queuedTrackPatterns.some(Boolean)) {
        const nextActive = [...p.performance.activeTrackPatterns];
        const nextQueued = [...p.performance.queuedTrackPatterns];
        let changed = false;
        for (let t = 0; t < this.numTracks; t++) {
          const q = nextQueued[t];
          if (q) {
            nextActive[t] = q;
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

  private getEffectiveMainPatternId(): string {
    if (this.songModeActive && this.songQueue.length > 0) {
      return (
        this.songQueue[this.songQueueCursor]?.patternId ??
        this.projectRef.activePatternId
      );
    }
    if (this.songPreviewOnce && this.songPreviewPatternId) {
      return this.songPreviewPatternId;
    }
    return this.projectRef.activePatternId;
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

  private buildKaossModForTrack(trackIndex: number) {
    const k = this.performanceOverridesActive
      ? this.perfKaossActive ?? this.kaossActive
      : this.kaossActive;
    if (!k || !k.targets.includes(trackIndex)) return undefined;

    const mod: NonNullable<
      Parameters<SampleVoiceEngine['triggerVoice']>[2]['kaossMod']
    > = {};
    const applyAxis = (dest: KaossAxisDest, val: number) => {
      if (dest === 'cutoff') mod.cutoffNorm = val;
      else if (dest === 'resonance') mod.resonanceNorm = val;
      else if (dest === 'sampleStart') mod.sampleStartNorm = val;
      else if (dest === 'loopLength') mod.loopLengthNorm = val;
      else if (dest === 'drive') mod.driveNorm = val;
      else if (dest === 'pitch') mod.pitchSemis = Math.round((val - 0.5) * 24);
      else if (dest === 'decay') mod.decayNorm = val;
      else if (dest === 'pan') mod.panBipolar = val * 2 - 1;
    };
    applyAxis(k.xDest, k.x);
    applyAxis(k.yDest, k.y);
    return mod;
  }

  private scheduleStep(globalStep: number, stepTime: number): void {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const p = this.projectRef;
    const sixteenthDur = 60 / Math.max(40, p.bpm) / 4;
    const swingOffset =
      globalStep % 2 === 1 ? p.swing * sixteenthDur * 0.55 : 0;

    const trackStepPositions: number[] = new Array(this.numTracks).fill(0);
    const beatRepeatActive = p.performance.activePunchInFx === 'beat-repeat';

    for (let t = 0; t < this.numTracks; t++) {
      const trk = p.tracks[t];
      const strip = this.trackChannels[t];
      if (!trk || !strip) continue;

      let patId = this.songModeActive
        ? this.getEffectiveMainPatternId()
        : p.performance.activeTrackPatterns[t] || p.activePatternId;
      if (!this.songModeActive && p.performance.crossfaderPosition > 0.01) {
        const xfPos = p.performance.crossfaderPosition;
        const xfMode = p.performance.crossfadeMode;
        if (xfMode === 'step-probability-morph') {
          patId =
            Math.random() < xfPos
              ? p.performance.deckB[t] || patId
              : p.performance.deckA[t] || patId;
        } else if (xfPos > 0.5) {
          patId = p.performance.deckB[t] || patId;
        } else {
          patId = p.performance.deckA[t] || patId;
        }
      }

      const pat = p.patterns[patId];
      const seq = pat?.tracks[t];
      if (!seq) continue;

      const patBars = Math.max(1, pat?.bars || 1);
      const trackLen =
        !seq.lengthSteps || seq.lengthSteps === 16
          ? patBars * 16
          : Math.max(1, seq.lengthSteps);
      const localStep = beatRepeatActive
        ? globalStep % (this.beatRepeatRate === '1/8' ? 2 : 1)
        : globalStep % trackLen;
      trackStepPositions[t] = localStep;

      if (this.sustainedStepsRemaining[t] > 0 && !beatRepeatActive) {
        this.sustainedStepsRemaining[t]--;
        continue;
      }

      const step: StepData | undefined = seq.steps[localStep];
      if (!step || !step.active) {
        this.prevStepTriggeredByTrack[t] = false;
        continue;
      }

      if (
        !this.evaluateCondition(step.condition, t) ||
        (step.probability < 1 && Math.random() > step.probability)
      ) {
        this.prevStepTriggeredByTrack[t] = false;
        continue;
      }

      this.prevStepTriggeredByTrack[t] = true;
      const microSec = step.microTiming * sixteenthDur;
      const triggerTime = Math.max(
        ctx.currentTime,
        stepTime + swingOffset + microSec
      );

      if (t === 0) {
        this.triggerSidechainDuck(triggerTime);
      }

      const ratchetCount = beatRepeatActive && this.beatRepeatRate === '1/32'
        ? 2
        : Math.max(1, step.ratchet || 1);
      const subStepDur = sixteenthDur / ratchetCount;
      const maxDurSteps = Math.max(
        1,
        ...step.notes.map((n) => n.durationSteps || 1)
      );
      if (maxDurSteps > 1 && ratchetCount === 1) {
        this.sustainedStepsRemaining[t] = maxDurSteps - 1;
      }

      const kaossMod = this.buildKaossModForTrack(t);

      for (let r = 0; r < ratchetCount; r++) {
        const rTime = triggerTime + r * subStepDur;
        let rScale = 1;
        if (ratchetCount > 1) {
          const prog = r / (ratchetCount - 1);
          if (step.ratchetCurve === 'fade-out') rScale = 1 - prog * 0.65;
          else if (step.ratchetCurve === 'swell') rScale = 0.35 + prog * 0.65;
          else if (step.ratchetCurve === 'bouncing-ball')
            rScale = 1 - prog * 0.45;
        }

        const strumSec = (trk.chordStrumMs || 0) / 1000;
        step.notes.forEach((noteEv, nIdx) => {
          const gateSec =
            ratchetCount > 1
              ? subStepDur * 0.85
              : Math.max(1, noteEv.durationSteps || 1) * sixteenthDur * 0.96;

          this.voiceEngine.triggerVoice(
            ctx,
            strip.inputGain,
            {
              trackIndex: t,
              midiNote: noteEv.midiNote,
              velocity: Math.max(
                0.02,
                Math.min(1, (noteEv.velocity ?? step.velocity) * rScale)
              ),
              gateDurationSec: gateSec,
              when: rTime + nIdx * strumSec,
              bpm: p.bpm,
              config: trk.sample,
              pLocks: step.pLocks,
              kaossMod,
            },
            true,
            p.ecoMode
          );
        });
      }
    }

    const activeSongCell =
      this.songModeActive && this.songQueue.length > 0
        ? this.songQueue[this.songQueueCursor]?.cellIndex ?? null
        : null;

    this.scheduledPlayheads.push({
      time: stepTime,
      globalStep,
      trackSteps: trackStepPositions,
      songCell: activeSongCell,
    });
  }

  private triggerSidechainDuck(when: number): void {
    for (let i = 1; i < this.numTracks; i++) {
      const trk = this.projectRef.tracks[i];
      const strip = this.trackChannels[i];
      if (!trk || !strip) continue;
      const sc = trk.insertFx.find((u) => u.type === 'sidechainComp' && u.enabled);
      if (!sc) continue;
      const depth = Math.max(0, Math.min(0.95, sc.params.depth ?? 0.55));
      const rel = Math.max(0.05, sc.params.release ?? 0.18);
      strip.sidechainGain.gain.cancelScheduledValues(when);
      strip.sidechainGain.gain.setValueAtTime(1, when);
      strip.sidechainGain.gain.linearRampToValueAtTime(1 - depth, when + 0.008);
      strip.sidechainGain.gain.exponentialRampToValueAtTime(1, when + 0.008 + rel);
    }
  }

  public triggerLiveNote(
    trackIndex: number,
    midiNote: number,
    velocity: number = 0.9,
    durationSec: number = 0.35,
    pLocks?: Record<string, number>
  ): void {
    const ctx = this.ensureInitialized();
    const fire = () => {
      const trk = this.projectRef.tracks[trackIndex];
      const strip = this.trackChannels[trackIndex];
      if (!trk || !strip) return;

      if (trackIndex === 0) {
        this.triggerSidechainDuck(ctx.currentTime);
      }

      this.voiceEngine.triggerVoice(
        ctx,
        strip.inputGain,
        {
          trackIndex,
          midiNote,
          velocity,
          gateDurationSec: durationSec,
          when: ctx.currentTime,
          bpm: this.projectRef.bpm,
          config: trk.sample,
          pLocks,
          kaossMod: this.buildKaossModForTrack(trackIndex),
        },
        true,
        this.projectRef.ecoMode
      );
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(fire);
    } else {
      fire();
    }
  }

  // =========================================================================
  // INTERNAL LIVE RESAMPLER (Captures Master Output -> Library / Track!)
  // =========================================================================

  public startResampling(): void {
    const ctx = this.ensureInitialized();
    if (this.isResamplingFlag || !this.masterLimiter) return;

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
    this.resamplerSilentSink = silent;
  }

  public stopResampling(): boolean {
    if (!this.isResamplingFlag || !this.audioCtx) return false;
    this.isResamplingFlag = false;

    try {
      if (this.resamplerProcessor && this.masterLimiter) {
        this.masterLimiter.disconnect(this.resamplerProcessor);
        this.resamplerProcessor.disconnect();
        this.resamplerProcessor.onaudioprocess = null;
      }
      if (this.resamplerSilentSink) {
        this.resamplerSilentSink.disconnect();
      }
    } catch {
      // Ignore disconnect errors
    }
    this.resamplerProcessor = null;
    this.resamplerSilentSink = null;

    let total = 0;
    for (const c of this.resamplerChunksL) total += c.length;
    if (total < 512) return false;

    const maxFrames = Math.min(total, this.audioCtx.sampleRate * 30);
    const rawBuf = this.audioCtx.createBuffer(2, maxFrames, this.audioCtx.sampleRate);
    const outL = rawBuf.getChannelData(0);
    const outR = rawBuf.getChannelData(1);

    let pos = 0;
    for (let i = 0; i < this.resamplerChunksL.length && pos < maxFrames; i++) {
      const len = Math.min(this.resamplerChunksL[i].length, maxFrames - pos);
      outL.set(this.resamplerChunksL[i].subarray(0, len), pos);
      outR.set(this.resamplerChunksR[i].subarray(0, len), pos);
      pos += len;
    }

    this.resamplerChunksL = [];
    this.resamplerChunksR = [];
    this.resamplerBuffer = rawBuf;
    return true;
  }

  public async getNormalizedResampledBuffer(): Promise<AudioBuffer | null> {
    if (!this.resamplerBuffer) return null;
    return normalizeAudioBufferForTablet(this.resamplerBuffer, true);
  }

  public hasResampledAudio(): boolean {
    return this.resamplerBuffer !== null;
  }

  public triggerResampledPad(): void {
    if (!this.resamplerBuffer) return;
    this.auditionBufferRegion(this.resamplerBuffer, 0);
  }

  public downloadResampledLoopWav(): void {
    if (!this.resamplerBuffer) return;
    const l = this.resamplerBuffer.getChannelData(0);
    const r =
      this.resamplerBuffer.numberOfChannels > 1
        ? this.resamplerBuffer.getChannelData(1)
        : l;
    const blob = encodeWav16BitStereo(l, r, this.resamplerBuffer.sampleRate);
    downloadAudioBlob(blob, 'sampler-resampled-loop.wav');
  }

  // =========================================================================
  // OFFLINE PATTERN & 8-STEM WAV RENDERING
  // =========================================================================

  public exportRenderedPatternWav(isolatedTrackIndex?: number): void {
    void this.renderOfflineWav(isolatedTrackIndex);
  }

  public exportAll8StemsWav(): void {
    for (let i = 0; i < this.numTracks; i++) {
      const pat = this.projectRef.patterns[this.projectRef.activePatternId];
      const hasActive = pat?.tracks[i]?.steps.some((s) => s.active);
      if (hasActive) {
        void this.renderOfflineWav(i);
      }
    }
  }

  private async renderOfflineWav(isolatedTrackIndex?: number): Promise<void> {
    const p = this.projectRef;
    const pat = p.patterns[p.activePatternId];
    if (!pat) return;

    const sixteenthDur = 60 / Math.max(40, p.bpm) / 4;
    const totalSteps = pat.bars * 16;
    const tailSec = 1.2;
    const renderDuration = totalSteps * sixteenthDur + tailSec;
    const sr = 44100;

    const offline = new OfflineAudioContext(
      2,
      Math.ceil(renderDuration * sr),
      sr
    );

    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = p.globalFx.masterCompressorThreshold;
    comp.ratio.value = p.globalFx.masterCompressorRatio;
    comp.connect(offline.destination);

    const convolver = offline.createConvolver();
    convolver.buffer = makeImpulseResponse(offline, 1.6, 2.5);
    const revRet = offline.createGain();
    revRet.gain.value = p.globalFx.reverbReturn;
    convolver.connect(revRet);
    revRet.connect(comp);

    const dly = offline.createDelay(2.0);
    dly.delayTime.value = subdivisionToDelaySeconds(p.globalFx.delayDiv, p.bpm);
    const dlyFb = offline.createGain();
    dlyFb.gain.value = Math.min(0.85, p.globalFx.delayFeedback);
    const dlyRet = offline.createGain();
    dlyRet.gain.value = p.globalFx.delayReturn;
    dly.connect(dlyFb);
    dlyFb.connect(dly);
    dly.connect(dlyRet);
    dlyRet.connect(comp);

    const strips: TrackChannelStripGraph[] = [];
    for (let t = 0; t < this.numTracks; t++) {
      const strip = createTrackChannelStrip(
        offline,
        comp,
        convolver,
        null,
        dly,
        false
      );
      const trk = p.tracks[t];
      const audible =
        isolatedTrackIndex !== undefined
          ? t === isolatedTrackIndex
          : !trk.mixer.mute;
      syncTrackChannelStrip(
        strip,
        trk,
        0,
        audible,
        trk.mixer.volume,
        trk.mixer.pan,
        trk.mixer.reverbSend,
        trk.mixer.delaySend,
        false
      );
      strips.push(strip);
    }

    for (let stepIdx = 0; stepIdx < totalSteps; stepIdx++) {
      const baseTime = stepIdx * sixteenthDur;
      const swingSec = stepIdx % 2 === 1 ? p.swing * sixteenthDur * 0.55 : 0;

      for (let t = 0; t < this.numTracks; t++) {
        if (isolatedTrackIndex !== undefined && t !== isolatedTrackIndex) {
          continue;
        }
        const trk = p.tracks[t];
        const seq = pat.tracks[t];
        if (!trk || !seq) continue;
        const st = seq.steps[stepIdx % Math.max(1, seq.lengthSteps)];
        if (!st || !st.active) continue;

        const trigTime = Math.max(
          0,
          baseTime + swingSec + st.microTiming * sixteenthDur
        );
        for (const n of st.notes) {
          this.voiceEngine.triggerVoice(
            offline,
            strips[t].inputGain,
            {
              trackIndex: t,
              midiNote: n.midiNote,
              velocity: n.velocity ?? st.velocity,
              gateDurationSec: Math.max(1, n.durationSteps) * sixteenthDur * 0.96,
              when: trigTime,
              bpm: p.bpm,
              config: trk.sample,
              pLocks: st.pLocks,
            },
            false,
            false
          );
        }
      }
    }

    const rendered = await offline.startRendering();
    const wavBlob = encodeWav16BitStereo(
      rendered.getChannelData(0),
      rendered.getChannelData(1),
      sr
    );
    const prefix =
      isolatedTrackIndex !== undefined
        ? `${p.name.toLowerCase().replace(/\s+/g, '-')}-stem-${isolatedTrackIndex + 1}-${p.tracks[isolatedTrackIndex]?.name.toLowerCase()}`
        : `${p.name.toLowerCase().replace(/\s+/g, '-')}-${p.activePatternId}`;
    downloadAudioBlob(wavBlob, `${prefix}.wav`);
  }

  public async dispose(): Promise<void> {
    this.stop();
    this.isResamplingFlag = false;
    this.voiceEngine.dispose(this.audioCtx);
    const ctx = this.audioCtx;
    const gain = this.masterGain;
    this.audioCtx = null;
    this.masterGain = null;
    this.trackChannels = [];
    await audioGuard.gracefulCloseContext(ctx, gain, 20);
  }
}
