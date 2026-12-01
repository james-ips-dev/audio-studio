/**
 * src/instruments/audio-arranger/audio/ArrangerAudioEngine.ts
 *
 * Isolated Web Audio DAW Engine for AUDIO ARRANGER (`audio-arranger`):
 * - Hardware context lifecycle strictly managed via `audioGuard` (20ms click-free teardown).
 * - Sample-accurate lookahead scheduler supporting mid-clip seek/scrub, GarageBand-style
 *   looped clip tiling, loop-region wrap-around, and live glitch-free edit resync.
 * - Per-track 6-stage Insert FX + dedicated Breakpoint Volume Automation `GainNode`
 *   (`GainNode.gain.linearRampToValueAtTime`).
 * - Faster-than-realtime `OfflineAudioContext` stereo WAV & multi-stem bounce reusing
 *   `encodeWav16BitStereo` and `downloadAudioBlob` from `src/shared-ui/WavExporter.ts`.
 */

import { audioGuard } from '../../../core/audioGuard';
import {
  downloadAudioBlob,
  encodeWav16BitStereo,
} from '../../../shared-ui/WavExporter';
import {
  evaluateAutomationAt,
  getArrangementEndSec,
  getClipSingleCycleSec,
  type ArrangerClip,
  type ArrangerMasterConfig,
  type ArrangerProject,
  type ArrangerTrack,
  type AudioExportFormat,
  type AudioExportOptions,
  type VolumeAutomationPoint,
} from '../types';
import { getReversedAudioBuffer } from './waveformPeaks';

const LOOKAHEAD_TICK_MS = 25;
const SCHEDULE_HORIZON_SEC = 0.14;

interface TrackStripNodes {
  trackId: string;
  inputGain: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  mmFilter: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  compBypassGain: GainNode;
  compWetGain: GainNode;
  driveShaper: WaveShaperNode;
  chorusDry: GainNode;
  chorusWet: GainNode;
  chorusDelay: DelayNode;
  chorusLfo: OscillatorNode;
  chorusLfoDepth: GainNode;
  delayDry: GainNode;
  delayWet: GainNode;
  delayNode: DelayNode;
  delayFeedback: GainNode;
  delayTone: BiquadFilterNode;
  automationGain: GainNode;
  faderGain: GainNode;
  panner: StereoPannerNode;
  reverbSendGain: GainNode;
  delaySendGain: GainNode;
  analyser: AnalyserNode | null;
  meterBuffer: Float32Array<ArrayBuffer>;
}

interface MasterBusNodes {
  sumInput: GainNode;
  reverbInput: GainNode;
  reverbConvolver: ConvolverNode;
  reverbReturnGain: GainNode;
  delayInput: GainNode;
  delayL: DelayNode;
  delayR: DelayNode;
  delayFeedback: GainNode;
  delayTone: BiquadFilterNode;
  delayReturnGain: GainNode;
  limiter: DynamicsCompressorNode;
  outputGain: GainNode;
  analyser: AnalyserNode | null;
}

interface ActiveScheduledVoice {
  source: AudioBufferSourceNode;
  clipGain: GainNode;
  endCtxTime: number;
}

export type AudioBlobEncoder = (
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
) => { blob: Blob; extension: string };

const EXPORT_ENCODERS: Partial<Record<AudioExportFormat, AudioBlobEncoder>> = {
  wav: (left, right, sampleRate) => ({
    blob: encodeWav16BitStereo(left, right, sampleRate),
    extension: 'wav',
  }),
};

function createSoftDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1 + Math.max(0, Math.min(1, amount)) * 14;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

function buildReverbImpulse(ctx: BaseAudioContext, decaySec: number): AudioBuffer {
  const safeDecay = Math.max(0.25, Math.min(5.0, decaySec));
  const length = Math.max(256, Math.floor(ctx.sampleRate * safeDecay));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 0x9e3779b9;
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223 + c * 97) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      const env = Math.pow(1 - i / length, 2.4);
      data[i] = white * env * 0.5;
    }
  }
  return impulse;
}

function createMasterBus(
  ctx: BaseAudioContext,
  destination: AudioNode,
  masterCfg: ArrangerMasterConfig,
  withAnalyser: boolean
): MasterBusNodes {
  const sumInput = ctx.createGain();
  const reverbInput = ctx.createGain();
  const reverbConvolver = ctx.createConvolver();
  reverbConvolver.buffer = buildReverbImpulse(ctx, masterCfg.reverbDecay);
  const reverbReturnGain = ctx.createGain();
  reverbReturnGain.gain.value = masterCfg.reverbReturn;

  const delayInput = ctx.createGain();
  const delayL = ctx.createDelay(2.0);
  const delayR = ctx.createDelay(2.0);
  delayL.delayTime.value = Math.max(0.05, Math.min(1.8, masterCfg.delayTimeSec));
  delayR.delayTime.value = Math.max(0.05, Math.min(1.9, masterCfg.delayTimeSec * 1.333));
  const delayTone = ctx.createBiquadFilter();
  delayTone.type = 'lowpass';
  delayTone.frequency.value = 4200;
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = Math.min(0.84, masterCfg.delayFeedback);
  const delayMerger = ctx.createChannelMerger(2);
  const delayReturnGain = ctx.createGain();
  delayReturnGain.gain.value = masterCfg.delayReturn;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = masterCfg.limiterEnabled ? -2.5 : 0;
  limiter.knee.value = 4;
  limiter.ratio.value = masterCfg.limiterEnabled ? 14 : 1;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;

  const outputGain = ctx.createGain();
  outputGain.gain.value = Math.pow(Math.max(0, Math.min(1, masterCfg.volume)), 1.5);

  const analyser = withAnalyser ? ctx.createAnalyser() : null;
  if (analyser) analyser.fftSize = 256;

  // Reverb return
  reverbInput.connect(reverbConvolver);
  reverbConvolver.connect(reverbReturnGain);
  reverbReturnGain.connect(sumInput);

  // Stereo Ping-Pong Delay return
  delayInput.connect(delayL);
  delayL.connect(delayR);
  delayR.connect(delayTone);
  delayTone.connect(delayFeedback);
  delayFeedback.connect(delayL);
  delayL.connect(delayMerger, 0, 0);
  delayR.connect(delayMerger, 0, 1);
  delayMerger.connect(delayReturnGain);
  delayReturnGain.connect(sumInput);

  // Master Bus out
  sumInput.connect(limiter);
  limiter.connect(outputGain);
  if (analyser) outputGain.connect(analyser);
  outputGain.connect(destination);

  return {
    sumInput,
    reverbInput,
    reverbConvolver,
    reverbReturnGain,
    delayInput,
    delayL,
    delayR,
    delayFeedback,
    delayTone,
    delayReturnGain,
    limiter,
    outputGain,
    analyser,
  };
}

