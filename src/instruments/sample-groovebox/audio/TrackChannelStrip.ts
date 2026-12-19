/**
 * src/instruments/sample-groovebox/audio/TrackChannelStrip.ts
 *
 * Reusable Per-Track Insert FX, Sidechain Ducker, Stereo Mixer, Bus Sends & VU Strip.
 * Decoupled from voice generation so both `SampleVoiceEngine` and `SynthVoiceEngine`
 * can plug straight into `strip.inputGain` in standalone or hybrid instruments.
 */

import type { InsertFxUnit, SamplerTrackConfig } from '../types';

export interface TrackChannelStripGraph {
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
  analyser: AnalyserNode | null;
  meterData: Float32Array<ArrayBuffer>;
  paramCache: Map<AudioParam, number>;
}

const CHANNEL_DRIVE_CACHE = new Map<number, Float32Array<ArrayBuffer>>();
const CHANNEL_CRUSH_CACHE = new Map<number, Float32Array<ArrayBuffer>>();

export function makeChannelDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const bucket = Math.round(Math.max(0, Math.min(1, amount)) * 100);
  const cached = CHANNEL_DRIVE_CACHE.get(bucket);
  if (cached) return cached;

  const n = 513;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1 + (bucket / 100) * 12;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  CHANNEL_DRIVE_CACHE.set(bucket, curve);
  return curve;
}

export function makeBitcrushCurve(bits: number): Float32Array<ArrayBuffer> {
  const clampedBits = Math.max(2, Math.min(16, Math.round(bits)));
  const cached = CHANNEL_CRUSH_CACHE.get(clampedBits);
  if (cached) return cached;

  const n = 1025;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const levels = Math.pow(2, clampedBits);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.round(x * levels) / levels;
  }
  CHANNEL_CRUSH_CACHE.set(clampedBits, curve);
  return curve;
}

export function createTrackChannelStrip(
  audioCtx: BaseAudioContext,
  masterDestination: AudioNode,
  reverbSendDest: AudioNode,
  ecoReverbDest: AudioNode | null,
  delaySendDest: AudioNode,
  withAnalyser: boolean = true
): TrackChannelStripGraph {
  const inputGain = audioCtx.createGain();
  const driveShaper = audioCtx.createWaveShaper();
  driveShaper.curve = makeChannelDriveCurve(0);
  driveShaper.oversample = 'none';

  const driveToneFilter = audioCtx.createBiquadFilter();
  driveToneFilter.type = 'lowpass';
  driveToneFilter.frequency.value = 19500;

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

  // Stereo Jet Flanger / Chorus
  const flangerDryGain = audioCtx.createGain();
  flangerDryGain.gain.value = 1;
  const flangerWetGain = audioCtx.createGain();
  flangerWetGain.gain.value = 0;
  const flangerDelay = audioCtx.createDelay(0.05);
  flangerDelay.delayTime.value = 0.003;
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
  const trkAnalyser = withAnalyser ? audioCtx.createAnalyser() : null;
  if (trkAnalyser) trkAnalyser.fftSize = 256;

  // Dry bypass by default: `inputGain -> eqLow` (WaveShaper is connected only when Drive/Bitcrusher is enabled)
  inputGain.connect(eqLow);
  driveShaper.connect(driveToneFilter);
  driveToneFilter.connect(eqLow);
  eqLow.connect(eqHigh);
  eqHigh.connect(mmFilter);

  mmFilter.connect(phaserDryGain);
  phaserDryGain.connect(phaserOut);
  phaserStages[0].connect(phaserStages[1]);
  phaserStages[1].connect(phaserStages[2]);
  phaserStages[2].connect(phaserStages[3]);
  phaserStages[3].connect(phaserWetGain);
  phaserStages[3].connect(phaserFeedbackGain);
  phaserFeedbackGain.connect(phaserStages[0]);

  phaserOut.connect(flangerDryGain);
  flangerDryGain.connect(flangerOut);
  flangerDelay.connect(flangerWetGain);
  flangerDelay.connect(flangerFeedbackGain);
  flangerFeedbackGain.connect(flangerDelay);

  flangerOut.connect(echoDryGain);
  echoDryGain.connect(echoOut);
  echoDelay.connect(echoToneFilter);
  echoToneFilter.connect(echoWetGain);
  echoToneFilter.connect(echoFeedbackGain);
  echoFeedbackGain.connect(echoDelay);

  echoOut.connect(ppDryGain);
  ppDryGain.connect(ppOut);
  ppDelayL.connect(ppDelayR);
  ppDelayR.connect(ppFilter);
  ppFilter.connect(ppFeedbackGain);
  ppFeedbackGain.connect(ppDelayL);
  ppDelayL.connect(ppMerger, 0, 0);
  ppDelayR.connect(ppMerger, 0, 1);
  ppMerger.connect(ppWetGain);

  ppOut.connect(sidechainGain);
  sidechainGain.connect(panner);
  panner.connect(faderGain);

  faderGain.connect(masterDestination);
  if (trkAnalyser) faderGain.connect(trkAnalyser);
  faderGain.connect(reverbSendGain);
  faderGain.connect(delaySendGain);

  reverbSendGain.connect(reverbSendDest);
  if (ecoReverbDest) reverbSendGain.connect(ecoReverbDest);
  delaySendGain.connect(delaySendDest);

  return {
    inputGain,
    driveShaper,
    driveToneFilter,
    driveConnected: false,
    lastDriveCurveKey: 'drive:0',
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
    paramCache: new Map(),
  };
}

