import type { ModulizerInsertFxType, ModulizerInsertFxUnit } from '../types';

export interface InsertFxMeta {
  type: ModulizerInsertFxType;
  label: string;
  shortLabel: string;
  defaultParams: Record<string, number>;
  controls: { key: string; label: string; min: number; max: number; step: number; unit?: string }[];
}

export const INSERT_FX_CATALOG: InsertFxMeta[] = [
  {
    type: 'drive',
    label: 'Analog Drive',
    shortLabel: 'DRIVE',
    defaultParams: { amount: 0.45, mix: 0.75 },
    controls: [
      { key: 'amount', label: 'AMT', min: 0, max: 1, step: 0.01 },
      { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'multimodeFilter',
    label: 'Multimode Filter',
    shortLabel: 'FILTER',
    defaultParams: { cutoff: 2400, resonance: 2.2, mode: 0 }, // 0=LP, 1=BP, 2=HP
    controls: [
      { key: 'cutoff', label: 'CUT', min: 80, max: 16000, step: 10, unit: 'Hz' },
      { key: 'resonance', label: 'RES', min: 0.5, max: 18, step: 0.1 },
      { key: 'mode', label: 'LP/BP/HP', min: 0, max: 2, step: 1 },
    ],
  },
  {
    type: 'bitcrusher',
    label: 'Bitcrusher',
    shortLabel: 'CRUSH',
    defaultParams: { bits: 6, mix: 0.65 },
    controls: [
      { key: 'bits', label: 'BITS', min: 2, max: 12, step: 1 },
      { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'chorusTape',
    label: 'Tape Chorus',
    shortLabel: 'CHORUS',
    defaultParams: { rate: 1.1, depth: 0.5, mix: 0.45 },
    controls: [
      { key: 'rate', label: 'RATE', min: 0.1, max: 5, step: 0.05, unit: 'Hz' },
      { key: 'depth', label: 'DEPTH', min: 0, max: 1, step: 0.01 },
      { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'phaser',
    label: 'Phaser',
    shortLabel: 'PHASE',
    defaultParams: { rate: 0.6, freq: 900, mix: 0.5 },
    controls: [
      { key: 'rate', label: 'RATE', min: 0.1, max: 4, step: 0.05, unit: 'Hz' },
      { key: 'freq', label: 'FREQ', min: 200, max: 4000, step: 10, unit: 'Hz' },
      { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'flanger',
    label: 'Flanger',
    shortLabel: 'FLNG',
    defaultParams: { rate: 0.35, feedback: 0.55, mix: 0.5 },
    controls: [
      { key: 'rate', label: 'RATE', min: 0.05, max: 3, step: 0.05, unit: 'Hz' },
      { key: 'feedback', label: 'FB', min: 0, max: 0.9, step: 0.01 },
      { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'tapeEcho',
    label: 'Tape Echo',
    shortLabel: 'ECHO',
    defaultParams: { time: 0.28, feedback: 0.42, mix: 0.35 },
    controls: [
      { key: 'time', label: 'TIME', min: 0.04, max: 1.0, step: 0.01, unit: 's' },
      { key: 'feedback', label: 'FB', min: 0, max: 0.88, step: 0.01 },
      { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'pingPongDelay',
    label: 'Ping-Pong Delay',
    shortLabel: 'P-PONG',
    defaultParams: { time: 0.25, feedback: 0.45, mix: 0.38 },
    controls: [
      { key: 'time', label: 'TIME', min: 0.04, max: 1.0, step: 0.01, unit: 's' },
      { key: 'feedback', label: 'FB', min: 0, max: 0.88, step: 0.01 },
      { key: 'mix', label: 'MIX', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    type: 'sidechainComp',
    label: 'Sidechain Duck',
    shortLabel: 'DUCK',
    defaultParams: { amount: 0.72, release: 0.18 },
    controls: [
      { key: 'amount', label: 'DUCK', min: 0, max: 1, step: 0.01 },
      { key: 'release', label: 'REL', min: 0.05, max: 0.6, step: 0.01, unit: 's' },
    ],
  },
];

export function getInsertFxMeta(type: ModulizerInsertFxType): InsertFxMeta {
  return INSERT_FX_CATALOG.find((m) => m.type === type) ?? INSERT_FX_CATALOG[0];
}

export function createInsertFxUnit(type: ModulizerInsertFxType): ModulizerInsertFxUnit {
  const meta = getInsertFxMeta(type);
  return {
    type,
    enabled: true,
    params: { ...meta.defaultParams },
    ...(type === 'sidechainComp' ? { sidechainSourceTrack: 0 } : {}),
  };
}

export interface BuiltInsertFxNode {
  input: GainNode;
  output: GainNode;
  duckGain?: GainNode;
  sidechainSourceTrack?: number;
  sidechainAmount?: number;
  sidechainRelease?: number;
  dispose: () => void;
}

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 257;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = 1 + amount * 18;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

function makeCrushCurve(bits: number): Float32Array<ArrayBuffer> {
  const n = 257;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const levels = Math.pow(2, Math.max(2, Math.min(12, Math.round(bits))));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.round(x * levels) / levels;
  }
  return curve;
}

export function buildInsertFxNode(
  ctx: AudioContext,
  unit: ModulizerInsertFxUnit
): BuiltInsertFxNode {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const nodesToDisconnect: AudioNode[] = [input, output];
  const oscsToStop: OscillatorNode[] = [];

  const dispose = () => {
    oscsToStop.forEach((o) => {
      try {
        o.stop();
      } catch {
        // Ignore
      }
      try {
        o.disconnect();
      } catch {
        // Ignore
      }
    });
    nodesToDisconnect.forEach((n) => {
      try {
        n.disconnect();
      } catch {
        // Ignore
      }
    });
  };

  if (!unit.enabled) {
    input.connect(output);
    return { input, output, dispose };
  }

  const p = unit.params;

  if (unit.type === 'drive' || unit.type === 'bitcrusher') {
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.oversample = unit.type === 'drive' ? '2x' : 'none';
    shaper.curve =
      unit.type === 'drive'
        ? makeDriveCurve(p.amount ?? 0.45)
        : makeCrushCurve(p.bits ?? 6);
    const mix = Math.max(0, Math.min(1, p.mix ?? 0.7));
    dry.gain.value = 1 - mix * 0.6;
    wet.gain.value = mix;

    input.connect(dry);
    dry.connect(output);
    input.connect(shaper);
    shaper.connect(wet);
    wet.connect(output);
    nodesToDisconnect.push(dry, wet, shaper);
    return { input, output, dispose };
  }

  if (unit.type === 'multimodeFilter') {
    const filter = ctx.createBiquadFilter();
    const modeIdx = Math.round(p.mode ?? 0);
    filter.type = modeIdx === 1 ? 'bandpass' : modeIdx === 2 ? 'highpass' : 'lowpass';
    filter.frequency.value = Math.max(80, Math.min(18000, p.cutoff ?? 2400));
    filter.Q.value = Math.max(0.5, Math.min(18, p.resonance ?? 2.2));
    input.connect(filter);
    filter.connect(output);
    nodesToDisconnect.push(filter);
    return { input, output, dispose };
  }

  if (unit.type === 'chorusTape' || unit.type === 'flanger') {
    const isFlanger = unit.type === 'flanger';
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const delay = ctx.createDelay(0.1);
    delay.delayTime.value = isFlanger ? 0.004 : 0.018;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = p.rate ?? (isFlanger ? 0.35 : 1.1);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = isFlanger ? 0.0028 : 0.006 * (p.depth ?? 0.5);

    const mix = Math.max(0, Math.min(1, p.mix ?? 0.45));
    dry.gain.value = 1;
    wet.gain.value = mix;

    input.connect(dry);
    dry.connect(output);
    input.connect(delay);
    delay.connect(wet);
    wet.connect(output);

    if (isFlanger) {
      const fb = ctx.createGain();
      fb.gain.value = Math.max(0, Math.min(0.9, p.feedback ?? 0.55));
      delay.connect(fb);
      fb.connect(delay);
      nodesToDisconnect.push(fb);
    }

    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    lfo.start();
    oscsToStop.push(lfo);
    nodesToDisconnect.push(dry, wet, delay, lfoGain);
    return { input, output, dispose };
  }

  if (unit.type === 'phaser') {
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const ap1 = ctx.createBiquadFilter();
    const ap2 = ctx.createBiquadFilter();
    ap1.type = 'allpass';
    ap2.type = 'allpass';
    const baseFreq = p.freq ?? 900;
    ap1.frequency.value = baseFreq;
    ap2.frequency.value = baseFreq * 1.4;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = p.rate ?? 0.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = baseFreq * 0.6;
    lfo.connect(lfoGain);
    lfoGain.connect(ap1.frequency);
    lfoGain.connect(ap2.frequency);
    lfo.start();

    const mix = Math.max(0, Math.min(1, p.mix ?? 0.5));
    dry.gain.value = 1;
    wet.gain.value = mix;

    input.connect(dry);
    dry.connect(output);
    input.connect(ap1);
    ap1.connect(ap2);
    ap2.connect(wet);
    wet.connect(output);

    oscsToStop.push(lfo);
    nodesToDisconnect.push(dry, wet, ap1, ap2, lfoGain);
    return { input, output, dispose };
  }

  if (unit.type === 'tapeEcho' || unit.type === 'pingPongDelay') {
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const mix = Math.max(0, Math.min(1, p.mix ?? 0.35));
    const time = Math.max(0.04, Math.min(1.2, p.time ?? 0.28));
    const fbAmt = Math.max(0, Math.min(0.88, p.feedback ?? 0.42));
    dry.gain.value = 1;
    wet.gain.value = mix;

    input.connect(dry);
    dry.connect(output);

    if (unit.type === 'tapeEcho') {
      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = time;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2900;
      const fb = ctx.createGain();
      fb.gain.value = fbAmt;
      input.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(wet);
      wet.connect(output);
      nodesToDisconnect.push(dry, wet, delay, lp, fb);
    } else {
      const delayL = ctx.createDelay(1.5);
      const delayR = ctx.createDelay(1.5);
      delayL.delayTime.value = time;
      delayR.delayTime.value = time * 1.5;
      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = fbAmt;
      fbR.gain.value = fbAmt;
      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.75;
      panR.pan.value = 0.75;
      input.connect(delayL);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);
      delayL.connect(panL);
      delayR.connect(panR);
      panL.connect(wet);
      panR.connect(wet);
      wet.connect(output);
      nodesToDisconnect.push(dry, wet, delayL, delayR, fbL, fbR, panL, panR);
    }
    return { input, output, dispose };
  }

  if (unit.type === 'sidechainComp') {
    const duckGain = ctx.createGain();
    duckGain.gain.value = 1;
    input.connect(duckGain);
    duckGain.connect(output);
    nodesToDisconnect.push(duckGain);
    return {
      input,
      output,
      duckGain,
      sidechainSourceTrack: unit.sidechainSourceTrack ?? 0,
      sidechainAmount: Math.max(0, Math.min(1, p.amount ?? 0.72)),
      sidechainRelease: Math.max(0.05, Math.min(0.6, p.release ?? 0.18)),
      dispose,
    };
  }

  input.connect(output);
  return { input, output, dispose };
}
