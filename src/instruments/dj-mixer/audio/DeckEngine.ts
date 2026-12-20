import {
  type BeatLoopState,
  type DeckId,
  type DeckState,
  type DeckTelemetry,
  clamp,
  createDefaultLoopState,
  dbToLinear,
} from '../types';

interface PreservesPitchAudioElement extends HTMLAudioElement {
  webkitPreservesPitch?: boolean;
  mozPreservesPitch?: boolean;
}

const PARAM_TC = 0.015;
const EQ_KILL_DB = -48;

export interface DeckEventCallbacks {
  onPlaybackChange?: (deckId: DeckId, isPlaying: boolean) => void;
  onEnded?: (deckId: DeckId) => void;
  onLoadedMetadata?: (deckId: DeckId, durationSec: number) => void;
}

export class DeckEngine {
  public readonly id: DeckId;
  private readonly audioEl: PreservesPitchAudioElement;
  private readonly callbacks: DeckEventCallbacks;

  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private trimGain: GainNode | null = null;
  private eqLow: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqHigh: BiquadFilterNode | null = null;
  private killMuteGain: GainNode | null = null;
  private lpFilter: BiquadFilterNode | null = null;
  private hpFilter: BiquadFilterNode | null = null;
  private channelFaderGain: GainNode | null = null;
  private crossfaderGain: GainNode | null = null;
  private cueSendGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private vuBuffer: Uint8Array<ArrayBuffer> | null = null;

  private hasSource: boolean = false;
  private baseRate: number = 1;
  private nudgeFactor: number = 1;
  private keyLock: boolean = true;
  private crossfaderGainValue: number = 1;
  private cueEnabled: boolean = false;
  private loop: BeatLoopState = createDefaultLoopState();

  private readonly handlePlay: () => void;
  private readonly handlePause: () => void;
  private readonly handleEnded: () => void;
  private readonly handleLoadedMeta: () => void;

  constructor(id: DeckId, callbacks: DeckEventCallbacks = {}) {
    this.id = id;
    this.callbacks = callbacks;

    const el = document.createElement('audio') as PreservesPitchAudioElement;
    el.preload = 'auto';
    el.loop = true;
    this.audioEl = el;

    this.handlePlay = () => this.callbacks.onPlaybackChange?.(this.id, true);
    this.handlePause = () => this.callbacks.onPlaybackChange?.(this.id, false);
    this.handleEnded = () => {
      if (!this.audioEl.loop) {
        this.callbacks.onEnded?.(this.id);
      }
    };
    this.handleLoadedMeta = () => {
      if (Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0) {
        this.callbacks.onLoadedMetadata?.(this.id, this.audioEl.duration);
      }
    };

    el.addEventListener('play', this.handlePlay);
    el.addEventListener('pause', this.handlePause);
    el.addEventListener('ended', this.handleEnded);
    el.addEventListener('loadedmetadata', this.handleLoadedMeta);
  }

  public attachAudioContext(
    ctx: AudioContext,
    crossfaderTarget: AudioNode,
    cueSumTarget: AudioNode
  ): void {
    if (this.audioCtx === ctx && this.sourceNode) {
      return;
    }

    this.audioCtx = ctx;

    // createMediaElementSource may only be called once per HTMLMediaElement
    if (!this.sourceNode) {
      this.sourceNode = ctx.createMediaElementSource(this.audioEl);
    }

    const trim = ctx.createGain();
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 250;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1100;
    mid.Q.value = 0.9;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 4000;

    const killMute = ctx.createGain();

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 22000;
    lp.Q.value = 0.7;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 15;
    hp.Q.value = 0.7;

    const fader = ctx.createGain();
    const xfGain = ctx.createGain();
    const cueSend = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.45;

    // Signal graph:
    // Source -> Trim -> Low -> Mid -> High -> KillMute -> LP -> HP
    //   Branch 1 (Main): Fader -> Analyser -> CrossfaderGain -> crossfaderTarget
    //   Branch 2 (Pre-fader Cue): CueSend -> cueSumTarget
    this.sourceNode.connect(trim);
    trim.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(killMute);
    killMute.connect(lp);
    lp.connect(hp);

    hp.connect(fader);
    fader.connect(analyser);
    analyser.connect(xfGain);
    xfGain.connect(crossfaderTarget);

    hp.connect(cueSend);
    cueSend.connect(cueSumTarget);

    this.trimGain = trim;
    this.eqLow = low;
    this.eqMid = mid;
    this.eqHigh = high;
    this.killMuteGain = killMute;
    this.lpFilter = lp;
    this.hpFilter = hp;
    this.channelFaderGain = fader;
    this.crossfaderGain = xfGain;
    this.cueSendGain = cueSend;
    this.analyser = analyser;
    this.vuBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    // Apply cached crossfader & cue gains
    xfGain.gain.setValueAtTime(this.crossfaderGainValue, ctx.currentTime);
    cueSend.gain.setValueAtTime(this.cueEnabled ? 1 : 0, ctx.currentTime);
  }

