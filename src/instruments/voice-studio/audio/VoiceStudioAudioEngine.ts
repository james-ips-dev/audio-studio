import { audioGuard } from '../../../core/audioGuard';
import { getDefaultSongState } from '../state/factoryPresets';
import type {
  FftBandEnergy,
  SongPatch,
  SongState,
  StepNoteEvent,
} from '../state/types';
import { applySongPatch, cloneSongState } from '../state/types';
import type { ActiveVoiceHandle } from './synthVoices';
import {
  getSharedReverbImpulse,
  noteToFrequency,
  triggerBassVoice,
  triggerChordVoice,
  triggerHiHat,
  triggerKick,
  triggerLeadVoice,
  triggerPerc,
  triggerSnare,
} from './synthVoices';

const OWNER_ID = 'voice-studio';
const LOOKAHEAD_SEC = 0.2;
const SCHEDULER_INTERVAL_MS = 20;

const MAX_CHORD_VOICES = 6;
const MAX_BASS_VOICES = 2;
const MAX_LEAD_VOICES = 3;
const MAX_DRUM_VOICES = 8;

export type PlayheadListener = (step: number, bar: number, hasPendingPatch: boolean) => void;
export type StateChangeListener = (
  state: SongState,
  meta?: { appliedPatchSummary?: string }
) => void;

export class VoiceStudioAudioEngine {
  private state: SongState;
  private pendingPatch: SongPatch | null = null;

  private audioCtx: AudioContext | null = null;
  private guardMasterGain: GainNode | null = null;

  // Mixing & FX nodes
  private chordsGain: GainNode | null = null;
  private bassGain: GainNode | null = null;
  private leadGain: GainNode | null = null;
  private drumsGain: GainNode | null = null;

  private melodicFilter: BiquadFilterNode | null = null;
  private drumsFilter: BiquadFilterNode | null = null;

  private delaySendGain: GainNode | null = null;
  private delayLeft: DelayNode | null = null;
  private delayRight: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;

  private reverbWetGain: GainNode | null = null;
  private duckingGain: GainNode | null = null;
  private userMasterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private fftBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private smoothedEnergy: FftBandEnergy = {
    subBass: 0,
    mid: 0,
    high: 0,
    rms: 0,
  };

  // Voice pools for polyphony caps & clean voice stealing
  private chordPool: ActiveVoiceHandle[] = [];
  private bassPool: ActiveVoiceHandle[] = [];
  private leadPool: ActiveVoiceHandle[] = [];
  private drumPool: ActiveVoiceHandle[] = [];

  // Lookahead clock state
  private schedulerTimerId: number | null = null;
  private visualTimers: Set<number> = new Set();
  private nextStepTime: number = 0;
  private currentStep: number = 0;
  private currentBar: number = 0;
  private visibleStep: number = 0;

  // Applied DSP cache to avoid redundant AudioParam scheduling
  private lastAppliedCutoff: number = -1;
  private lastAppliedRes: number = -1;
  private lastAppliedDelay: number = -1;
  private lastAppliedReverb: number = -1;
  private lastAppliedBpm: number = -1;

  private playheadListeners: Set<PlayheadListener> = new Set();
  private stateListeners: Set<StateChangeListener> = new Set();

  constructor(initialState?: SongState) {
    this.state = initialState ? cloneSongState(initialState) : getDefaultSongState();
    this.state.transport.isPlaying = false;
  }

  public getState(): SongState {
    return this.state;
  }

  public getVisibleStep(): number {
    return this.visibleStep;
  }

  public hasPendingPatch(): boolean {
    return this.pendingPatch !== null;
  }

  public isAudioActive(): boolean {
    return this.audioCtx !== null && this.audioCtx.state === 'running';
  }

  public subscribePlayhead(listener: PlayheadListener): () => void {
    this.playheadListeners.add(listener);
    return () => {
      this.playheadListeners.delete(listener);
    };
  }

