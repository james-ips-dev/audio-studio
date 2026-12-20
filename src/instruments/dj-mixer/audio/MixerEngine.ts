import { audioGuard } from '../../../core/audioGuard';
import {
  type CrossfaderCurve,
  type DeckId,
  type DeckState,
  type MixerPrefs,
  type MixerTelemetry,
  clamp,
  createDefaultDeckState,
  createDefaultMixerPrefs,
} from '../types';
import { DeckEngine, type DeckEventCallbacks } from './DeckEngine';

const OWNER_ID = 'dj-mixer';
const LOOP_CHECK_MS = 16;

export class MixerEngine {
  private readonly deckA: DeckEngine;
  private readonly deckB: DeckEngine;

  private audioCtx: AudioContext | null = null;
  private guardMasterGain: GainNode | null = null;

  private crossfaderSumGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterVuBuffer: Uint8Array<ArrayBuffer> | null = null;

  private cueSumGain: GainNode | null = null;
  private stereoMasterGain: GainNode | null = null;
  private stereoCueGain: GainNode | null = null;
  private masterMonoGain: GainNode | null = null;
  private cueMonoGain: GainNode | null = null;
  private splitMerger: ChannelMergerNode | null = null;
  private splitOutGain: GainNode | null = null;

  private latestDeckA: DeckState = createDefaultDeckState();
  private latestDeckB: DeckState = createDefaultDeckState();
  private latestPrefs: MixerPrefs = createDefaultMixerPrefs();

  private loopTimerId: number | null = null;
  private disposed: boolean = false;

  constructor(callbacks: DeckEventCallbacks = {}) {
    const wrappedCallbacks: DeckEventCallbacks = {
      onPlaybackChange: (deckId, isPlaying) => {
        this.updateLoopTimer();
        callbacks.onPlaybackChange?.(deckId, isPlaying);
      },
      onEnded: callbacks.onEnded,
      onLoadedMetadata: callbacks.onLoadedMetadata,
    };

    this.deckA = new DeckEngine('A', wrappedCallbacks);
    this.deckB = new DeckEngine('B', wrappedCallbacks);
  }

  public getDeck(deckId: DeckId): DeckEngine {
    return deckId === 'A' ? this.deckA : this.deckB;
  }