  public applyDeckState(state: DeckState): void {
    this.baseRate = clamp(state.playbackRate, 0.5, 1.75);
    this.keyLock = state.keyLock;
    this.cueEnabled = state.cueEnabled;
    this.loop = state.loop;
    this.audioEl.loop = state.repeatTrack;
    this.applyPlaybackRateAndPitch();

    const ctx = this.audioCtx;
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.trimGain) {
      this.trimGain.gain.setTargetAtTime(dbToLinear(state.trimDb), now, PARAM_TC);
    }

    if (this.eqLow) {
      const targetLow = state.killLow ? EQ_KILL_DB : state.eqLowDb;
      this.eqLow.gain.setTargetAtTime(targetLow, now, PARAM_TC);
    }
    if (this.eqMid) {
      const targetMid = state.killMid ? EQ_KILL_DB : state.eqMidDb;
      this.eqMid.gain.setTargetAtTime(targetMid, now, PARAM_TC);
    }
    if (this.eqHigh) {
      const targetHigh = state.killHigh ? EQ_KILL_DB : state.eqHighDb;
      this.eqHigh.gain.setTargetAtTime(targetHigh, now, PARAM_TC);
    }

    if (this.killMuteGain) {
      const allKilled = state.killLow && state.killMid && state.killHigh;
      this.killMuteGain.gain.setTargetAtTime(allKilled ? 0 : 1, now, PARAM_TC);
    }

    this.applyBipolarFilter(state.filter, now);

    if (this.channelFaderGain) {
      // Slightly exponential feel for smooth DJ fades
      const shaped = state.volume * state.volume;
      this.channelFaderGain.gain.setTargetAtTime(shaped, now, PARAM_TC);
    }