  public subscribeState(listener: StateChangeListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private ensureAudioGraph(): AudioContext {
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      return this.audioCtx;
    }

    const { audioCtx, masterGain } = audioGuard.createIsolatedAudioContext(OWNER_ID);
    this.audioCtx = audioCtx;
    this.guardMasterGain = masterGain;

    // Reset diff cache for fresh graph
    this.lastAppliedCutoff = -1;
    this.lastAppliedRes = -1;
    this.lastAppliedDelay = -1;
    this.lastAppliedReverb = -1;
    this.lastAppliedBpm = -1;

    const now = audioCtx.currentTime;

    // Master chain: sum -> duckingGain -> userMasterGain -> safetyLimiter -> analyser -> guardMasterGain
    const duckingGain = audioCtx.createGain();
    duckingGain.gain.setValueAtTime(1.0, now);

    const userMasterGain = audioCtx.createGain();
    userMasterGain.gain.setValueAtTime(this.state.transport.masterVolume, now);

    const limiter = audioCtx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-4.0, now);
    limiter.knee.setValueAtTime(6.0, now);
    limiter.ratio.setValueAtTime(10.0, now);
    limiter.attack.setValueAtTime(0.003, now);
    limiter.release.setValueAtTime(0.12, now);

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.76;
    this.fftBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    duckingGain.connect(userMasterGain);
    userMasterGain.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(masterGain);

    this.duckingGain = duckingGain;
    this.userMasterGain = userMasterGain;
    this.analyser = analyser;

    // Melodic & drum filters
    const melodicFilter = audioCtx.createBiquadFilter();
    melodicFilter.type = 'lowpass';

    const drumsFilter = audioCtx.createBiquadFilter();
    drumsFilter.type = 'lowpass';
    drumsFilter.Q.setValueAtTime(0.7, now);

    melodicFilter.connect(duckingGain);
    drumsFilter.connect(duckingGain);

    this.melodicFilter = melodicFilter;
    this.drumsFilter = drumsFilter;

    // Per-track mixer gains
    this.chordsGain = audioCtx.createGain();
    this.bassGain = audioCtx.createGain();
    this.leadGain = audioCtx.createGain();
    this.drumsGain = audioCtx.createGain();

    this.chordsGain.connect(melodicFilter);
    this.bassGain.connect(melodicFilter);
    this.leadGain.connect(melodicFilter);
    this.drumsGain.connect(drumsFilter);

    // Tempo-synced dotted-8th stereo ping-pong delay
    const delaySendGain = audioCtx.createGain();
    const delayHp = audioCtx.createBiquadFilter();
    delayHp.type = 'highpass';
    delayHp.frequency.setValueAtTime(260, now);

    const delayLp = audioCtx.createBiquadFilter();
    delayLp.type = 'lowpass';
    delayLp.frequency.setValueAtTime(3900, now);

    const delayLeft = audioCtx.createDelay(2.0);
    const delayRight = audioCtx.createDelay(2.0);
    const delayFeedback = audioCtx.createGain();
    delayFeedback.gain.setValueAtTime(0.36, now);

    const merger = audioCtx.createChannelMerger(2);

    melodicFilter.connect(delaySendGain);
    delaySendGain.connect(delayHp);
    delayHp.connect(delayLp);
    delayLp.connect(delayLeft);
    delayLeft.connect(delayRight);
    delayRight.connect(delayFeedback);
    delayFeedback.connect(delayLp);

    delayLeft.connect(merger, 0, 0);
    delayRight.connect(merger, 0, 1);
    merger.connect(duckingGain);

    this.delaySendGain = delaySendGain;
    this.delayLeft = delayLeft;
    this.delayRight = delayRight;
    this.delayFeedback = delayFeedback;

    // Stereo Convolver Reverb
    const reverbConvolver = audioCtx.createConvolver();
    reverbConvolver.buffer = getSharedReverbImpulse(audioCtx);
    const reverbWetGain = audioCtx.createGain();

    melodicFilter.connect(reverbConvolver);
    drumsFilter.connect(reverbConvolver);
    reverbConvolver.connect(reverbWetGain);
    reverbWetGain.connect(duckingGain);

    this.reverbWetGain = reverbWetGain;

