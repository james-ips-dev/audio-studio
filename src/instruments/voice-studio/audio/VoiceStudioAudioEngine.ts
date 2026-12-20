import { audioGuard } from '../../../core/audioGuard';
import { getDefaultSongState } from '../state/factoryPresets';
import type {
  FftBandEnergy,
  SongPatch,
  SongState,
  StepNoteEvent,
  TtsVoiceName,
} from '../state/types';
import {
  applySongPatch,
  migrateToV2SongState,
} from '../state/types';
import { StepArpeggiator } from './arpeggiator';
import { VoiceStudioFxRack } from './fxRack';
import {
  GrooveboxSynthBridge,
  parseNoteToMidi,
} from './grooveboxAdapter';
import type { ActiveVoiceHandle } from './synthVoices';
import { TtsVocalEngine } from './ttsVocalEngine';

const OWNER_ID = 'voice-studio';
const LOOKAHEAD_SEC = 0.2;
const SCHEDULER_INTERVAL_MS = 20;

const MAX_CHORD_VOICES = 6;
const MAX_BASS_VOICES = 2;
const MAX_LEAD_VOICES = 4;
const MAX_DRUM_VOICES = 8;
const MAX_VOCAL_VOICES = 1; // Monophonic choke group for crisp vocal chops!

export type PlayheadListener = (
  step: number,
  bar: number,
  hasPendingPatch: boolean
) => void;

export type StateChangeListener = (
  state: SongState,
  meta?: { appliedPatchSummary?: string }
) => void;

export class VoiceStudioAudioEngine {
  private state: SongState;
  private pendingPatch: SongPatch | null = null;

  private audioCtx: AudioContext | null = null;
  private guardMasterGain: GainNode | null = null;

  // Sub-modules: Groovebox 16-Engine Bridge + Arp + FX Rack + Gemini TTS Vocals
  private synthBridge: GrooveboxSynthBridge = new GrooveboxSynthBridge();
  private arpeggiator: StepArpeggiator = new StepArpeggiator();
  private ttsVocals: TtsVocalEngine = new TtsVocalEngine();
  private fxRack: VoiceStudioFxRack | null = null;

  // Per-track mixer gains
  private chordsGain: GainNode | null = null;
  private bassGain: GainNode | null = null;
  private leadGain: GainNode | null = null;
  private drumsGain: GainNode | null = null;
  private vocalsGain: GainNode | null = null;

  // Master bus nodes
  private duckingGain: GainNode | null = null;
  private userMasterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private fftBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private smoothedEnergy: FftBandEnergy = {
    subBass: 0,
    mid: 0,
    high: 0,
    rms: 0,
    drums: 0,
    bass: 0,
    chords: 0,
    lead: 0,
    vocals: 0,
  };
  private partImpulse = {
    drums: 0,
    bass: 0,
    chords: 0,
    lead: 0,
    vocals: 0,
  };

  // Voice pools for polyphony caps & 6ms click-free voice stealing
  private chordPool: ActiveVoiceHandle[] = [];
  private bassPool: ActiveVoiceHandle[] = [];
  private leadPool: ActiveVoiceHandle[] = [];
  private drumPool: ActiveVoiceHandle[] = [];
  private vocalPool: ActiveVoiceHandle[] = [];

  // Lookahead clock state
  private schedulerTimerId: number | null = null;
  private visualTimers: Set<number> = new Set();
  private nextStepTime: number = 0;
  private currentStep: number = 0;
  private currentBar: number = 0;
  private visibleStep: number = 0;

  private playheadListeners: Set<PlayheadListener> = new Set();
  private stateListeners: Set<StateChangeListener> = new Set();