    if (this.cueSendGain) {
      this.cueSendGain.gain.setTargetAtTime(state.cueEnabled ? 1 : 0, now, PARAM_TC);
    }
  }

  public setCrossfaderGain(gainVal: number): void {
    this.crossfaderGainValue = clamp(gainVal, 0, 1);
    if (this.audioCtx && this.crossfaderGain) {
      this.crossfaderGain.gain.setTargetAtTime(
        this.crossfaderGainValue,
        this.audioCtx.currentTime,
        0.008
      );
    }
  }

  private applyBipolarFilter(filterVal: number, now: number): void {
    if (!this.lpFilter || !this.hpFilter) return;
    const f = clamp(filterVal, -1, 1);

    if (Math.abs(f) < 0.02) {
      this.lpFilter.frequency.setTargetAtTime(22000, now, PARAM_TC);
      this.lpFilter.Q.setTargetAtTime(0.7, now, PARAM_TC);
      this.hpFilter.frequency.setTargetAtTime(15, now, PARAM_TC);
      this.hpFilter.Q.setTargetAtTime(0.7, now, PARAM_TC);
    } else if (f <= -0.02) {
      const t = (-f - 0.02) / 0.98;
      const freq = 18000 * Math.pow(80 / 18000, t);
      const q = 0.7 + t * 4.5;
      this.lpFilter.frequency.setTargetAtTime(freq, now, PARAM_TC);
      this.lpFilter.Q.setTargetAtTime(q, now, PARAM_TC);
      this.hpFilter.frequency.setTargetAtTime(15, now, PARAM_TC);
      this.hpFilter.Q.setTargetAtTime(0.7, now, PARAM_TC);
    } else {
      const t = (f - 0.02) / 0.98;
      const freq = 25 * Math.pow(10000 / 25, t);
      const q = 0.7 + t * 4.5;
      this.hpFilter.frequency.setTargetAtTime(freq, now, PARAM_TC);
      this.hpFilter.Q.setTargetAtTime(q, now, PARAM_TC);
      this.lpFilter.frequency.setTargetAtTime(22000, now, PARAM_TC);
      this.lpFilter.Q.setTargetAtTime(0.7, now, PARAM_TC);
    }
  }

  private applyPlaybackRateAndPitch(): void {
    const effective = clamp(this.baseRate * this.nudgeFactor, 0.5, 1.75);
    this.audioEl.playbackRate = effective;
    this.audioEl.preservesPitch = this.keyLock;
    this.audioEl.webkitPreservesPitch = this.keyLock;
    this.audioEl.mozPreservesPitch = this.keyLock;
  }

  public loadSource(blobUrl: string, repeatTrack: boolean): void {
    this.audioEl.pause();
    this.loop = createDefaultLoopState();
    this.nudgeFactor = 1;
    this.audioEl.loop = repeatTrack;
    this.audioEl.src = blobUrl;
    this.audioEl.load();
    try {
      this.audioEl.currentTime = 0;
    } catch {
      // ReadyState may still be 0 on first swap; browser resets to 0 on load()
    }
    this.hasSource = true;
    this.applyPlaybackRateAndPitch();
  }

  public clearSource(): void {
    this.audioEl.pause();
    this.audioEl.removeAttribute('src');
    this.audioEl.load();
    this.hasSource = false;
    this.loop = createDefaultLoopState();
  }

  public async play(): Promise<boolean> {
    if (!this.hasSource) return false;
    try {
      this.applyPlaybackRateAndPitch();
      await this.audioEl.play();
      return true;
    } catch (err) {
      console.warn(`[DJ Deck ${this.id}] play() failed:`, err);
      return false;
    }
  }

  public pause(): void {
    this.audioEl.pause();
  }

  public stop(): void {
    this.audioEl.pause();
    this.seek(0);
  }

  public seek(timeSec: number): void {
    if (!this.hasSource) return;
    const maxTime = Number.isFinite(this.audioEl.duration) && this.audioEl.duration > 0
      ? this.audioEl.duration
      : timeSec;
    const target = clamp(timeSec, 0, Math.max(0, maxTime - 0.005));
    try {
      this.audioEl.currentTime = target;
    } catch {
      // Ignore if media is not seekable yet
    }
  }

  public setTempNudge(multiplier: number): void {
    this.nudgeFactor = clamp(multiplier, 0.88, 1.12);
    this.applyPlaybackRateAndPitch();
  }

  public setLoop(loop: BeatLoopState): void {
    this.loop = loop;
  }

  public checkLoopWrap(): void {
    if (!this.loop.active || this.audioEl.paused) return;
    const { startSec, endSec } = this.loop;
    if (endSec <= startSec + 0.02) return;
    if (this.audioEl.currentTime >= endSec - 0.012) {
      this.seek(startSec);
    }
  }

  public isPlaying(): boolean {
    return !this.audioEl.paused && !this.audioEl.ended && this.hasSource;
  }

  public getCurrentTime(): number {
    return Number.isFinite(this.audioEl.currentTime) ? this.audioEl.currentTime : 0;
  }

  public getDuration(): number {
    return Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0;
  }

  public getEffectivePlaybackRate(): number {
    return clamp(this.baseRate * this.nudgeFactor, 0.5, 1.75);
  }

  public getVuLevel(): number {
    if (!this.analyser || !this.vuBuffer || !this.isPlaying()) return 0;
    this.analyser.getByteTimeDomainData(this.vuBuffer);
    let sumSq = 0;
    for (let i = 0; i < this.vuBuffer.length; i++) {
      const norm = (this.vuBuffer[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / this.vuBuffer.length);
    return clamp(rms * 2.15, 0, 1);
  }

  public getTelemetry(): DeckTelemetry {
    return {
      currentTime: this.getCurrentTime(),
      duration: this.getDuration(),
      isPlaying: this.isPlaying(),
      playbackRate: this.getEffectivePlaybackRate(),
      vuLevel: this.getVuLevel(),
    };
  }

  public dispose(): void {
    this.audioEl.pause();
    this.audioEl.removeEventListener('play', this.handlePlay);
    this.audioEl.removeEventListener('pause', this.handlePause);
    this.audioEl.removeEventListener('ended', this.handleEnded);
    this.audioEl.removeEventListener('loadedmetadata', this.handleLoadedMeta);
    this.audioEl.removeAttribute('src');
    this.audioEl.load();

    const nodes: (AudioNode | null)[] = [
      this.sourceNode,
      this.trimGain,
      this.eqLow,
      this.eqMid,
      this.eqHigh,
      this.killMuteGain,
      this.lpFilter,
      this.hpFilter,
      this.channelFaderGain,
      this.crossfaderGain,
      this.cueSendGain,
      this.analyser,
    ];
    for (const node of nodes) {
      try {
        node?.disconnect();
      } catch {
        // Ignore already disconnected
      }
    }

    this.sourceNode = null;
    this.trimGain = null;
    this.eqLow = null;
    this.eqMid = null;
    this.eqHigh = null;
    this.killMuteGain = null;
    this.lpFilter = null;
    this.hpFilter = null;
    this.channelFaderGain = null;
    this.crossfaderGain = null;
    this.cueSendGain = null;
    this.analyser = null;
    this.vuBuffer = null;
    this.audioCtx = null;
    this.hasSource = false;
  }
}