function createTrackStrip(
  ctx: BaseAudioContext,
  trackId: string,
  master: MasterBusNodes,
  withAnalyser: boolean
): TrackStripNodes {
  const inputGain = ctx.createGain();

  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 140;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1100;
  eqMid.Q.value = 0.9;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 5500;

  const mmFilter = ctx.createBiquadFilter();
  mmFilter.type = 'lowpass';
  mmFilter.frequency.value = 20000;
  mmFilter.Q.value = 0.707;

  const comp = ctx.createDynamicsCompressor();
  comp.attack.value = 0.008;
  comp.release.value = 0.14;
  comp.knee.value = 6;
  const compBypassGain = ctx.createGain();
  compBypassGain.gain.value = 1;
  const compWetGain = ctx.createGain();
  compWetGain.gain.value = 0;
  const compSum = ctx.createGain();

  const driveShaper = ctx.createWaveShaper();
  driveShaper.curve = createSoftDriveCurve(0);

  const chorusDry = ctx.createGain();
  chorusDry.gain.value = 1;
  const chorusWet = ctx.createGain();
  chorusWet.gain.value = 0;
  const chorusDelay = ctx.createDelay(0.05);
  chorusDelay.delayTime.value = 0.016;
  const chorusLfo = ctx.createOscillator();
  chorusLfo.type = 'sine';
  chorusLfo.frequency.value = 0.8;
  const chorusLfoDepth = ctx.createGain();
  chorusLfoDepth.gain.value = 0;
  chorusLfo.connect(chorusLfoDepth);
  chorusLfoDepth.connect(chorusDelay.delayTime);
  chorusLfo.start(0);
  const chorusOut = ctx.createGain();

  const delayDry = ctx.createGain();
  delayDry.gain.value = 1;
  const delayWet = ctx.createGain();
  delayWet.gain.value = 0;
  const delayNode = ctx.createDelay(2.0);
  delayNode.delayTime.value = 0.375;
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = 0;
  const delayTone = ctx.createBiquadFilter();
  delayTone.type = 'lowpass';
  delayTone.frequency.value = 3800;
  const delayOut = ctx.createGain();

  const automationGain = ctx.createGain();
  automationGain.gain.value = 1.0;

  const faderGain = ctx.createGain();
  faderGain.gain.value = 0.85;

  const panner = ctx.createStereoPanner();
  panner.pan.value = 0;

  const reverbSendGain = ctx.createGain();
  reverbSendGain.gain.value = 0;
  const delaySendGain = ctx.createGain();
  delaySendGain.gain.value = 0;

  const analyser = withAnalyser ? ctx.createAnalyser() : null;
  if (analyser) analyser.fftSize = 256;

  // Signal chain wiring
  inputGain.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(mmFilter);

  mmFilter.connect(compBypassGain);
  compBypassGain.connect(compSum);
  mmFilter.connect(comp);
  comp.connect(compWetGain);
  compWetGain.connect(compSum);

  compSum.connect(driveShaper);

  driveShaper.connect(chorusDry);
  chorusDry.connect(chorusOut);
  driveShaper.connect(chorusDelay);
  chorusDelay.connect(chorusWet);
  chorusWet.connect(chorusOut);

  chorusOut.connect(delayDry);
  delayDry.connect(delayOut);
  chorusOut.connect(delayNode);
  delayNode.connect(delayTone);
  delayTone.connect(delayWet);
  delayWet.connect(delayOut);
  delayTone.connect(delayFeedback);
  delayFeedback.connect(delayNode);

  delayOut.connect(automationGain);
  automationGain.connect(faderGain);
  faderGain.connect(panner);

  panner.connect(master.sumInput);
  if (analyser) panner.connect(analyser);
  panner.connect(reverbSendGain);
  panner.connect(delaySendGain);

  reverbSendGain.connect(master.reverbInput);
  delaySendGain.connect(master.delayInput);

  return {
    trackId,
    inputGain,
    eqLow,
    eqMid,
    eqHigh,
    mmFilter,
    comp,
    compBypassGain,
    compWetGain,
    driveShaper,
    chorusDry,
    chorusWet,
    chorusDelay,
    chorusLfo,
    chorusLfoDepth,
    delayDry,
    delayWet,
    delayNode,
    delayFeedback,
    delayTone,
    automationGain,
    faderGain,
    panner,
    reverbSendGain,
    delaySendGain,
    analyser,
    meterBuffer: new Float32Array(new ArrayBuffer(256 * 4)),
  };
}