  constructor(initialState?: SongState) {
    const defaultState = getDefaultSongState();
    this.state = initialState
      ? migrateToV2SongState(initialState, defaultState)
      : defaultState;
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

  public hasAiVocalReady(phrase: string, voice: TtsVoiceName): boolean {
    return this.ttsVocals.hasAiCachedPhrase(phrase, voice);
  }

  public isVocalSynthesizing(phrase: string, voice: TtsVoiceName): boolean {
    return this.ttsVocals.isSynthesizing(phrase, voice);
  }

  public async prepareVocalPhrase(
    phrase: string,
    voice: TtsVoiceName,
    signal?: AbortSignal
  ): Promise<boolean> {
    return this.ttsVocals.synthesizePhrase(phrase, voice, signal);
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

    const now = audioCtx.currentTime;

    // Master chain: fxRack -> duckingGain -> userMasterGain -> safetyLimiter -> analyser -> guardMasterGain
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

    // Bypassable Insert & Master FX Rack
    const fxRack = new VoiceStudioFxRack(audioCtx, duckingGain);
    this.fxRack = fxRack;

    // 5 Per-track mixer gains
    this.chordsGain = audioCtx.createGain();
    this.bassGain = audioCtx.createGain();
    this.leadGain = audioCtx.createGain();
    this.drumsGain = audioCtx.createGain();
    this.vocalsGain = audioCtx.createGain();

    this.chordsGain.connect(fxRack.melodicInput);
    this.bassGain.connect(fxRack.melodicInput);
    this.leadGain.connect(fxRack.melodicInput);
    this.drumsGain.connect(fxRack.drumsInput);
    this.vocalsGain.connect(fxRack.vocalsInput);

    this.syncDspParameters(now, true);
    return audioCtx;
  }

  private syncDspParameters(targetTime: number, immediate: boolean = false): void {
    const ctx = this.audioCtx;
    if (!ctx) return;

    const { mutes, volumes } = this.state.tracks;
    const tr = this.state.transport;

    this.synthBridge.syncBpm(tr.bpm);

    this.chordsGain?.gain.setTargetAtTime(
      mutes.chords ? 0 : volumes.chords,
      targetTime,
      0.015
    );
    this.bassGain?.gain.setTargetAtTime(
      mutes.bassline ? 0 : volumes.bassline,
      targetTime,
      0.015
    );
    this.leadGain?.gain.setTargetAtTime(
      mutes.melody ? 0 : volumes.melody,
      targetTime,
      0.015
    );
    this.drumsGain?.gain.setTargetAtTime(
      mutes.drums ? 0 : volumes.drums,
      targetTime,
      0.015
    );
    this.vocalsGain?.gain.setTargetAtTime(
      mutes.vocals ? 0 : volumes.vocals,
      targetTime,
      0.015
    );
    this.userMasterGain?.gain.setTargetAtTime(tr.masterVolume, targetTime, 0.015);

    this.fxRack?.syncParameters(this.state, targetTime, immediate);
  }

  public setMicDucking(ducksAudio: boolean): void {
    if (!this.audioCtx || !this.duckingGain) return;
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
        // Browser gesture guard unlocks on interaction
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
    this.arpeggiator.reset();
    this.nextStepTime = ctx.currentTime + 0.035;

    this.fxRack?.restoreFeedback(ctx.currentTime, this.state.fx.delayMode);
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
      this.fxRack?.flushFeedback(now);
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
   * Auditions the vocal chop phrase immediately (even while transport is stopped).
   */
  public async auditionVocalChop(): Promise<void> {
    const ctx = this.ensureAudioGraph();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore
      }
    }
    if (!this.vocalsGain) return;
    const now = ctx.currentTime + 0.01;
    const voc = this.state.tracks.vocals;
    const handle = this.ttsVocals.triggerChop(
      ctx,
      this.vocalsGain,
      voc.phrase,
      voc.voice,
      'oneshot',
      voc.pitchSemis,
      0,
      1,
      now,
      1.6,
      0.92
    );
    this.registerVoiceInPool(this.vocalPool, MAX_VOCAL_VOICES, handle, now);
  }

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
        vocals: mergedPreview.tracks.vocals,
        mutes: mergedPreview.tracks.mutes,
        volumes: mergedPreview.tracks.volumes,
        engines: mergedPreview.engines,
        synthParams: mergedPreview.synthParams,
        arp: mergedPreview.arp,
        fx: mergedPreview.fx,
        soundDesign: mergedPreview.soundDesign,
        visuals: mergedPreview.visuals,
        summary: patch.summary ?? this.pendingPatch.summary,
      };
    } else {
      this.pendingPatch = patch;
    }

    this.notifyPlayheadListeners(this.visibleStep, this.currentBar);
  }

  public applyImmediatePatch(patch: SongPatch): void {
    const wasPlaying = this.state.transport.isPlaying;
    this.state = applySongPatch(this.state, patch);
    this.state.transport.isPlaying = wasPlaying;

    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.syncDspParameters(this.audioCtx.currentTime, false);
    }
    this.notifyStateListeners(patch.summary);
  }

  public replaceFullState(
    rawNextState: Partial<SongState> &
      Pick<SongState, 'transport' | 'tracks' | 'soundDesign' | 'visuals'>,
    quantizeIfPlaying: boolean = false
  ): void {
    const nextState = migrateToV2SongState(rawNextState, getDefaultSongState());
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
      vocals: nextState.tracks.vocals,
      mutes: nextState.tracks.mutes,
      volumes: nextState.tracks.volumes,
      engines: nextState.engines,
      synthParams: nextState.synthParams,
      arp: nextState.arp,
      fx: nextState.fx,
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
    if (this.nextStepTime < now - 0.35) {
      this.nextStepTime = now + 0.02;
    }

    while (this.nextStepTime < now + LOOKAHEAD_SEC) {
      if (this.currentStep === 0) {
        this.arpeggiator.reset();
      }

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

  private scheduleStepVoices(
    step: number,
    time: number,
    stepDurSec: number
  ): void {
    const ctx = this.audioCtx;
    if (
      !ctx ||
      !this.drumsGain ||
      !this.chordsGain ||
      !this.bassGain ||
      !this.leadGain ||
      !this.vocalsGain
    ) {
      return;
    }

    const { drums, chords, bassline, melody, vocals, mutes } = this.state.tracks;
    const { engines, synthParams, arp } = this.state;

    // 1. Drums (All Groovebox Drum Engines: TR-909, TR-808, LinnDrum, ProSynth)
    if (!mutes.drums) {
      const drumLanes: Array<['kick' | 'snare' | 'hihat' | 'perc', number]> = [
        ['kick', drums.kick[step] ?? 0],
        ['snare', drums.snare[step] ?? 0],
        ['hihat', drums.hihat[step] ?? 0],
        ['perc', drums.perc[step] ?? 0],
      ];
      for (const [lane, vel] of drumLanes) {
        if (vel > 0.02) {
          this.partImpulse.drums = Math.max(this.partImpulse.drums, vel);
          const h = this.synthBridge.triggerDrumHit(
            ctx,
            this.drumsGain,
            engines.drums,
            lane,
            time,
            vel,
            synthParams.drums
          );
          this.registerVoiceInPool(this.drumPool, MAX_DRUM_VOICES, h, time);
        }
      }
    }

    // 2. Chords (or Arpeggiated Chords when arp.enabled && arp.target === 'chords')
    if (!mutes.chords) {
      if (arp.enabled && arp.target === 'chords') {
        const arpTriggers = this.arpeggiator.computeTriggersForStep(
          step,
          stepDurSec,
          chords,
          arp
        );
        for (const trig of arpTriggers) {
          this.partImpulse.chords = Math.max(this.partImpulse.chords, trig.velocity);
          const t = time + trig.offsetSec;
          const h = this.synthBridge.triggerMelodicNote(
            ctx,
            this.chordsGain,
            'chords',
            engines.chords,
            trig.midiNote,
            t,
            trig.gateSec,
            trig.velocity,
            false,
            synthParams.chords
          );
          this.registerVoiceInPool(this.chordPool, MAX_CHORD_VOICES, h, t);
        }
      } else {
        const chordEvents = chords.filter((ev: StepNoteEvent) => ev.step === step);
        for (const ev of chordEvents.slice(0, 5)) {
          const midi = parseNoteToMidi(ev.note);
          if (midi !== null) {
            this.partImpulse.chords = Math.max(this.partImpulse.chords, ev.velocity);
            const durSec = Math.max(0.06, ev.lengthSteps * stepDurSec * 0.94);
            const h = this.synthBridge.triggerMelodicNote(
              ctx,
              this.chordsGain,
              'chords',
              engines.chords,
              midi,
              time,
              durSec,
              ev.velocity,
              Boolean(ev.glide),
              synthParams.chords
            );
            this.registerVoiceInPool(this.chordPool, MAX_CHORD_VOICES, h, time);
          }
        }
      }
    }

    // 3. Bassline (TB-303, SH-101, Minimoog, Bass Station II, etc.)
    if (!mutes.bassline) {
      const ev = bassline.find((b: StepNoteEvent) => b.step === step);
      if (ev) {
        const midi = parseNoteToMidi(ev.note);
        if (midi !== null) {
          this.partImpulse.bass = Math.max(this.partImpulse.bass, ev.velocity);
          const durSec = Math.max(0.05, ev.lengthSteps * stepDurSec * 0.9);
          const h = this.synthBridge.triggerMelodicNote(
            ctx,
            this.bassGain,
            'bassline',
            engines.bassline,
            midi,
            time,
            durSec,
            ev.velocity,
            Boolean(ev.glide),
            synthParams.bassline
          );
          this.registerVoiceInPool(this.bassPool, MAX_BASS_VOICES, h, time);
        }
      }
    }

    // 4. Melody / Lead (or Arpeggiated Lead when arp.enabled && arp.target === 'melody')
    if (!mutes.melody) {
      if (arp.enabled && arp.target === 'melody') {
        const arpTriggers = this.arpeggiator.computeTriggersForStep(
          step,
          stepDurSec,
          melody,
          arp
        );
        for (const trig of arpTriggers) {
          this.partImpulse.chords = Math.max(this.partImpulse.chords, trig.velocity);
          const t = time + trig.offsetSec;
          const h = this.synthBridge.triggerMelodicNote(
            ctx,
            this.leadGain,
            'melody',
            engines.melody,
            trig.midiNote,
            t,
            trig.gateSec,
            trig.velocity,
            false,
            synthParams.melody
          );
          this.registerVoiceInPool(this.leadPool, MAX_LEAD_VOICES, h, t);
        }
      } else {
        const leadEvents = melody.filter((ev: StepNoteEvent) => ev.step === step);
        for (const ev of leadEvents.slice(0, 2)) {
          const midi = parseNoteToMidi(ev.note);
          if (midi !== null) {
            this.partImpulse.lead = Math.max(this.partImpulse.lead, ev.velocity);
            const durSec = Math.max(0.05, ev.lengthSteps * stepDurSec * 0.92);
            const h = this.synthBridge.triggerMelodicNote(
              ctx,
              this.leadGain,
              'melody',
              engines.melody,
              midi,
              time,
              durSec,
              ev.velocity,
              Boolean(ev.glide),
              synthParams.melody
            );
            this.registerVoiceInPool(this.leadPool, MAX_LEAD_VOICES, h, time);
          }
        }
      }
    }

    // 5. Gemini TTS Vocal Chops & Spoken Drops (16-step trigger lane)
    if (!mutes.vocals && vocals.phrase.trim()) {
      const vocVel = vocals.steps[step] ?? 0;
      if (vocVel > 0.02) {
        this.partImpulse.vocals = Math.max(this.partImpulse.vocals, vocVel);
        let activeCount = 0;
        let sliceIdx = 0;
        for (let i = 0; i < 16; i++) {
          if ((vocals.steps[i] ?? 0) > 0.02) {
            if (i === step) sliceIdx = activeCount;
            activeCount++;
          }
        }
        const h = this.ttsVocals.triggerChop(
          ctx,
          this.vocalsGain,
          vocals.phrase,
          vocals.voice,
          vocals.chopMode,
          vocals.pitchSemis,
          sliceIdx,
          Math.max(1, activeCount),
          time,
          stepDurSec * 2,
          vocVel
        );
        this.registerVoiceInPool(this.vocalPool, MAX_VOCAL_VOICES, h, time);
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

    // Decay per-part musical impulses smoothly
    this.smoothedEnergy.drums = Math.max(this.partImpulse.drums, this.smoothedEnergy.drums * 0.84);
    this.smoothedEnergy.bass = Math.max(this.partImpulse.bass, this.smoothedEnergy.bass * 0.88);
    this.smoothedEnergy.chords = Math.max(this.partImpulse.chords, this.smoothedEnergy.chords * 0.90);
    this.smoothedEnergy.lead = Math.max(this.partImpulse.lead, this.smoothedEnergy.lead * 0.86);
    this.smoothedEnergy.vocals = Math.max(this.partImpulse.vocals, this.smoothedEnergy.vocals * 0.90);
    this.partImpulse.drums = 0;
    this.partImpulse.bass = 0;
    this.partImpulse.chords = 0;
    this.partImpulse.lead = 0;
    this.partImpulse.vocals = 0;

    out.subBass = this.smoothedEnergy.subBass;
    out.mid = this.smoothedEnergy.mid;
    out.high = this.smoothedEnergy.high;
    out.rms = this.smoothedEnergy.rms;
    out.drums = this.smoothedEnergy.drums;
    out.bass = this.smoothedEnergy.bass;
    out.chords = this.smoothedEnergy.chords;
    out.lead = this.smoothedEnergy.lead;
    out.vocals = this.smoothedEnergy.vocals;
  }

  private stealAllVoices(now: number): void {
    for (const pool of [
      this.chordPool,
      this.bassPool,
      this.leadPool,
      this.drumPool,
      this.vocalPool,
    ]) {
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

    this.fxRack?.dispose();
    this.fxRack = null;
    this.ttsVocals.clearCache();

    const ctx = this.audioCtx;
    const master = this.guardMasterGain;
    this.audioCtx = null;
    this.guardMasterGain = null;
    this.chordsGain = null;
    this.bassGain = null;
    this.leadGain = null;
    this.drumsGain = null;
    this.vocalsGain = null;
    this.duckingGain = null;
    this.userMasterGain = null;
    this.analyser = null;

    this.chordPool = [];
    this.bassPool = [];
    this.leadPool = [];
    this.drumPool = [];
    this.vocalPool = [];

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