function findFx(units: InsertFxUnit[], type: InsertFxUnit['type']): InsertFxUnit | undefined {
  return units.find((u) => u.type === type && u.enabled);
}

function setStripParam(
  strip: TrackChannelStripGraph,
  param: AudioParam,
  target: number,
  now: number,
  timeConstant: number
): void {
  const prev = strip.paramCache.get(param);
  if (prev !== undefined && Math.abs(prev - target) < 1e-5) {
    return;
  }
  strip.paramCache.set(param, target);
  param.cancelScheduledValues(now);
  param.setTargetAtTime(target, now, timeConstant);
}

/**
 * Syncs all 11 Insert FX & Mixer parameters onto a `TrackChannelStripGraph`.
 */
export function syncTrackChannelStrip(
  strip: TrackChannelStripGraph,
  trk: SamplerTrackConfig,
  now: number,
  audible: boolean,
  effectiveVolume: number,
  effectivePan: number,
  effectiveRevSend: number,
  effectiveDlySend: number,
  ecoMode: boolean
): void {
  const targetFader = audible ? Math.pow(Math.max(0, Math.min(1, effectiveVolume)), 1.8) : 0;
  setStripParam(strip, strip.faderGain.gain, targetFader, now, 0.015);
  setStripParam(strip, strip.panner.pan, Math.max(-1, Math.min(1, effectivePan)), now, 0.015);
  setStripParam(strip, strip.reverbSendGain.gain, audible ? effectiveRevSend : 0, now, 0.02);
  setStripParam(strip, strip.delaySendGain.gain, audible ? effectiveDlySend : 0, now, 0.02);

  // Drive / Bitcrusher Waveshaper (true dry bypass when disabled; cached curve swap when enabled)
  const driveFx = findFx(trk.insertFx, 'drive');
  const crushFx = findFx(trk.insertFx, 'bitcrusher');
  if (crushFx || driveFx) {
    if (!strip.driveConnected) {
      try {
        strip.inputGain.disconnect(strip.eqLow);
        strip.inputGain.connect(strip.driveShaper);
        strip.driveConnected = true;
      } catch {
        // Ignore
      }
    }
    if (crushFx) {
      const bits = Math.max(2, Math.min(16, Math.round(crushFx.params.bits ?? 10)));
      const key = `crush:${bits}`;
      if (strip.lastDriveCurveKey !== key) {
        strip.driveShaper.curve = makeBitcrushCurve(bits);
        strip.lastDriveCurveKey = key;
      }
      if (strip.lastOversample !== 'none') {
        strip.driveShaper.oversample = 'none';
        strip.lastOversample = 'none';
      }
      setStripParam(strip, strip.driveToneFilter.frequency, crushFx.params.tone ?? 7500, now, 0.02);
    } else if (driveFx) {
      const amt = (driveFx.params.drive ?? 0.3) * (driveFx.params.mix ?? 0.6);
      const bucket = Math.round(Math.max(0, Math.min(1, amt)) * 100);
      const key = `drive:${bucket}`;
      if (strip.lastDriveCurveKey !== key) {
        strip.driveShaper.curve = makeChannelDriveCurve(amt);
        strip.lastDriveCurveKey = key;
      }
      const targetOversample: OverSampleType = ecoMode ? 'none' : '2x';
      if (strip.lastOversample !== targetOversample) {
        strip.driveShaper.oversample = targetOversample;
        strip.lastOversample = targetOversample;
      }
      setStripParam(strip, strip.driveToneFilter.frequency, driveFx.params.tone ?? 9500, now, 0.02);
    }
  } else if (strip.driveConnected) {
    try {
      strip.inputGain.disconnect(strip.driveShaper);
      strip.inputGain.connect(strip.eqLow);
      strip.driveConnected = false;
      if (strip.lastOversample !== 'none') {
        strip.driveShaper.oversample = 'none';
        strip.lastOversample = 'none';
      }
    } catch {
      // Ignore
    }
  }

  // EQ4 / Transient Shaper Tilt
  const eqFx = findFx(trk.insertFx, 'eq4');
  const transFx = findFx(trk.insertFx, 'transientShaper');
  const lowDb = (eqFx?.params.low ?? 0) + (transFx ? (transFx.params.sustain ?? 0) * 4 : 0);
  const highDb = (eqFx?.params.high ?? 0) + (transFx ? (transFx.params.attack ?? 0) * 5 : 0);
  setStripParam(strip, strip.eqLow.gain, lowDb, now, 0.02);
  setStripParam(strip, strip.eqHigh.gain, highDb, now, 0.02);

  // Multimode Filter
  const mmFx = findFx(trk.insertFx, 'multimodeFilter');
  if (mmFx) {
    const mode = Math.round(mmFx.params.mode ?? 0);
    const targetType: BiquadFilterType =
      mode === 1 ? 'highpass' : mode === 2 ? 'bandpass' : 'lowpass';
    if (strip.mmFilter.type !== targetType) strip.mmFilter.type = targetType;
    setStripParam(strip, strip.mmFilter.frequency, mmFx.params.cutoff ?? 10000, now, 0.02);
    setStripParam(strip, strip.mmFilter.Q, mmFx.params.resonance ?? 1.2, now, 0.02);
    setStripParam(strip, strip.mmFilterLfoGain.gain, (mmFx.params.lfoDepth ?? 0) * 1800, now, 0.02);
  } else {
    if (strip.mmFilter.type !== 'lowpass') strip.mmFilter.type = 'lowpass';
    setStripParam(strip, strip.mmFilter.frequency, 20000, now, 0.02);
    setStripParam(strip, strip.mmFilter.Q, 0.707, now, 0.02);
    setStripParam(strip, strip.mmFilterLfoGain.gain, 0, now, 0.02);
  }

  // Phaser (disconnect wet branch completely when disabled)
  const phaserFx = !ecoMode ? findFx(trk.insertFx, 'phaser') : undefined;
  if (phaserFx) {
    if (!strip.phaserConnected) {
      try {
        strip.mmFilter.connect(strip.phaserStages[0]);
        strip.phaserWetGain.connect(strip.phaserOut);
        strip.phaserConnected = true;
      } catch {
        // Ignore
      }
    }
    const mix = phaserFx.params.mix ?? 0.4;
    setStripParam(strip, strip.phaserDryGain.gain, 1 - mix * 0.5, now, 0.02);
    setStripParam(strip, strip.phaserWetGain.gain, mix, now, 0.02);
    setStripParam(
      strip,
      strip.phaserFeedbackGain.gain,
      Math.min(0.82, phaserFx.params.feedback ?? 0.35),
      now,
      0.02
    );
    setStripParam(strip, strip.phaserLfo.frequency, phaserFx.params.rate ?? 0.6, now, 0.02);
    setStripParam(strip, strip.phaserLfoGain.gain, (phaserFx.params.depth ?? 0.5) * 650, now, 0.02);
  } else {
    if (strip.phaserConnected) {
      try {
        strip.mmFilter.disconnect(strip.phaserStages[0]);
        strip.phaserWetGain.disconnect();
        strip.phaserConnected = false;
      } catch {
        // Ignore
      }
    }
    setStripParam(strip, strip.phaserDryGain.gain, 1, now, 0.02);
  }

  // Flanger / ChorusTape (disconnect wet branch completely when disabled)
  const flangerFx = !ecoMode
    ? findFx(trk.insertFx, 'flanger') ?? findFx(trk.insertFx, 'chorusTape')
    : undefined;
  if (flangerFx) {
    if (!strip.flangerConnected) {
      try {
        strip.phaserOut.connect(strip.flangerDelay);
        strip.flangerWetGain.connect(strip.flangerOut);
        strip.flangerConnected = true;
      } catch {
        // Ignore
      }
    }
    const isChorus = flangerFx.type === 'chorusTape';
    const mix = flangerFx.params.mix ?? 0.35;
    setStripParam(strip, strip.flangerDryGain.gain, 1 - mix * 0.4, now, 0.02);
    setStripParam(strip, strip.flangerWetGain.gain, mix, now, 0.02);
    setStripParam(strip, strip.flangerDelay.delayTime, isChorus ? 0.016 : 0.003, now, 0.02);
    setStripParam(
      strip,
      strip.flangerFeedbackGain.gain,
      isChorus ? 0.15 : Math.min(0.82, flangerFx.params.feedback ?? 0.4),
      now,
      0.02
    );
    setStripParam(strip, strip.flangerLfo.frequency, flangerFx.params.rate ?? 0.6, now, 0.02);
    setStripParam(
      strip,
      strip.flangerLfoGain.gain,
      (flangerFx.params.depth ?? 0.4) * (isChorus ? 0.0045 : 0.002),
      now,
      0.02
    );
  } else {
    if (strip.flangerConnected) {
      try {
        strip.phaserOut.disconnect(strip.flangerDelay);
        strip.flangerWetGain.disconnect();
        strip.flangerConnected = false;
      } catch {
        // Ignore
      }
    }
    setStripParam(strip, strip.flangerDryGain.gain, 1, now, 0.02);
  }

  // Tape Echo (disconnect wet branch completely when disabled)
  const echoFx = !ecoMode ? findFx(trk.insertFx, 'tapeEcho') : undefined;
  if (echoFx) {
    if (!strip.echoConnected) {
      try {
        strip.flangerOut.connect(strip.echoDelay);
        strip.echoWetGain.connect(strip.echoOut);
        strip.echoConnected = true;
      } catch {
        // Ignore
      }
    }
    const mix = echoFx.params.mix ?? 0.3;
    setStripParam(strip, strip.echoDryGain.gain, 1, now, 0.02);
    setStripParam(strip, strip.echoWetGain.gain, mix, now, 0.02);
    setStripParam(strip, strip.echoDelay.delayTime, echoFx.params.time ?? 0.32, now, 0.02);
    setStripParam(
      strip,
      strip.echoFeedbackGain.gain,
      Math.min(0.85, echoFx.params.feedback ?? 0.42),
      now,
      0.02
    );
    setStripParam(strip, strip.echoToneFilter.frequency, echoFx.params.tone ?? 3400, now, 0.02);
    setStripParam(strip, strip.echoWowGain.gain, (echoFx.params.wow ?? 0.15) * 0.002, now, 0.02);
  } else if (strip.echoConnected) {
    try {
      strip.flangerOut.disconnect(strip.echoDelay);
      strip.echoWetGain.disconnect();
      strip.echoConnected = false;
    } catch {
      // Ignore
    }
  }

  // Ping-Pong Delay (disconnect wet branch completely when disabled)
  const ppFx = !ecoMode ? findFx(trk.insertFx, 'pingPongDelay') : undefined;
  if (ppFx) {
    if (!strip.ppConnected) {
      try {
        strip.echoOut.connect(strip.ppDelayL);
        strip.ppWetGain.connect(strip.ppOut);
        strip.ppConnected = true;
      } catch {
        // Ignore
      }
    }
    const mix = ppFx.params.mix ?? 0.28;
    const t = ppFx.params.time ?? 0.25;
    setStripParam(strip, strip.ppWetGain.gain, mix, now, 0.02);
    setStripParam(strip, strip.ppDelayL.delayTime, t, now, 0.02);
    setStripParam(strip, strip.ppDelayR.delayTime, Math.min(1.9, t * 1.5), now, 0.02);
    setStripParam(
      strip,
      strip.ppFeedbackGain.gain,
      Math.min(0.84, ppFx.params.feedback ?? 0.38),
      now,
      0.02
    );
    setStripParam(strip, strip.ppFilter.frequency, ppFx.params.tone ?? 5200, now, 0.02);
  } else if (strip.ppConnected) {
    try {
      strip.echoOut.disconnect(strip.ppDelayL);
      strip.ppWetGain.disconnect();
      strip.ppConnected = false;
    } catch {
      // Ignore
    }
  }
}