function applyTrackStripParams(
  strip: TrackStripNodes,
  track: ArrangerTrack,
  anySolo: boolean,
  ecoMode: boolean,
  now: number,
  instant: boolean
): void {
  const audible = !track.mute && (!anySolo || track.solo);
  const faderLinear = audible
    ? Math.pow(Math.max(0, Math.min(1, track.volume)), 1.6)
    : 0;
  const setParam = (param: AudioParam, val: number) => {
    if (instant) {
      param.setValueAtTime(val, now);
    } else {
      param.setTargetAtTime(val, now, 0.015);
    }
  };

  setParam(strip.faderGain.gain, faderLinear);
  setParam(strip.panner.pan, Math.max(-1, Math.min(1, track.pan)));
  setParam(strip.reverbSendGain.gain, audible && !ecoMode ? track.reverbSend : 0);
  setParam(strip.delaySendGain.gain, audible && !ecoMode ? track.delaySend : 0);

  const fx = track.fx;
  setParam(strip.eqLow.gain, fx.eqEnabled ? fx.eqLowDb : 0);
  setParam(strip.eqMid.gain, fx.eqEnabled ? fx.eqMidDb : 0);
  setParam(strip.eqHigh.gain, fx.eqEnabled ? fx.eqHighDb : 0);

  if (fx.filterEnabled) {
    strip.mmFilter.type = fx.filterType;
    setParam(strip.mmFilter.frequency, Math.max(40, Math.min(20000, fx.filterCutoff)));
    setParam(strip.mmFilter.Q, Math.max(0.4, Math.min(14, fx.filterResonance)));
  } else {
    strip.mmFilter.type = 'lowpass';
    setParam(strip.mmFilter.frequency, 20000);
    setParam(strip.mmFilter.Q, 0.707);
  }

  if (fx.compEnabled) {
    setParam(strip.comp.threshold, fx.compThresholdDb);
    setParam(strip.comp.ratio, Math.max(1, fx.compRatio));
    setParam(strip.compBypassGain.gain, 0);
    setParam(strip.compWetGain.gain, 1.15);
  } else {
    setParam(strip.compBypassGain.gain, 1);
    setParam(strip.compWetGain.gain, 0);
  }

  strip.driveShaper.curve = createSoftDriveCurve(fx.driveEnabled ? fx.driveAmount : 0);
  strip.driveShaper.oversample = fx.driveEnabled && !ecoMode ? '2x' : 'none';

  if (fx.chorusEnabled && !ecoMode) {
    setParam(strip.chorusDry.gain, 1 - fx.chorusMix * 0.35);
    setParam(strip.chorusWet.gain, fx.chorusMix);
    setParam(strip.chorusLfo.frequency, fx.chorusRate);
    setParam(strip.chorusLfoDepth.gain, 0.0042 * fx.chorusMix);
  } else {
    setParam(strip.chorusDry.gain, 1);
    setParam(strip.chorusWet.gain, 0);
    setParam(strip.chorusLfoDepth.gain, 0);
  }

  if (fx.delayEnabled && !ecoMode) {
    setParam(strip.delayDry.gain, 1);
    setParam(strip.delayWet.gain, fx.delayMix);
    setParam(strip.delayNode.delayTime, Math.max(0.05, Math.min(1.8, fx.delayTimeSec)));
    setParam(strip.delayFeedback.gain, Math.min(0.85, fx.delayFeedback));
  } else {
    setParam(strip.delayWet.gain, 0);
    setParam(strip.delayFeedback.gain, 0);
  }
}

/**
 * Schedules piecewise-linear breakpoint volume automation (`linearRampToValueAtTime`)
 * across `[fromTimelineSec, toTimelineSec]` starting at `anchorCtxTime`.
 */
function scheduleTrackAutomationRamps(
  gainParam: AudioParam,
  points: readonly VolumeAutomationPoint[],
  fromTimelineSec: number,
  toTimelineSec: number,
  anchorCtxTime: number
): void {
  gainParam.cancelScheduledValues(anchorCtxTime);
  const startVal = evaluateAutomationAt(points, fromTimelineSec);
  gainParam.setValueAtTime(startVal, anchorCtxTime);

  if (!points || points.length === 0 || toTimelineSec <= fromTimelineSec) {
    return;
  }

  for (const pt of points) {
    if (pt.timeSec > fromTimelineSec + 1e-4 && pt.timeSec < toTimelineSec - 1e-4) {
      const ctxTime = anchorCtxTime + (pt.timeSec - fromTimelineSec);
      gainParam.linearRampToValueAtTime(
        Math.max(0, Math.min(1.25, pt.value)),
        ctxTime
      );
    }
  }

  const endVal = evaluateAutomationAt(points, toTimelineSec);
  gainParam.linearRampToValueAtTime(
    endVal,
    anchorCtxTime + (toTimelineSec - fromTimelineSec)
  );
}

/**
 * Evaluates a clip's non-destructive fade-in/fade-out multiplier (`0..1`) at `timelineSec`.
 */
function evalClipFadeMultiplier(clip: ArrangerClip, timelineSec: number): number {
  const clipStart = clip.startTimeSec;
  const clipEnd = clip.startTimeSec + clip.durationSec;
  const fadeIn = Math.max(0, Math.min(clip.durationSec, clip.fadeInSec));
  const fadeOut = Math.max(0, Math.min(clip.durationSec - fadeIn, clip.fadeOutSec));

  let mult = 1;
  if (fadeIn > 0.001 && timelineSec < clipStart + fadeIn) {
    mult *= Math.max(0, Math.min(1, (timelineSec - clipStart) / fadeIn));
  }
  if (fadeOut > 0.001 && timelineSec > clipEnd - fadeOut) {
    mult *= Math.max(0, Math.min(1, (clipEnd - timelineSec) / fadeOut));
  }
  return mult;
}