  public ensureContextSync(): AudioContext | null {
    if (this.disposed) return null;

    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const { audioCtx, masterGain: guardMaster } =
        audioGuard.createIsolatedAudioContext(OWNER_ID);

      this.audioCtx = audioCtx;
      this.guardMasterGain = guardMaster;

      const xfSum = audioCtx.createGain();
      const mstGain = audioCtx.createGain();
      const limiter = audioCtx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;

      const mstAnalyser = audioCtx.createAnalyser();
      mstAnalyser.fftSize = 256;
      mstAnalyser.smoothingTimeConstant = 0.45;

      const cueSum = audioCtx.createGain();

      // Stereo output branch
      const stMaster = audioCtx.createGain();
      const stCue = audioCtx.createGain();

      // Split-mono branch (L = Master, R = Cue)
      const mstMono = audioCtx.createGain();
      mstMono.channelCount = 1;
      mstMono.channelCountMode = 'explicit';
      mstMono.channelInterpretation = 'speakers';

      const cueMono = audioCtx.createGain();
      cueMono.channelCount = 1;
      cueMono.channelCountMode = 'explicit';
      cueMono.channelInterpretation = 'speakers';

      const merger = audioCtx.createChannelMerger(2);
      const splitOut = audioCtx.createGain();

      xfSum.connect(mstGain);
      mstGain.connect(limiter);
      limiter.connect(mstAnalyser);

      mstAnalyser.connect(stMaster);
      stMaster.connect(guardMaster);
      cueSum.connect(stCue);
      stCue.connect(guardMaster);

      mstAnalyser.connect(mstMono);
      mstMono.connect(merger, 0, 0);
      cueSum.connect(cueMono);
      cueMono.connect(merger, 0, 1);
      merger.connect(splitOut);
      splitOut.connect(guardMaster);

      this.crossfaderSumGain = xfSum;
      this.masterGain = mstGain;
      this.limiter = limiter;
      this.masterAnalyser = mstAnalyser;
      this.masterVuBuffer = new Uint8Array(
        new ArrayBuffer(mstAnalyser.frequencyBinCount)
      );

      this.cueSumGain = cueSum;
      this.stereoMasterGain = stMaster;
      this.stereoCueGain = stCue;
      this.masterMonoGain = mstMono;
      this.cueMonoGain = cueMono;
      this.splitMerger = merger;
      this.splitOutGain = splitOut;

      this.deckA.attachAudioContext(audioCtx, xfSum, cueSum);
      this.deckB.attachAudioContext(audioCtx, xfSum, cueSum);

      this.applyAllState();
    }

    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {
        // Ignore resume failure if blocked outside user gesture
      });
    }

    return this.audioCtx;
  }

  public async ensureContext(): Promise<AudioContext | null> {
    return this.ensureContextSync();
  }

  public syncState(deckA: DeckState, deckB: DeckState, prefs: MixerPrefs): void {
    this.latestDeckA = deckA;
    this.latestDeckB = deckB;
    this.latestPrefs = prefs;
    this.applyAllState();
  }

  private applyAllState(): void {
    this.deckA.applyDeckState(this.latestDeckA);
    this.deckB.applyDeckState(this.latestDeckB);
    this.applyCrossfader(this.latestPrefs.crossfader, this.latestPrefs.crossfaderCurve);
    this.applyMasterAndCueBus();
  }

  private applyCrossfader(position: number, curve: CrossfaderCurve): void {
    const x = (clamp(position, -1, 1) + 1) * 0.5;
    let gainA = 1;
    let gainB = 1;

    if (curve === 'smooth') {
      gainA = Math.cos(x * Math.PI * 0.5);
      gainB = Math.sin(x * Math.PI * 0.5);
    } else {
      // Sharp DJ cut curve
      gainA = x > 0.92 ? (1 - x) / 0.08 : 1;
      gainB = x < 0.08 ? x / 0.08 : 1;
    }

    this.deckA.setCrossfaderGain(gainA);
    this.deckB.setCrossfaderGain(gainB);
  }

  private applyMasterAndCueBus(): void {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.masterGain) {
      const shaped = this.latestPrefs.masterVolume * this.latestPrefs.masterVolume;
      this.masterGain.gain.setTargetAtTime(shaped, now, 0.012);
    }

    const anyCue = this.latestDeckA.cueEnabled || this.latestDeckB.cueEnabled;
    const mix = clamp(this.latestPrefs.cueMix, 0, 1);

    if (this.latestPrefs.splitMono) {
      this.stereoMasterGain?.gain.setTargetAtTime(0, now, 0.012);
      this.stereoCueGain?.gain.setTargetAtTime(0, now, 0.012);
      this.splitOutGain?.gain.setTargetAtTime(1, now, 0.012);
    } else {
      this.splitOutGain?.gain.setTargetAtTime(0, now, 0.012);
      if (anyCue) {
        const stM = Math.cos(mix * Math.PI * 0.5);
        const stC = Math.sin(mix * Math.PI * 0.5);
        this.stereoMasterGain?.gain.setTargetAtTime(stM, now, 0.012);
        this.stereoCueGain?.gain.setTargetAtTime(stC, now, 0.012);
      } else {
        this.stereoMasterGain?.gain.setTargetAtTime(1, now, 0.012);
        this.stereoCueGain?.gain.setTargetAtTime(0, now, 0.012);
      }
    }
  }

  public async playDeck(deckId: DeckId): Promise<boolean> {
    this.ensureContextSync();
    const ok = await this.getDeck(deckId).play();
    this.updateLoopTimer();
    return ok;
  }

  public pauseDeck(deckId: DeckId): void {
    this.getDeck(deckId).pause();
    this.updateLoopTimer();
  }

  public seekDeck(deckId: DeckId, timeSec: number): void {
    void this.ensureContext();
    this.getDeck(deckId).seek(timeSec);
  }

  public computeSyncTargetRate(
    targetId: DeckId,
    targetBpm: number,
    otherBpm: number,
    targetBeatOffset: number,
    otherBeatOffset: number,
    alignPhase: boolean
  ): number {
    const otherId: DeckId = targetId === 'A' ? 'B' : 'A';
    const targetDeck = this.getDeck(targetId);
    const otherDeck = this.getDeck(otherId);

    const safeTargetBpm = Math.max(40, targetBpm);
    const safeOtherBpm = Math.max(40, otherBpm);
    const otherEffectiveBpm = safeOtherBpm * otherDeck.getEffectivePlaybackRate();
    const newRate = clamp(otherEffectiveBpm / safeTargetBpm, 0.5, 1.75);

    if (alignPhase && targetDeck.isPlaying() && otherDeck.isPlaying()) {
      const otherBeatPeriod = 60 / safeOtherBpm;
      const otherPhase =
        (((otherDeck.getCurrentTime() - otherBeatOffset) % otherBeatPeriod) +
          otherBeatPeriod) %
        otherBeatPeriod;
      const otherPhaseNorm = otherPhase / otherBeatPeriod;

      const targetBeatPeriod = 60 / safeTargetBpm;
      const curTime = targetDeck.getCurrentTime();
      const targetPhase =
        (((curTime - targetBeatOffset) % targetBeatPeriod) + targetBeatPeriod) %
        targetBeatPeriod;
      const targetPhaseNorm = targetPhase / targetBeatPeriod;

      let deltaNorm = otherPhaseNorm - targetPhaseNorm;
      if (deltaNorm > 0.5) deltaNorm -= 1;
      if (deltaNorm < -0.5) deltaNorm += 1;

      if (Math.abs(deltaNorm) > 0.03) {
        targetDeck.seek(curTime + deltaNorm * targetBeatPeriod);
      }
    }

    return Number(newRate.toFixed(4));
  }

  private updateLoopTimer(): void {
    const active = this.deckA.isPlaying() || this.deckB.isPlaying();
    if (active && this.loopTimerId === null) {
      this.loopTimerId = window.setInterval(() => {
        this.deckA.checkLoopWrap();
        this.deckB.checkLoopWrap();
      }, LOOP_CHECK_MS);
    } else if (!active && this.loopTimerId !== null) {
      window.clearInterval(this.loopTimerId);
      this.loopTimerId = null;
    }
  }

  public getMasterVuLevel(): number {
    if (
      !this.masterAnalyser ||
      !this.masterVuBuffer ||
      (!this.deckA.isPlaying() && !this.deckB.isPlaying())
    ) {
      return 0;
    }
    this.masterAnalyser.getByteTimeDomainData(this.masterVuBuffer);
    let sumSq = 0;
    for (let i = 0; i < this.masterVuBuffer.length; i++) {
      const norm = (this.masterVuBuffer[i] - 128) / 128;
      sumSq += norm * norm;
    }
    return clamp(Math.sqrt(sumSq / this.masterVuBuffer.length) * 2.15, 0, 1);
  }

  public getTelemetry(): MixerTelemetry {
    return {
      A: this.deckA.getTelemetry(),
      B: this.deckB.getTelemetry(),
      masterVu: this.getMasterVuLevel(),
    };
  }

  public isAudioActive(): boolean {
    return Boolean(this.audioCtx && this.audioCtx.state === 'running');
  }

  public panic(): void {
    this.deckA.pause();
    this.deckB.pause();
    this.updateLoopTimer();
  }

  public async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;

    if (this.loopTimerId !== null) {
      window.clearInterval(this.loopTimerId);
      this.loopTimerId = null;
    }

    this.deckA.dispose();
    this.deckB.dispose();

    const ctx = this.audioCtx;
    const guardMaster = this.guardMasterGain;
    this.audioCtx = null;
    this.guardMasterGain = null;

    await audioGuard.gracefulCloseContext(ctx, guardMaster, 20);

    const nodes: (AudioNode | null)[] = [
      this.crossfaderSumGain,
      this.masterGain,
      this.limiter,
      this.masterAnalyser,
      this.cueSumGain,
      this.stereoMasterGain,
      this.stereoCueGain,
      this.masterMonoGain,
      this.cueMonoGain,
      this.splitMerger,
      this.splitOutGain,
    ];
    for (const node of nodes) {
      try {
        node?.disconnect();
      } catch {
        // Ignore
      }
    }

    this.crossfaderSumGain = null;
    this.masterGain = null;
    this.limiter = null;
    this.masterAnalyser = null;
    this.masterVuBuffer = null;
    this.cueSumGain = null;
    this.stereoMasterGain = null;
    this.stereoCueGain = null;
    this.masterMonoGain = null;
    this.cueMonoGain = null;
    this.splitMerger = null;
    this.splitOutGain = null;
  }
}
