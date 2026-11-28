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
  flangerDryGain: GainNode;
  flangerWetGain: GainNode;
  flangerDelay: DelayNode;
  flangerFeedbackGain: GainNode;
  flangerLfo: OscillatorNode;
  flangerLfoGain: GainNode;
  echoDryGain: GainNode;
  echoWetGain: GainNode;
  echoDelay: DelayNode;
  echoFeedbackGain: GainNode;
  echoToneFilter: BiquadFilterNode;
  echoWowLfo: OscillatorNode;
  echoWowGain: GainNode;
  ppDryGain: GainNode;
  ppWetGain: GainNode;
  ppDelayL: DelayNode;
  ppDelayR: DelayNode;
  ppFeedbackGain: GainNode;
  ppFilter: BiquadFilterNode;
  sidechainGain: GainNode;
  panner: StereoPannerNode;
  faderGain: GainNode;
  reverbSendGain: GainNode;
  delaySendGain: GainNode;
  analyser: AnalyserNode | null;
  meterData: Float32Array<ArrayBuffer>;
}

export function makeChannelDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1 + Math.max(0, Math.min(1, amount)) * 12;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

export function makeBitcrushCurve(bits: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const levels = Math.pow(2, Math.max(2, Math.min(16, Math.round(bits))));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.round(x * levels) / levels;
  }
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

  inputGain.connect(driveShaper);
  driveShaper.connect(driveToneFilter);
  driveToneFilter.connect(eqLow);
  eqLow.connect(eqHigh);
  eqHigh.connect(mmFilter);

  mmFilter.connect(phaserDryGain);
  phaserDryGain.connect(phaserOut);
  mmFilter.connect(phaserStages[0]);
  phaserStages[0].connect(phaserStages[1]);
  phaserStages[1].connect(phaserStages[2]);
  phaserStages[2].connect(phaserStages[3]);
  phaserStages[3].connect(phaserWetGain);
  phaserWetGain.connect(phaserOut);
  phaserStages[3].connect(phaserFeedbackGain);
  phaserFeedbackGain.connect(phaserStages[0]);

  phaserOut.connect(flangerDryGain);
  flangerDryGain.connect(flangerOut);
  phaserOut.connect(flangerDelay);
  flangerDelay.connect(flangerWetGain);
  flangerWetGain.connect(flangerOut);
  flangerDelay.connect(flangerFeedbackGain);
  flangerFeedbackGain.connect(flangerDelay);

  flangerOut.connect(echoDryGain);
  echoDryGain.connect(echoOut);
  flangerOut.connect(echoDelay);
  echoDelay.connect(echoToneFilter);
  echoToneFilter.connect(echoWetGain);
  echoWetGain.connect(echoOut);
  echoToneFilter.connect(echoFeedbackGain);
  echoFeedbackGain.connect(echoDelay);

  echoOut.connect(ppDryGain);
  ppDryGain.connect(ppOut);
  echoOut.connect(ppDelayL);
  ppDelayL.connect(ppDelayR);
  ppDelayR.connect(ppFilter);
  ppFilter.connect(ppFeedbackGain);
  ppFeedbackGain.connect(ppDelayL);
  ppDelayL.connect(ppMerger, 0, 0);
  ppDelayR.connect(ppMerger, 0, 1);
  ppMerger.connect(ppWetGain);
  ppWetGain.connect(ppOut);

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
    flangerDryGain,
    flangerWetGain,
    flangerDelay,
    flangerFeedbackGain,
    flangerLfo,
    flangerLfoGain,
    echoDryGain,
    echoWetGain,
    echoDelay,
    echoFeedbackGain,
    echoToneFilter,
    echoWowLfo,
    echoWowGain,
    ppDryGain,
    ppWetGain,
    ppDelayL,
    ppDelayR,
    ppFeedbackGain,
    ppFilter,
    sidechainGain,
    panner,
    faderGain,
    reverbSendGain,
    delaySendGain,
    analyser: trkAnalyser,
    meterData: new Float32Array(new ArrayBuffer(256 * 4)),
  };
}