function scheduleClipGainEnvelope(
  gainParam: AudioParam,
  clip: ArrangerClip,
  playTlStart: number,
  playTlEnd: number,
  ctxStart: number,
  microFadeStart: boolean,
  microFadeEnd: boolean
): void {
  const baseGain = Math.max(0, Math.min(2, clip.gain));
  const dur = Math.max(0.004, playTlEnd - playTlStart);
  const ctxEnd = ctxStart + dur;

  const clipStart = clip.startTimeSec;
  const clipEnd = clip.startTimeSec + clip.durationSec;
  const fadeInEndTl = clipStart + Math.max(0, Math.min(clip.durationSec, clip.fadeInSec));
  const fadeOutStartTl =
    clipEnd -
    Math.max(
      0,
      Math.min(clip.durationSec - (fadeInEndTl - clipStart), clip.fadeOutSec)
    );

  const initialTarget = baseGain * evalClipFadeMultiplier(clip, playTlStart);
  if (microFadeStart && dur > 0.01) {
    gainParam.setValueAtTime(0.0001, ctxStart);
    gainParam.linearRampToValueAtTime(initialTarget, ctxStart + 0.004);
  } else {
    gainParam.setValueAtTime(initialTarget, ctxStart);
  }

  if (fadeInEndTl > playTlStart + 0.005 && fadeInEndTl < playTlEnd - 0.004) {
    gainParam.linearRampToValueAtTime(
      baseGain * evalClipFadeMultiplier(clip, fadeInEndTl),
      ctxStart + (fadeInEndTl - playTlStart)
    );
  }

  if (fadeOutStartTl > playTlStart + 0.005 && fadeOutStartTl < playTlEnd - 0.004) {
    gainParam.setValueAtTime(
      baseGain * evalClipFadeMultiplier(clip, fadeOutStartTl),
      ctxStart + (fadeOutStartTl - playTlStart)
    );
  }

  const endTarget = baseGain * evalClipFadeMultiplier(clip, playTlEnd);
  if (microFadeEnd && dur > 0.012) {
    gainParam.linearRampToValueAtTime(
      baseGain * evalClipFadeMultiplier(clip, Math.max(playTlStart, playTlEnd - 0.004)),
      ctxEnd - 0.004
    );
    gainParam.linearRampToValueAtTime(0.0001, ctxEnd);
  } else {
    gainParam.linearRampToValueAtTime(endTarget, ctxEnd);
  }
}

function buildClipsSignature(project: ArrangerProject): string {
  const loopSig = `${project.loopEnabled ? 1 : 0}:${project.loopStartSec.toFixed(3)}:${project.loopEndSec.toFixed(3)}`;
  const clipSigs = project.clips
    .map(
      (c) =>
        `${c.id}:${c.trackId}:${c.sampleId}:${c.startTimeSec.toFixed(4)}:${c.durationSec.toFixed(4)}:${c.trimStartSec.toFixed(4)}:${c.trimEndSec.toFixed(4)}:${c.playbackRate.toFixed(4)}:${c.gain.toFixed(3)}:${c.fadeInSec.toFixed(3)}:${c.fadeOutSec.toFixed(3)}:${c.loopEnabled ? 1 : 0}:${c.reversed ? 1 : 0}:${c.muted ? 1 : 0}`
    )
    .join('|');
  return `${loopSig}#${clipSigs}`;
}

function buildAutomationSignature(project: ArrangerProject): string {
  return project.tracks
    .map(
      (t) =>
        `${t.id}:` +
        t.automationPoints
          .map((p) => `${p.timeSec.toFixed(3)}=${p.value.toFixed(3)}`)
          .join(',')
    )
    .join('|');
}

export class ArrangerAudioEngine {
  private project: ArrangerProject;
  private audioCtx: AudioContext | null = null;
  private guardMasterGain: GainNode | null = null;
  private masterBus: MasterBusNodes | null = null;
  private trackStrips: Map<string, TrackStripNodes> = new Map();
  private sampleBuffers: Map<string, AudioBuffer> = new Map();

  private isPlaying: boolean = false;
  private pausedPlayheadSec: number = 0;
  private anchorCtxTime: number = 0;
  private anchorTimelineSec: number = 0;
  private scheduledUpToTimelineSec: number = 0;
  private scheduleEpoch: number = 0;
  private scheduledIterKeys: Set<string> = new Set();
  private activeVoices: Set<ActiveScheduledVoice> = new Set();
  private activeAuditionSource: AudioBufferSourceNode | null = null;
  private schedulerIntervalId: number | null = null;

  private lastClipsSig: string;
  private lastAutoSig: string;
  private lastReverbDecay: number;

  constructor(initialProject: ArrangerProject) {
    this.project = initialProject;
    this.lastClipsSig = buildClipsSignature(initialProject);
    this.lastAutoSig = buildAutomationSignature(initialProject);
    this.lastReverbDecay = initialProject.master.reverbDecay;
  }

  public getAudioContext(): AudioContext | null {
    return this.audioCtx;
  }

  public getMasterOutputNode(): AudioNode | null {
    return this.masterBus?.outputGain ?? null;
  }

  public getMasterAnalyser(): AnalyserNode | null {
    return this.masterBus?.analyser ?? null;
  }

  public isEnginePlaying(): boolean {
    return this.isPlaying;
  }

  public registerSampleBuffer(sampleId: string, buffer: AudioBuffer): void {
    this.sampleBuffers.set(sampleId, buffer);
  }

  public getSampleBuffer(sampleId: string): AudioBuffer | undefined {
    return this.sampleBuffers.get(sampleId);
  }