    this.syncDspParameters(now, true);
    return audioCtx;
  }

  private syncDspParameters(targetTime: number, immediate: boolean = false): void {
    const ctx = this.audioCtx;
    if (!ctx) return;

    const tau = immediate ? 0.005 : 0.032;
    const { mutes, volumes } = this.state.tracks;
    const sd = this.state.soundDesign;
    const tr = this.state.transport;

    const chordsTarget = mutes.chords ? 0 : volumes.chords;
    const bassTarget = mutes.bassline ? 0 : volumes.bassline;
    const leadTarget = mutes.melody ? 0 : volumes.melody;
    const drumsTarget = mutes.drums ? 0 : volumes.drums;

    this.chordsGain?.gain.setTargetAtTime(chordsTarget, targetTime, 0.015);
    this.bassGain?.gain.setTargetAtTime(bassTarget, targetTime, 0.015);
    this.leadGain?.gain.setTargetAtTime(leadTarget, targetTime, 0.015);
    this.drumsGain?.gain.setTargetAtTime(drumsTarget, targetTime, 0.015);
    this.userMasterGain?.gain.setTargetAtTime(tr.masterVolume, targetTime, 0.015);

    if (sd.filterCutoff !== this.lastAppliedCutoff) {
      this.lastAppliedCutoff = sd.filterCutoff;
      this.melodicFilter?.frequency.setTargetAtTime(sd.filterCutoff, targetTime, tau);
      // Linked drum high-end sweep so full-mix filter sweeps feel cohesive while keeping drums crisp
      const drumCutoff = Math.min(18000, Math.max(360, sd.filterCutoff * 1.85));
      this.drumsFilter?.frequency.setTargetAtTime(drumCutoff, targetTime, tau);
    }

    if (sd.filterResonance !== this.lastAppliedRes) {
      this.lastAppliedRes = sd.filterResonance;
      this.melodicFilter?.Q.setTargetAtTime(sd.filterResonance, targetTime, tau);
    }

    if (sd.delaySend !== this.lastAppliedDelay) {
      this.lastAppliedDelay = sd.delaySend;
      this.delaySendGain?.gain.setTargetAtTime(sd.delaySend, targetTime, tau);
    }

    if (sd.reverbWet !== this.lastAppliedReverb) {
      this.lastAppliedReverb = sd.reverbWet;
      this.reverbWetGain?.gain.setTargetAtTime(sd.reverbWet, targetTime, tau);
    }

    if (tr.bpm !== this.lastAppliedBpm) {
      this.lastAppliedBpm = tr.bpm;
      const dottedEighthSec = Math.min(1.5, (60 / tr.bpm) * 0.75);
      const quarterSec = Math.min(1.5, 60 / tr.bpm);
      this.delayLeft?.delayTime.setTargetAtTime(dottedEighthSec, targetTime, 0.04);
      this.delayRight?.delayTime.setTargetAtTime(quarterSec, targetTime, 0.04);
    }
  }

  public setMicDucking(ducksAudio: boolean): void {
    if (!this.audioCtx || !this.duckingGain) return;
    // -14 dB (~0.20 linear) ducking while holding mic hum capture
    const target = ducksAudio ? 0.2 : 1.0;
    this.duckingGain.gain.setTargetAtTime(target, this.audioCtx.currentTime, 0.025);
  }

  public async togglePlay(): Promise<void> {
    if (this.state.transport.isPlaying) {
      this.stop();
    } else {
      await this.start();
    }
  }

  public async start(): Promise<void> {
    const ctx = this.ensureAudioGraph();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Browser gesture guard will unlock on next click
      }
    }

    if (this.state.transport.isPlaying) return;

    this.state = {
      ...this.state,
      transport: {
        ...this.state.transport,
        isPlaying: true,
      },
    };

    this.currentStep = 0;
    this.currentBar = 0;
    this.visibleStep = 0;
    this.nextStepTime = ctx.currentTime + 0.035;

    if (this.delayFeedback) {
      this.delayFeedback.gain.setTargetAtTime(0.36, ctx.currentTime, 0.01);
    }
    this.syncDspParameters(ctx.currentTime, true);

    if (this.schedulerTimerId !== null) {
      window.clearInterval(this.schedulerTimerId);
    }
    this.schedulerTimerId = window.setInterval(() => {
      this.schedulerTick();
    }, SCHEDULER_INTERVAL_MS);

    this.notifyStateListeners();
    this.notifyPlayheadListeners(0, 0);
  }

  public stop(): void {
    if (this.schedulerTimerId !== null) {
      window.clearInterval(this.schedulerTimerId);
      this.schedulerTimerId = null;
    }
    this.clearVisualTimers();

    if (this.audioCtx && this.audioCtx.state === 'running') {
      this.stealAllVoices(this.audioCtx.currentTime);
    }

    this.state = {
      ...this.state,
      transport: {
        ...this.state.transport,
        isPlaying: false,
      },
    };
    this.visibleStep = 0;
    this.notifyStateListeners();
    this.notifyPlayheadListeners(0, this.currentBar);
  }

  public panic(): void {
    this.pendingPatch = null;
    if (this.schedulerTimerId !== null) {
      window.clearInterval(this.schedulerTimerId);
      this.schedulerTimerId = null;
    }
    this.clearVisualTimers();

    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      const now = this.audioCtx.currentTime;
      this.stealAllVoices(now);
      this.delayFeedback?.gain.cancelScheduledValues(now);
      this.delayFeedback?.gain.setValueAtTime(0, now);
    }

    this.state = {
      ...this.state,
      transport: {
        ...this.state.transport,
        isPlaying: false,
      },
    };
    this.visibleStep = 0;
    this.notifyStateListeners();
    this.notifyPlayheadListeners(0, 0);
  }

  /**
   * Queues an AI or scene patch for the exact start of the next bar (`step === 0`)
   * when playing, or applies immediately when transport is stopped.
   */
  public queueBarQuantizedPatch(patch: SongPatch): void {
    if (!this.state.transport.isPlaying || !this.audioCtx) {
      this.state = applySongPatch(this.state, {
        ...patch,
        transport: patch.transport
          ? { ...patch.transport, isPlaying: false }
          : undefined,
      });
      if (this.audioCtx) {
        this.syncDspParameters(this.audioCtx.currentTime, false);
      }
      this.pendingPatch = null;
      this.notifyStateListeners(patch.summary);
      this.notifyPlayheadListeners(this.visibleStep, this.currentBar);
      return;
    }

    // Merge with any already-queued patch waiting for the upcoming bar boundary
    if (this.pendingPatch) {
      const mergedPreview = applySongPatch(
        applySongPatch(this.state, this.pendingPatch),
        patch
      );
      this.pendingPatch = {
        transport: mergedPreview.transport,
        chords: mergedPreview.tracks.chords,
        bassline: mergedPreview.tracks.bassline,
        melody: mergedPreview.tracks.melody,
        drums: mergedPreview.tracks.drums,
        mutes: mergedPreview.tracks.mutes,
        volumes: mergedPreview.tracks.volumes,
        soundDesign: mergedPreview.soundDesign,
        visuals: mergedPreview.visuals,
        summary: patch.summary ?? this.pendingPatch.summary,
      };
    } else {
      this.pendingPatch = patch;
    }

    this.notifyPlayheadListeners(this.visibleStep, this.currentBar);
  }

  /**
   * Applies direct manual UI tweaks (knobs, mutes, BPM, visual buttons, loaded saved state)
   * immediately with smooth AudioParam ramping.
   */
  public applyImmediatePatch(patch: SongPatch): void {
    const wasPlaying = this.state.transport.isPlaying;
    this.state = applySongPatch(this.state, patch);
    this.state.transport.isPlaying = wasPlaying;

    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.syncDspParameters(this.audioCtx.currentTime, false);
    }
    this.notifyStateListeners(patch.summary);
  }

  public replaceFullState(nextState: SongState, quantizeIfPlaying: boolean = false): void {
    const asPatch: SongPatch = {
      transport: {
        bpm: nextState.transport.bpm,
        swing: nextState.transport.swing,
        rootNote: nextState.transport.rootNote,
        scale: nextState.transport.scale,
        masterVolume: nextState.transport.masterVolume,
      },
      chords: nextState.tracks.chords,
      bassline: nextState.tracks.bassline,
      melody: nextState.tracks.melody,
      drums: nextState.tracks.drums,
      mutes: nextState.tracks.mutes,
      volumes: nextState.tracks.volumes,
      soundDesign: nextState.soundDesign,
      visuals: nextState.visuals,
    };

    if (quantizeIfPlaying && this.state.transport.isPlaying) {
      this.queueBarQuantizedPatch(asPatch);
    } else {
      this.applyImmediatePatch(asPatch);
    }
  }

  private schedulerTick(): void {
    const ctx = this.audioCtx;
    if (!ctx || !this.state.transport.isPlaying) return;

    const now = ctx.currentTime;
    // Guard against long background tab suspension (> 0.6s lag) so missed steps don't fire in a burst
    if (this.nextStepTime < now - 0.35) {
      this.nextStepTime = now + 0.02;
    }

    while (this.nextStepTime < now + LOOKAHEAD_SEC) {
      // Bar boundary check: apply queued patch cleanly on step 0!
      if (this.currentStep === 0 && this.pendingPatch !== null) {
        const patchToApply: SongPatch = this.pendingPatch;
        this.pendingPatch = null;
        const keepPlaying: boolean = this.state.transport.isPlaying;
        this.state = applySongPatch(this.state, patchToApply);
        this.state.transport.isPlaying =
          patchToApply.transport?.isPlaying !== undefined
            ? patchToApply.transport.isPlaying
            : keepPlaying;

        this.syncDspParameters(this.nextStepTime, false);
        const appliedSummary = patchToApply.summary;
        const delayMs = Math.max(0, (this.nextStepTime - now) * 1000);
        const tid = window.setTimeout(() => {
          this.visualTimers.delete(tid);
          this.notifyStateListeners(appliedSummary);
        }, delayMs);
        this.visualTimers.add(tid);
      }

      const stepDur = 60 / this.state.transport.bpm / 4;
      const swingOffset =
        this.currentStep % 2 === 1
          ? this.state.transport.swing * stepDur * 0.66
          : 0;
      const triggerTime = Math.max(now + 0.002, this.nextStepTime + swingOffset);

      this.scheduleStepVoices(this.currentStep, triggerTime, stepDur);
      this.scheduleVisualPlayhead(this.currentStep, this.currentBar, triggerTime, now);

      // Advance step cursor
      this.nextStepTime += stepDur;
      this.currentStep++;
      if (this.currentStep >= 16) {
        this.currentStep = 0;
        this.currentBar++;
      }
    }
  }

  private registerVoiceInPool(
    pool: ActiveVoiceHandle[],
    maxVoices: number,
    handle: ActiveVoiceHandle,
    now: number
  ): void {
    // Prune already-finished voices
    for (let i = pool.length - 1; i >= 0; i--) {
      if (pool[i].stopAt <= now) {
        pool.splice(i, 1);
      }
    }
    while (pool.length >= maxVoices) {
      const oldest = pool.shift();
      oldest?.steal(now);
    }
    pool.push(handle);
  }

  private scheduleStepVoices(step: number, time: number, stepDurSec: number): void {
    const ctx = this.audioCtx;
    if (!ctx || !this.drumsGain || !this.chordsGain || !this.bassGain || !this.leadGain) {
      return;
    }

    const { drums, chords, bassline, melody, mutes } = this.state.tracks;
    const sd = this.state.soundDesign;

    // 1. Drums
    if (!mutes.drums) {
      const kickVel = drums.kick[step] ?? 0;
      if (kickVel > 0.02) {
        const h = triggerKick(ctx, this.drumsGain, time, kickVel);
        this.registerVoiceInPool(this.drumPool, MAX_DRUM_VOICES, h, time);
      }
      const snareVel = drums.snare[step] ?? 0;
      if (snareVel > 0.02) {
        const h = triggerSnare(ctx, this.drumsGain, time, snareVel);
        this.registerVoiceInPool(this.drumPool, MAX_DRUM_VOICES, h, time);
      }
      const hatVel = drums.hihat[step] ?? 0;
      if (hatVel > 0.02) {
        const h = triggerHiHat(ctx, this.drumsGain, time, hatVel);
        this.registerVoiceInPool(this.drumPool, MAX_DRUM_VOICES, h, time);
      }
      const percVel = drums.perc[step] ?? 0;
      if (percVel > 0.02) {
        const h = triggerPerc(ctx, this.drumsGain, time, percVel);
        this.registerVoiceInPool(this.drumPool, MAX_DRUM_VOICES, h, time);
      }
    }

    // 2. Chords (Polyphonic)
    if (!mutes.chords) {
      const chordEvents = chords.filter((ev: StepNoteEvent) => ev.step === step);
      for (const ev of chordEvents.slice(0, 5)) {
        const freq = noteToFrequency(ev.note);
        if (freq !== null) {
          const durSec = Math.max(0.06, ev.lengthSteps * stepDurSec * 0.94);
          const h = triggerChordVoice(
            ctx,
            this.chordsGain,
            sd.chordPreset,
            freq,
            time,
            durSec,
            ev.velocity
          );
          this.registerVoiceInPool(this.chordPool, MAX_CHORD_VOICES, h, time);
        }
      }
    }

    // 3. Bassline
    if (!mutes.bassline) {
      const bassEvents = bassline.filter((ev: StepNoteEvent) => ev.step === step);
      const ev = bassEvents[0];
      if (ev) {
        const freq = noteToFrequency(ev.note);
        if (freq !== null) {
          const durSec = Math.max(0.05, ev.lengthSteps * stepDurSec * 0.9);
          const h = triggerBassVoice(
            ctx,
            this.bassGain,
            sd.bassPreset,
            freq,
            time,
            durSec,
            ev.velocity
          );
          this.registerVoiceInPool(this.bassPool, MAX_BASS_VOICES, h, time);
        }
      }
    }

    // 4. Melody / Lead
    if (!mutes.melody) {
      const leadEvents = melody.filter((ev: StepNoteEvent) => ev.step === step);
      for (const ev of leadEvents.slice(0, 2)) {
        const freq = noteToFrequency(ev.note);
        if (freq !== null) {
          const durSec = Math.max(0.05, ev.lengthSteps * stepDurSec * 0.92);
          const h = triggerLeadVoice(
            ctx,
            this.leadGain,
            sd.leadPreset,
            freq,
            time,
            durSec,
            ev.velocity
          );
          this.registerVoiceInPool(this.leadPool, MAX_LEAD_VOICES, h, time);
        }
      }
    }
  }

  private scheduleVisualPlayhead(
    step: number,
    bar: number,
    triggerTime: number,
    now: number
  ): void {
    const delayMs = Math.max(0, (triggerTime - now) * 1000);
    const tid = window.setTimeout(() => {
      this.visualTimers.delete(tid);
      if (!this.state.transport.isPlaying) return;
      this.visibleStep = step;
      this.notifyPlayheadListeners(step, bar);
    }, delayMs);
    this.visualTimers.add(tid);
  }

  /**
   * Zero-allocation FFT band energy reader called imperatively inside Stage3D's rAF loop.
   */
  public readFftEnergy(out: FftBandEnergy): void {
    if (!this.analyser || !this.audioCtx || this.audioCtx.state !== 'running') {
      this.smoothedEnergy.subBass *= 0.88;
      this.smoothedEnergy.mid *= 0.88;
      this.smoothedEnergy.high *= 0.88;
      this.smoothedEnergy.rms *= 0.88;
      out.subBass = this.smoothedEnergy.subBass;
      out.mid = this.smoothedEnergy.mid;
      out.high = this.smoothedEnergy.high;
      out.rms = this.smoothedEnergy.rms;
      return;
    }

    this.analyser.getByteFrequencyData(this.fftBins);
    const binHz = this.audioCtx.sampleRate / this.analyser.fftSize;
    const len = this.fftBins.length;

    let subSum = 0;
    let subCount = 0;
    let midSum = 0;
    let midCount = 0;
    let highSum = 0;
    let highCount = 0;

    for (let i = 1; i < len; i++) {
      const hz = i * binHz;
      const norm = this.fftBins[i] / 255;
      if (hz <= 145) {
        subSum += norm;
        subCount++;
      } else if (hz <= 2200) {
        midSum += norm;
        midCount++;
      } else if (hz <= 12500) {
        highSum += norm;
        highCount++;
      }
    }

    const rawSub = subCount > 0 ? subSum / subCount : 0;
    const rawMid = midCount > 0 ? midSum / midCount : 0;
    const rawHigh = highCount > 0 ? highSum / highCount : 0;
    const rawRms = Math.min(1, rawSub * 0.48 + rawMid * 0.36 + rawHigh * 0.22);

    // Fast attack, smooth release envelope followers
    this.smoothedEnergy.subBass =
      rawSub > this.smoothedEnergy.subBass
        ? this.smoothedEnergy.subBass * 0.35 + rawSub * 0.65
        : this.smoothedEnergy.subBass * 0.88 + rawSub * 0.12;
    this.smoothedEnergy.mid =
      rawMid > this.smoothedEnergy.mid
        ? this.smoothedEnergy.mid * 0.4 + rawMid * 0.6
        : this.smoothedEnergy.mid * 0.88 + rawMid * 0.12;
    this.smoothedEnergy.high =
      rawHigh > this.smoothedEnergy.high
        ? this.smoothedEnergy.high * 0.35 + rawHigh * 0.65
        : this.smoothedEnergy.high * 0.86 + rawHigh * 0.14;
    this.smoothedEnergy.rms =
      rawRms > this.smoothedEnergy.rms
        ? this.smoothedEnergy.rms * 0.4 + rawRms * 0.6
        : this.smoothedEnergy.rms * 0.88 + rawRms * 0.12;

    out.subBass = this.smoothedEnergy.subBass;
    out.mid = this.smoothedEnergy.mid;
    out.high = this.smoothedEnergy.high;
    out.rms = this.smoothedEnergy.rms;
  }

  private stealAllVoices(now: number): void {
    for (const pool of [this.chordPool, this.bassPool, this.leadPool, this.drumPool]) {
      while (pool.length > 0) {
        pool.shift()?.steal(now);
      }
    }
  }

  private clearVisualTimers(): void {
    for (const tid of this.visualTimers) {
      window.clearTimeout(tid);
    }
    this.visualTimers.clear();
  }

  private notifyPlayheadListeners(step: number, bar: number): void {
    const pending = this.pendingPatch !== null;
    for (const listener of this.playheadListeners) {
      listener(step, bar, pending);
    }
  }

  private notifyStateListeners(appliedPatchSummary?: string): void {
    const meta = appliedPatchSummary ? { appliedPatchSummary } : undefined;
    for (const listener of this.stateListeners) {
      listener(this.state, meta);
    }
  }

  public async suspendAndCleanup(): Promise<void> {
    this.pendingPatch = null;
    if (this.schedulerTimerId !== null) {
      window.clearInterval(this.schedulerTimerId);
      this.schedulerTimerId = null;
    }
    this.clearVisualTimers();

    const ctx = this.audioCtx;
    const master = this.guardMasterGain;
    this.audioCtx = null;
    this.guardMasterGain = null;
    this.chordsGain = null;
    this.bassGain = null;
    this.leadGain = null;
    this.drumsGain = null;
    this.melodicFilter = null;
    this.drumsFilter = null;
    this.delaySendGain = null;
    this.delayLeft = null;
    this.delayRight = null;
    this.delayFeedback = null;
    this.reverbWetGain = null;
    this.duckingGain = null;
    this.userMasterGain = null;
    this.analyser = null;

    this.chordPool = [];
    this.bassPool = [];
    this.leadPool = [];
    this.drumPool = [];

    this.state = {
      ...this.state,
      transport: {
        ...this.state.transport,
        isPlaying: false,
      },
    };

    await audioGuard.gracefulCloseContext(ctx, master, 20);
  }
}