function findFx(units: InsertFxUnit[], type: InsertFxUnit['type']): InsertFxUnit | undefined {
  return units.find((u) => u.type === type && u.enabled);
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
  strip.faderGain.gain.setTargetAtTime(targetFader, now, 0.015);
  strip.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, effectivePan)), now, 0.015);
  strip.reverbSendGain.gain.setTargetAtTime(audible ? effectiveRevSend : 0, now, 0.02);
  strip.delaySendGain.gain.setTargetAtTime(audible ? effectiveDlySend : 0, now, 0.02);

  // Drive / Bitcrusher Waveshaper
  const driveFx = findFx(trk.insertFx, 'drive');
  const crushFx = findFx(trk.insertFx, 'bitcrusher');
  if (crushFx) {
    strip.driveShaper.curve = makeBitcrushCurve(crushFx.params.bits ?? 10);
    strip.driveToneFilter.frequency.setTargetAtTime(crushFx.params.tone ?? 7500, now, 0.02);
  } else if (driveFx) {
    const amt = (driveFx.params.drive ?? 0.3) * (driveFx.params.mix ?? 0.6);
    strip.driveShaper.curve = makeChannelDriveCurve(amt);
    strip.driveShaper.oversample = ecoMode ? 'none' : '2x';
    strip.driveToneFilter.frequency.setTargetAtTime(driveFx.params.tone ?? 9500, now, 0.02);
  } else {
    strip.driveShaper.curve = makeChannelDriveCurve(0);
    strip.driveShaper.oversample = 'none';
    strip.driveToneFilter.frequency.setTargetAtTime(19500, now, 0.02);
  }

  // EQ4 / Transient Shaper Tilt
  const eqFx = findFx(trk.insertFx, 'eq4');
  const transFx = findFx(trk.insertFx, 'transientShaper');
  const lowDb = (eqFx?.params.low ?? 0) + (transFx ? (transFx.params.sustain ?? 0) * 4 : 0);
  const highDb = (eqFx?.params.high ?? 0) + (transFx ? (transFx.params.attack ?? 0) * 5 : 0);
  strip.eqLow.gain.setTargetAtTime(lowDb, now, 0.02);
  strip.eqHigh.gain.setTargetAtTime(highDb, now, 0.02);

  // Multimode Filter
  const mmFx = findFx(trk.insertFx, 'multimodeFilter');
  if (mmFx) {
    const mode = Math.round(mmFx.params.mode ?? 0);
    strip.mmFilter.type = mode === 1 ? 'highpass' : mode === 2 ? 'bandpass' : 'lowpass';
    strip.mmFilter.frequency.setTargetAtTime(mmFx.params.cutoff ?? 10000, now, 0.02);
    strip.mmFilter.Q.setTargetAtTime(mmFx.params.resonance ?? 1.2, now, 0.02);
    strip.mmFilterLfoGain.gain.setTargetAtTime((mmFx.params.lfoDepth ?? 0) * 1800, now, 0.02);
  } else {
    strip.mmFilter.type = 'lowpass';
    strip.mmFilter.frequency.setTargetAtTime(20000, now, 0.02);
    strip.mmFilter.Q.setTargetAtTime(0.707, now, 0.02);
    strip.mmFilterLfoGain.gain.setTargetAtTime(0, now, 0.02);
  }

  // Phaser
  const phaserFx = !ecoMode ? findFx(trk.insertFx, 'phaser') : undefined;
  if (phaserFx) {
    const mix = phaserFx.params.mix ?? 0.4;
    strip.phaserDryGain.gain.setTargetAtTime(1 - mix * 0.5, now, 0.02);
    strip.phaserWetGain.gain.setTargetAtTime(mix, now, 0.02);
    strip.phaserFeedbackGain.gain.setTargetAtTime(
      Math.min(0.82, phaserFx.params.feedback ?? 0.35),
      now,
      0.02
    );
    strip.phaserLfo.frequency.setTargetAtTime(phaserFx.params.rate ?? 0.6, now, 0.02);
    strip.phaserLfoGain.gain.setTargetAtTime((phaserFx.params.depth ?? 0.5) * 650, now, 0.02);
  } else {
    strip.phaserDryGain.gain.setTargetAtTime(1, now, 0.02);
    strip.phaserWetGain.gain.setTargetAtTime(0, now, 0.02);
    strip.phaserFeedbackGain.gain.setTargetAtTime(0, now, 0.02);
    strip.phaserLfoGain.gain.setTargetAtTime(0, now, 0.02);
  }

  // Flanger / ChorusTape
  const flangerFx = !ecoMode
    ? findFx(trk.insertFx, 'flanger') ?? findFx(trk.insertFx, 'chorusTape')
    : undefined;
  if (flangerFx) {
    const isChorus = flangerFx.type === 'chorusTape';
    const mix = flangerFx.params.mix ?? 0.35;
    strip.flangerDryGain.gain.setTargetAtTime(1 - mix * 0.4, now, 0.02);
    strip.flangerWetGain.gain.setTargetAtTime(mix, now, 0.02);
    strip.flangerDelay.delayTime.setTargetAtTime(isChorus ? 0.016 : 0.003, now, 0.02);
    strip.flangerFeedbackGain.gain.setTargetAtTime(
      isChorus ? 0.15 : Math.min(0.82, flangerFx.params.feedback ?? 0.4),
      now,
      0.02
    );
    strip.flangerLfo.frequency.setTargetAtTime(flangerFx.params.rate ?? 0.6, now, 0.02);
    strip.flangerLfoGain.gain.setTargetAtTime(
      (flangerFx.params.depth ?? 0.4) * (isChorus ? 0.0045 : 0.002),
      now,
      0.02
    );
  } else {
    strip.flangerDryGain.gain.setTargetAtTime(1, now, 0.02);
    strip.flangerWetGain.gain.setTargetAtTime(0, now, 0.02);
    strip.flangerFeedbackGain.gain.setTargetAtTime(0, now, 0.02);
    strip.flangerLfoGain.gain.setTargetAtTime(0, now, 0.02);
  }

  // Tape Echo
  const echoFx = !ecoMode ? findFx(trk.insertFx, 'tapeEcho') : undefined;
  if (echoFx) {
    const mix = echoFx.params.mix ?? 0.3;
    strip.echoDryGain.gain.setTargetAtTime(1, now, 0.02);
    strip.echoWetGain.gain.setTargetAtTime(mix, now, 0.02);
    strip.echoDelay.delayTime.setTargetAtTime(echoFx.params.time ?? 0.32, now, 0.02);
    strip.echoFeedbackGain.gain.setTargetAtTime(
      Math.min(0.85, echoFx.params.feedback ?? 0.42),
      now,
      0.02
    );
    strip.echoToneFilter.frequency.setTargetAtTime(echoFx.params.tone ?? 3400, now, 0.02);
    strip.echoWowGain.gain.setTargetAtTime((echoFx.params.wow ?? 0.15) * 0.002, now, 0.02);
  } else {
    strip.echoWetGain.gain.setTargetAtTime(0, now, 0.02);
    strip.echoFeedbackGain.gain.setTargetAtTime(0, now, 0.02);
    strip.echoWowGain.gain.setTargetAtTime(0, now, 0.02);
  }

  // Ping-Pong Delay
  const ppFx = !ecoMode ? findFx(trk.insertFx, 'pingPongDelay') : undefined;
  if (ppFx) {
    const mix = ppFx.params.mix ?? 0.28;
    const t = ppFx.params.time ?? 0.25;
    strip.ppWetGain.gain.setTargetAtTime(mix, now, 0.02);
    strip.ppDelayL.delayTime.setTargetAtTime(t, now, 0.02);
    strip.ppDelayR.delayTime.setTargetAtTime(Math.min(1.9, t * 1.5), now, 0.02);
    strip.ppFeedbackGain.gain.setTargetAtTime(
      Math.min(0.84, ppFx.params.feedback ?? 0.38),
      now,
      0.02
    );
    strip.ppFilter.frequency.setTargetAtTime(ppFx.params.tone ?? 5200, now, 0.02);
  } else {
    strip.ppWetGain.gain.setTargetAtTime(0, now, 0.02);
    strip.ppFeedbackGain.gain.setTargetAtTime(0, now, 0.02);
  }
}