  public ensureContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const { audioCtx, masterGain } =
        audioGuard.createIsolatedAudioContext('audio-arranger');
      this.audioCtx = audioCtx;
      this.guardMasterGain = masterGain;
      this.masterBus = createMasterBus(
        audioCtx,
        masterGain,
        this.project.master,
        true
      );
      this.trackStrips.clear();
      this.syncGraphWithProject(true);
    }
    return this.audioCtx;
  }

  private syncGraphWithProject(instant: boolean = false): void {
    const ctx = this.audioCtx;
    const master = this.masterBus;
    if (!ctx || !master || ctx.state === 'closed') return;

    const now = ctx.currentTime;
    const mCfg = this.project.master;

    if (Math.abs(mCfg.reverbDecay - this.lastReverbDecay) > 0.08) {
      this.lastReverbDecay = mCfg.reverbDecay;
      master.reverbConvolver.buffer = buildReverbImpulse(ctx, mCfg.reverbDecay);
    }

    const masterLinear = Math.pow(Math.max(0, Math.min(1, mCfg.volume)), 1.5);
    if (instant) {
      master.outputGain.gain.setValueAtTime(masterLinear, now);
    } else {
      master.outputGain.gain.setTargetAtTime(masterLinear, now, 0.015);
    }
    master.reverbReturnGain.gain.setTargetAtTime(
      this.project.ecoMode ? 0 : mCfg.reverbReturn,
      now,
      0.02
    );
    master.delayReturnGain.gain.setTargetAtTime(
      this.project.ecoMode ? 0 : mCfg.delayReturn,
      now,
      0.02
    );
    master.delayL.delayTime.setTargetAtTime(
      Math.max(0.05, Math.min(1.8, mCfg.delayTimeSec)),
      now,
      0.02
    );
    master.delayR.delayTime.setTargetAtTime(
      Math.max(0.05, Math.min(1.9, mCfg.delayTimeSec * 1.333)),
      now,
      0.02
    );
    master.delayFeedback.gain.setTargetAtTime(
      Math.min(0.84, mCfg.delayFeedback),
      now,
      0.02
    );
    master.limiter.threshold.setTargetAtTime(
      mCfg.limiterEnabled ? -2.5 : 0,
      now,
      0.02
    );
    master.limiter.ratio.setTargetAtTime(
      mCfg.limiterEnabled ? 14 : 1,
      now,
      0.02
    );

    const activeIds = new Set(this.project.tracks.map((t) => t.id));
    for (const [tid, strip] of this.trackStrips.entries()) {
      if (!activeIds.has(tid)) {
        try {
          strip.chorusLfo.stop();
          strip.panner.disconnect();
          strip.reverbSendGain.disconnect();
          strip.delaySendGain.disconnect();
        } catch {
          // Ignore
        }
        this.trackStrips.delete(tid);
      }
    }

    const anySolo = this.project.tracks.some((t) => t.solo);
    for (const trk of this.project.tracks) {
      let strip = this.trackStrips.get(trk.id);
      if (!strip) {
        strip = createTrackStrip(ctx, trk.id, master, true);
        this.trackStrips.set(trk.id, strip);
        applyTrackStripParams(strip, trk, anySolo, this.project.ecoMode, now, true);
      } else {
        applyTrackStripParams(strip, trk, anySolo, this.project.ecoMode, now, instant);
      }

      if (!this.isPlaying) {
        const autoVal = evaluateAutomationAt(
          trk.automationPoints,
          this.pausedPlayheadSec
        );
        strip.automationGain.gain.cancelScheduledValues(now);
        strip.automationGain.gain.setTargetAtTime(autoVal, now, 0.015);
      }
    }
  }

  public updateProject(nextProject: ArrangerProject): void {
    this.project = nextProject;
    this.syncGraphWithProject(false);

    const nextClipsSig = buildClipsSignature(nextProject);
    const nextAutoSig = buildAutomationSignature(nextProject);

    if (this.isPlaying && this.audioCtx && this.audioCtx.state === 'running') {
      if (nextClipsSig !== this.lastClipsSig) {
        this.lastClipsSig = nextClipsSig;
        this.lastAutoSig = nextAutoSig;
        this.resyncAtTimelinePosition(this.getPlayheadSec());
        return;
      }
      if (nextAutoSig !== this.lastAutoSig) {
        this.lastAutoSig = nextAutoSig;
        const curTl = this.getPlayheadSec();
        const now = this.audioCtx.currentTime;
        const endBound = this.getEffectiveStopOrLoopEnd(curTl);
        for (const trk of this.project.tracks) {
          const strip = this.trackStrips.get(trk.id);
          if (strip) {
            scheduleTrackAutomationRamps(
              strip.automationGain.gain,
              trk.automationPoints,
              curTl,
              Math.max(curTl + 0.5, endBound),
              now
            );
          }
        }
      }
    } else {
      this.lastClipsSig = nextClipsSig;
      this.lastAutoSig = nextAutoSig;
    }
  }

  public getPlayheadSec(): number {
    if (!this.isPlaying || !this.audioCtx) {
      return this.pausedPlayheadSec;
    }
    const elapsed = Math.max(0, this.audioCtx.currentTime - this.anchorCtxTime);
    return Math.max(0, this.anchorTimelineSec + elapsed);
  }

  public seek(timelineSec: number): void {
    const target = Math.max(0, timelineSec);
    this.pausedPlayheadSec = target;
    if (this.isPlaying && this.audioCtx) {
      this.resyncAtTimelinePosition(target);
    } else if (this.audioCtx) {
      const now = this.audioCtx.currentTime;
      for (const trk of this.project.tracks) {
        const strip = this.trackStrips.get(trk.id);
        if (strip) {
          strip.automationGain.gain.cancelScheduledValues(now);
          strip.automationGain.gain.setTargetAtTime(
            evaluateAutomationAt(trk.automationPoints, target),
            now,
            0.01
          );
        }
      }
    }
  }

  public async start(fromSec?: number): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    let startTl = fromSec !== undefined ? Math.max(0, fromSec) : this.pausedPlayheadSec;
    const endSec = getArrangementEndSec(this.project);
    if (!this.project.loopEnabled && startTl >= endSec - 0.02) {
      startTl = 0;
    } else if (
      this.project.loopEnabled &&
      this.project.loopEndSec > this.project.loopStartSec + 0.05 &&
      startTl >= this.project.loopEndSec
    ) {
      startTl = this.project.loopStartSec;
    }

    this.isPlaying = true;
    this.resyncAtTimelinePosition(startTl);

    if (this.schedulerIntervalId !== null) {
      window.clearInterval(this.schedulerIntervalId);
    }
    this.schedulerIntervalId = window.setInterval(
      () => this.schedulerTick(),
      LOOKAHEAD_TICK_MS
    );
  }

  public stop(resetToZero: boolean = false): void {
    const currentPos = this.getPlayheadSec();
    this.isPlaying = false;
    this.pausedPlayheadSec = resetToZero ? 0 : currentPos;

    if (this.schedulerIntervalId !== null) {
      window.clearInterval(this.schedulerIntervalId);
      this.schedulerIntervalId = null;
    }
    this.fadeOutAndClearActiveVoices(0.008);
  }

  public panic(): void {
    this.stop(false);
    if (this.activeAuditionSource) {
      try {
        this.activeAuditionSource.stop();
      } catch {
        // Ignore
      }
      this.activeAuditionSource = null;
    }
    if (this.audioCtx && this.masterBus) {
      const now = this.audioCtx.currentTime;
      this.masterBus.delayFeedback.gain.setValueAtTime(0, now);
      this.masterBus.delayFeedback.gain.setTargetAtTime(
        this.project.master.delayFeedback,
        now + 0.06,
        0.04
      );
    }
  }

  public async dispose(): Promise<void> {
    this.isPlaying = false;
    if (this.schedulerIntervalId !== null) {
      window.clearInterval(this.schedulerIntervalId);
      this.schedulerIntervalId = null;
    }
    this.fadeOutAndClearActiveVoices(0.005);
    if (this.activeAuditionSource) {
      try {
        this.activeAuditionSource.stop();
      } catch {
        // Ignore
      }
      this.activeAuditionSource = null;
    }
    const ctx = this.audioCtx;
    const guardGain = this.guardMasterGain;
    this.audioCtx = null;
    this.guardMasterGain = null;
    this.masterBus = null;
    this.trackStrips.clear();
    if (ctx) {
      await audioGuard.gracefulCloseContext(ctx, guardGain, 20);
    }
  }

  public getTrackPeakLevel(trackId: string): number {
    if (!this.isPlaying) return 0;
    const strip = this.trackStrips.get(trackId);
    if (!strip || !strip.analyser) return 0;
    strip.analyser.getFloatTimeDomainData(strip.meterBuffer);
    let pk = 0;
    for (let i = 0; i < strip.meterBuffer.length; i += 4) {
      const a = Math.abs(strip.meterBuffer[i]);
      if (a > pk) pk = a;
    }
    return Math.min(1, pk);
  }

  public async auditionSample(sampleId: string, maxSec: number = 6): Promise<void> {
    const buf = this.sampleBuffers.get(sampleId);
    if (!buf) return;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (this.activeAuditionSource) {
      try {
        this.activeAuditionSource.stop();
      } catch {
        // Ignore
      }
      this.activeAuditionSource = null;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    const dur = Math.min(maxSec, buf.duration);
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.85, now);
    if (dur > 0.1) {
      g.gain.setValueAtTime(0.85, now + dur - 0.04);
      g.gain.linearRampToValueAtTime(0.0001, now + dur);
    }
    src.connect(g);
    g.connect(this.masterBus ? this.masterBus.sumInput : ctx.destination);
    src.start(now, 0, dur);
    this.activeAuditionSource = src;
  }

  private getEffectiveStopOrLoopEnd(currentTl: number): number {
    if (
      this.project.loopEnabled &&
      this.project.loopEndSec > this.project.loopStartSec + 0.05 &&
      currentTl < this.project.loopEndSec + 0.05
    ) {
      return this.project.loopEndSec;
    }
    return Math.max(currentTl + 2, getArrangementEndSec(this.project) + 0.5);
  }

  private fadeOutAndClearActiveVoices(rampSec: number): void {
    const ctx = this.audioCtx;
    const now = ctx ? ctx.currentTime : 0;
    for (const v of this.activeVoices) {
      try {
        if (ctx && ctx.state === 'running') {
          const cur = Math.max(0.0001, v.clipGain.gain.value);
          v.clipGain.gain.cancelScheduledValues(now);
          v.clipGain.gain.setValueAtTime(cur, now);
          v.clipGain.gain.linearRampToValueAtTime(0.0001, now + rampSec);
          v.source.stop(now + rampSec + 0.005);
        } else {
          v.source.stop();
        }
      } catch {
        // Already stopped
      }
    }
    this.activeVoices.clear();
    this.scheduledIterKeys.clear();
  }

  private resyncAtTimelinePosition(targetTlSec: number): void {
    const ctx = this.audioCtx;
    if (!ctx) return;

    this.fadeOutAndClearActiveVoices(0.008);
    this.scheduleEpoch++;

    const now = ctx.currentTime + 0.005;
    this.anchorCtxTime = now;
    this.anchorTimelineSec = targetTlSec;

    const boundEnd = this.getEffectiveStopOrLoopEnd(targetTlSec);
    const horizonSec = this.project.ecoMode ? 0.28 : SCHEDULE_HORIZON_SEC;
    const firstWindowEnd = Math.min(boundEnd, targetTlSec + horizonSec);

    for (const trk of this.project.tracks) {
      const strip = this.trackStrips.get(trk.id);
      if (strip) {
        scheduleTrackAutomationRamps(
          strip.automationGain.gain,
          trk.automationPoints,
          targetTlSec,
          boundEnd,
          now
        );
      }
    }

    this.scheduleClipsForWindow(
      ctx,
      this.trackStrips,
      targetTlSec,
      firstWindowEnd,
      now,
      boundEnd,
      true
    );
    this.scheduledUpToTimelineSec = firstWindowEnd;
  }

  private schedulerTick(): void {
    const ctx = this.audioCtx;
    if (!this.isPlaying || !ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    for (const v of this.activeVoices) {
      if (now > v.endCtxTime + 0.05) {
        this.activeVoices.delete(v);
      }
    }

    const curTl = this.getPlayheadSec();
    const loopActive =
      this.project.loopEnabled &&
      this.project.loopEndSec > this.project.loopStartSec + 0.05;

    // Non-loop auto-stop at end of arrangement
    if (!loopActive) {
      const endSec = getArrangementEndSec(this.project);
      if (curTl >= endSec + 0.15 && this.project.clips.length > 0) {
        this.stop(false);
        this.pausedPlayheadSec = 0;
        return;
      }
    }

    const horizonSec = this.project.ecoMode ? 0.28 : SCHEDULE_HORIZON_SEC;
    const horizonTl = curTl + horizonSec;

    // Loop Region Wrap-Around
    if (loopActive && curTl <= this.project.loopEndSec + 0.05) {
      if (this.scheduledUpToTimelineSec < this.project.loopEndSec) {
        const preWrapEnd = Math.min(this.project.loopEndSec, horizonTl);
        if (preWrapEnd > this.scheduledUpToTimelineSec + 0.001) {
          const winCtxStart =
            this.anchorCtxTime +
            (this.scheduledUpToTimelineSec - this.anchorTimelineSec);
          this.scheduleClipsForWindow(
            ctx,
            this.trackStrips,
            this.scheduledUpToTimelineSec,
            preWrapEnd,
            winCtxStart,
            this.project.loopEndSec,
            false
          );
          this.scheduledUpToTimelineSec = preWrapEnd;
        }
      }

      // If the lookahead horizon crosses loopEndSec, schedule the wrap to loopStartSec!
      if (horizonTl >= this.project.loopEndSec - 0.005) {
        const wrapCtxTime =
          this.anchorCtxTime +
          (this.project.loopEndSec - this.anchorTimelineSec);
        const overshoot = Math.max(0.02, horizonTl - this.project.loopEndSec);
        const nextLoopStart = this.project.loopStartSec;
        const nextWindowEnd = Math.min(
          this.project.loopEndSec,
          nextLoopStart + overshoot
        );

        this.scheduleEpoch++;
        this.scheduledIterKeys.clear();
        this.anchorCtxTime = wrapCtxTime;
        this.anchorTimelineSec = nextLoopStart;
        this.scheduledUpToTimelineSec = nextWindowEnd;

        for (const trk of this.project.tracks) {
          const strip = this.trackStrips.get(trk.id);
          if (strip) {
            scheduleTrackAutomationRamps(
              strip.automationGain.gain,
              trk.automationPoints,
              nextLoopStart,
              this.project.loopEndSec,
              wrapCtxTime
            );
          }
        }

        this.scheduleClipsForWindow(
          ctx,
          this.trackStrips,
          nextLoopStart,
          nextWindowEnd,
          wrapCtxTime,
          this.project.loopEndSec,
          true
        );
      }
      return;
    }

    // Standard linear lookahead
    if (horizonTl > this.scheduledUpToTimelineSec + 0.002) {
      const winCtxStart =
        this.anchorCtxTime +
        (this.scheduledUpToTimelineSec - this.anchorTimelineSec);
      const hardStop = getArrangementEndSec(this.project) + 2;
      this.scheduleClipsForWindow(
        ctx,
        this.trackStrips,
        this.scheduledUpToTimelineSec,
        horizonTl,
        winCtxStart,
        hardStop,
        false
      );
      this.scheduledUpToTimelineSec = horizonTl;
    }
  }

  private scheduleClipsForWindow(
    ctx: BaseAudioContext,
    strips: Map<string, TrackStripNodes>,
    winStartTl: number,
    winEndTl: number,
    winStartCtxTime: number,
    hardCutTl: number,
    includeAlreadyStarted: boolean
  ): void {
    const isLive = ctx === this.audioCtx;

    for (const clip of this.project.clips) {
      if (clip.muted || clip.durationSec <= 0.005) continue;
      const strip = strips.get(clip.trackId);
      if (!strip) continue;

      const rawBuf = this.sampleBuffers.get(clip.sampleId);
      if (!rawBuf) continue;
      const playBuf = clip.reversed ? getReversedAudioBuffer(rawBuf) : rawBuf;

      const clipStartTl = clip.startTimeSec;
      const clipEndTl = Math.min(hardCutTl, clip.startTimeSec + clip.durationSec);
      if (clipEndTl <= winStartTl || clipStartTl >= winEndTl) continue;

      const rate = Math.max(0.25, Math.min(4.0, clip.playbackRate || 1));
      const singleCycleTl = getClipSingleCycleSec(clip);
      const maxCycles = clip.loopEnabled
        ? Math.max(1, Math.ceil(clip.durationSec / singleCycleTl) + 1)
        : 1;

      const firstCycleIdx = clip.loopEnabled
        ? Math.max(0, Math.floor((winStartTl - clipStartTl) / singleCycleTl))
        : 0;

      for (let k = firstCycleIdx; k < maxCycles; k++) {
        const iterStartTl = clipStartTl + k * singleCycleTl;
        if (iterStartTl >= clipEndTl - 0.002 || iterStartTl >= winEndTl) break;

        const iterEndTl = Math.min(clipEndTl, iterStartTl + singleCycleTl);
        if (iterEndTl <= winStartTl + 0.002) continue;

        if (!includeAlreadyStarted && iterStartTl < winStartTl - 0.0005) {
          continue;
        }

        const iterKey = `${this.scheduleEpoch}:${clip.id}:${k}`;
        if (isLive && this.scheduledIterKeys.has(iterKey)) {
          continue;
        }
        if (isLive) {
          this.scheduledIterKeys.add(iterKey);
        }

        const effectiveStartTl = Math.max(winStartTl, iterStartTl);
        const effectiveEndTl = iterEndTl;
        const playDurTl = effectiveEndTl - effectiveStartTl;
        if (playDurTl <= 0.003) continue;

        const offsetIntoIterTl = Math.max(0, effectiveStartTl - iterStartTl);
        const baseTrimStart = clip.reversed
          ? Math.max(0, playBuf.duration - clip.trimEndSec)
          : clip.trimStartSec;
        const bufOffsetSec = Math.min(
          Math.max(0, playBuf.duration - 0.005),
          Math.max(0, baseTrimStart + offsetIntoIterTl * rate)
        );
        const bufPlayDurationSec = Math.max(
          0.004,
          Math.min(playBuf.duration - bufOffsetSec, playDurTl * rate)
        );
        const actualDurTl = bufPlayDurationSec / rate;

        const voiceStartCtx =
          winStartCtxTime + (effectiveStartTl - winStartTl);
        const voiceEndCtx = voiceStartCtx + actualDurTl;

        const source = ctx.createBufferSource();
        source.buffer = playBuf;
        source.playbackRate.setValueAtTime(rate, voiceStartCtx);

        const clipGain = ctx.createGain();
        const isMidSeekOrLoopSeam = offsetIntoIterTl > 0.002 || k > 0;
        const isCutEarlyOrLoopSeam =
          effectiveEndTl < clip.startTimeSec + clip.durationSec - 0.002 ||
          clip.loopEnabled;

        scheduleClipGainEnvelope(
          clipGain.gain,
          clip,
          effectiveStartTl,
          effectiveStartTl + actualDurTl,
          voiceStartCtx,
          isMidSeekOrLoopSeam,
          isCutEarlyOrLoopSeam
        );

        source.connect(clipGain);
        clipGain.connect(strip.inputGain);

        source.start(voiceStartCtx, bufOffsetSec, bufPlayDurationSec);

        if (isLive) {
          const tracked: ActiveScheduledVoice = {
            source,
            clipGain,
            endCtxTime: voiceEndCtx,
          };
          this.activeVoices.add(tracked);
          source.onended = () => {
            this.activeVoices.delete(tracked);
            try {
              source.disconnect();
              clipGain.disconnect();
            } catch {
              // Ignore
            }
          };
        }
      }
    }
  }

  /**
   * Renders the arrangement (or loop region / selected single clip) faster-than-realtime
   * via `OfflineAudioContext` and downloads the encoded file.
   */
  public async renderAndDownloadExport(
    options: AudioExportOptions
  ): Promise<Blob> {
    const encoder = EXPORT_ENCODERS[options.format];
    if (!encoder) {
      throw new Error(
        `Export format "${options.format.toUpperCase()}" encoder is not installed yet. Please select WAV (16-bit PCM).`
      );
    }

    let rangeStartSec = 0;
    let rangeEndSec = getArrangementEndSec(this.project);
    let tempProject = this.project;
    let fileSuffix = 'master';

    if (options.scope === 'loop') {
      rangeStartSec = Math.max(0, this.project.loopStartSec);
      rangeEndSec = Math.max(rangeStartSec + 0.25, this.project.loopEndSec);
      fileSuffix = 'loop';
    } else if (options.scope === 'selectedClip' && options.selectedClipId) {
      const targetClip = this.project.clips.find(
        (c) => c.id === options.selectedClipId
      );
      if (!targetClip) {
        throw new Error('Selected clip was not found for export.');
      }
      rangeStartSec = targetClip.startTimeSec;
      rangeEndSec = targetClip.startTimeSec + targetClip.durationSec;
      tempProject = {
        ...this.project,
        clips: [{ ...targetClip, muted: false }],
        tracks: this.project.tracks.map((t) =>
          t.id === targetClip.trackId
            ? { ...t, mute: false, solo: true }
            : { ...t, solo: false }
        ),
      };
      fileSuffix = targetClip.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'clip';
    }

    const tailSec = Math.max(0, Math.min(4, options.includeTailSec ?? 0.35));
    const renderDurationSec = Math.max(0.2, rangeEndSec - rangeStartSec + tailSec);
    const sampleRate = options.sampleRate || 48000;
    const totalFrames = Math.ceil(renderDurationSec * sampleRate);

    const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
    const master = createMasterBus(
      offline,
      offline.destination,
      tempProject.master,
      false
    );

    const strips = new Map<string, TrackStripNodes>();
    const anySolo = tempProject.tracks.some((t) => t.solo);
    for (const trk of tempProject.tracks) {
      const strip = createTrackStrip(offline, trk.id, master, false);
      applyTrackStripParams(strip, trk, anySolo, tempProject.ecoMode, 0, true);
      scheduleTrackAutomationRamps(
        strip.automationGain.gain,
        trk.automationPoints,
        rangeStartSec,
        rangeEndSec + tailSec,
        0
      );
      strips.set(trk.id, strip);
    }

    const prevProject = this.project;
    this.project = tempProject;
    try {
      this.scheduleClipsForWindow(
        offline,
        strips,
        rangeStartSec,
        rangeEndSec,
        0,
        rangeEndSec,
        true
      );
    } finally {
      this.project = prevProject;
    }

    const rendered = await offline.startRendering();
    const left = rendered.getChannelData(0);
    const right =
      rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;

    const { blob, extension } = encoder(left, right, sampleRate);
    const safeProjName =
      this.project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'arrangement';
    downloadAudioBlob(blob, `${safeProjName}-${fileSuffix}.${extension}`);
    return blob;
  }

  /**
   * Renders and downloads individual 48kHz stereo WAV stems for every non-muted track
   * that has at least one active clip.
   */
  public async exportAllTrackStemsWav(): Promise<number> {
    const endSec = getArrangementEndSec(this.project);
    const tailSec = 0.4;
    const sampleRate = 48000;
    const totalFrames = Math.ceil((endSec + tailSec) * sampleRate);
    const safeProjName =
      this.project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'arrangement';

    let exportedCount = 0;
    for (let idx = 0; idx < this.project.tracks.length; idx++) {
      const targetTrack = this.project.tracks[idx];
      if (targetTrack.mute) continue;
      const hasClips = this.project.clips.some(
        (c) => c.trackId === targetTrack.id && !c.muted
      );
      if (!hasClips) continue;

      const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
      const master = createMasterBus(
        offline,
        offline.destination,
        this.project.master,
        false
      );
      const strips = new Map<string, TrackStripNodes>();
      const strip = createTrackStrip(offline, targetTrack.id, master, false);
      applyTrackStripParams(
        strip,
        { ...targetTrack, mute: false, solo: true },
        true,
        this.project.ecoMode,
        0,
        true
      );
      scheduleTrackAutomationRamps(
        strip.automationGain.gain,
        targetTrack.automationPoints,
        0,
        endSec + tailSec,
        0
      );
      strips.set(targetTrack.id, strip);

      this.scheduleClipsForWindow(
        offline,
        strips,
        0,
        endSec,
        0,
        endSec,
        true
      );

      const rendered = await offline.startRendering();
      const wavBlob = encodeWav16BitStereo(
        rendered.getChannelData(0),
        rendered.getChannelData(1),
        sampleRate
      );
      const safeTrkName =
        targetTrack.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') ||
        `track-${idx + 1}`;
      downloadAudioBlob(
        wavBlob,
        `${safeProjName}-stem-${idx + 1}-${safeTrkName}.wav`
      );
      exportedCount++;
    }
    return exportedCount;
  }
}
