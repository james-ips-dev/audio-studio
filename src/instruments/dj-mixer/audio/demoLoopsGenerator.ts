import { encodeWav16BitStereo } from '../../../shared-ui/WavExporter';
import { extractPeaksFromAudioBuffer } from './waveformUtils';

export interface DemoLoopSpec {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  bars: number;
}

export interface RenderedDemoLoop {
  blob: Blob;
  durationSec: number;
  overviewPeaks: number[];
  detailPeaks: number[];
}

export const DEMO_LOOP_SPECS: readonly DemoLoopSpec[] = [
  {
    id: 'demo-deep-break',
    title: 'Deep Break',
    artist: 'Studio Demo • 122',
    bpm: 122,
    bars: 8,
  },
  {
    id: 'demo-miami-electro',
    title: 'Miami Bass Electro',
    artist: 'Studio Demo • 126',
    bpm: 126,
    bars: 8,
  },
  {
    id: 'demo-classic-electro',
    title: 'Classic Electro Break',
    artist: 'Studio Demo • 128',
    bpm: 128,
    bars: 8,
  },
  {
    id: 'demo-acid-breakbeat',
    title: 'Acid Breakbeat',
    artist: 'Studio Demo • 130',
    bpm: 130,
    bars: 8,
  },
  {
    id: 'demo-broken-techno',
    title: 'Broken Techno',
    artist: 'Studio Demo • 134',
    bpm: 134,
    bars: 8,
  },
  {
    id: 'demo-electro-roller',
    title: 'Electro Roller',
    artist: 'Studio Demo • 138',
    bpm: 138,
    bars: 8,
  },
];

const SAMPLE_RATE = 44100;
const renderedCache = new Map<string, RenderedDemoLoop>();
const inFlightCache = new Map<string, Promise<RenderedDemoLoop>>();

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createNoiseBuffer(ctx: OfflineAudioContext, seconds: number = 1): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic LFSR-style noise so renders are reproducible across sessions
  let seed = 0x12345678;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function scheduleKick(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  gainAmt: number,
  pitchStart: number = 155,
  pitchEnd: number = 46,
  decay: number = 0.24
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitchStart, time);
  osc.frequency.exponentialRampToValueAtTime(pitchEnd, time + 0.055);
  osc.frequency.exponentialRampToValueAtTime(Math.max(28, pitchEnd * 0.78), time + decay);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(gainAmt, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + decay + 0.02);

  // Subtle click transient for punch
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = 'triangle';
  clickOsc.frequency.setValueAtTime(980, time);
  clickOsc.frequency.exponentialRampToValueAtTime(140, time + 0.015);
  clickGain.gain.setValueAtTime(gainAmt * 0.22, time);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);
  clickOsc.connect(clickGain);
  clickGain.connect(dest);
  clickOsc.start(time);
  clickOsc.stop(time + 0.025);
}

function scheduleSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  gainAmt: number,
  toneHz: number = 190,
  decay: number = 0.16,
  pan: number = 0
): void {
  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(pan, time);
  panner.connect(dest);

  // Noise burst
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(1250, time);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2800, time);
  bp.Q.setValueAtTime(0.7, time);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, time);
  nGain.gain.linearRampToValueAtTime(gainAmt * 0.72, time + 0.002);
  nGain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

  noise.connect(hp);
  hp.connect(bp);
  bp.connect(nGain);
  nGain.connect(panner);
  noise.start(time);
  noise.stop(time + decay + 0.02);

  // Body tone
  const osc = ctx.createOscillator();
  const oGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(toneHz * 1.4, time);
  osc.frequency.exponentialRampToValueAtTime(toneHz * 0.75, time + 0.06);
  oGain.gain.setValueAtTime(gainAmt * 0.45, time);
  oGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
  osc.connect(oGain);
  oGain.connect(panner);
  osc.start(time);
  osc.stop(time + 0.11);
}

function scheduleClap(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  gainAmt: number,
  pan: number = 0
): void {
  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(pan, time);
  panner.connect(dest);

  const offsets = [0, 0.011, 0.022];
  for (let i = 0; i < offsets.length; i++) {
    const t = time + offsets[i];
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, t);
    bp.Q.setValueAtTime(1.6, t);
    const g = ctx.createGain();
    const isLast = i === offsets.length - 1;
    const dec = isLast ? 0.18 : 0.025;
    g.gain.setValueAtTime(gainAmt * (isLast ? 0.65 : 0.45), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    src.connect(bp);
    bp.connect(g);
    g.connect(panner);
    src.start(t);
    src.stop(t + dec + 0.01);
  }
}

function scheduleHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  time: number,
  gainAmt: number,
  open: boolean,
  pan: number = 0
): void {
  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(pan, time);
  panner.connect(dest);

  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(open ? 6200 : 7600, time);
  const g = ctx.createGain();
  const dec = open ? 0.17 : 0.042;
  g.gain.setValueAtTime(gainAmt, time);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dec);

  src.connect(hp);
  hp.connect(g);
  g.connect(panner);
  src.start(time);
  src.stop(time + dec + 0.01);
}

function scheduleCowbell(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  gainAmt: number,
  pan: number = 0.25
): void {
  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(pan, time);
  panner.connect(dest);

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(760, time);
  bp.Q.setValueAtTime(2.6, time);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gainAmt, time);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'square';
  osc2.type = 'square';
  osc1.frequency.setValueAtTime(560, time);
  osc2.frequency.setValueAtTime(845, time);

  osc1.connect(bp);
  osc2.connect(bp);
  bp.connect(g);
  g.connect(panner);
  osc1.start(time);
  osc2.start(time);
  osc1.stop(time + 0.16);
  osc2.stop(time + 0.16);
}

function scheduleBassNote(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  duration: number,
  midi: number,
  gainAmt: number,
  type: OscillatorType,
  cutoffStart: number,
  cutoffEnd: number,
  q: number = 3.5
): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(midiToHz(midi), time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(q, time);
  filter.frequency.setValueAtTime(cutoffStart, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(70, cutoffEnd), time + duration * 0.9);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(gainAmt, time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

function scheduleChordStab(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  duration: number,
  midis: readonly number[],
  gainAmt: number,
  cutoff: number,
  pan: number = 0
): void {
  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(pan, time);
  panner.connect(dest);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.setValueAtTime(1.8, time);
  filter.frequency.setValueAtTime(cutoff * 1.9, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(220, cutoff * 0.55), time + duration);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(gainAmt / midis.length, time + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  filter.connect(gain);
  gain.connect(panner);

  for (let i = 0; i < midis.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = i % 2 === 0 ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(midiToHz(midis[i]), time);
    osc.detune.setValueAtTime((i - (midis.length - 1) / 2) * 7, time);
    osc.connect(filter);
    osc.start(time);
    osc.stop(time + duration + 0.03);
  }
}

function scheduleFmBlip(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  time: number,
  duration: number,
  midi: number,
  gainAmt: number,
  pan: number
): void {
  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(pan, time);
  panner.connect(dest);

  const carrier = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const amp = ctx.createGain();

  const freq = midiToHz(midi);
  carrier.type = 'sine';
  carrier.frequency.setValueAtTime(freq, time);
  mod.type = 'sine';
  mod.frequency.setValueAtTime(freq * 2, time);
  modGain.gain.setValueAtTime(freq * 1.6, time);
  modGain.gain.exponentialRampToValueAtTime(freq * 0.15, time + duration);

  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.linearRampToValueAtTime(gainAmt, time + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  carrier.connect(amp);
  amp.connect(panner);

  mod.start(time);
  carrier.start(time);
  mod.stop(time + duration + 0.02);
  carrier.stop(time + duration + 0.02);
}

function normalizeAudioBuffer(buffer: AudioBuffer, targetPeak: number = 0.89): void {
  let maxAbs = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  if (maxAbs < 1e-5) return;
  const gain = targetPeak / maxAbs;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      data[i] *= gain;
    }
  }
}

function schedulePatternForSpec(
  ctx: OfflineAudioContext,
  master: AudioNode,
  noiseBuf: AudioBuffer,
  spec: DemoLoopSpec
): void {
  const stepSec = 60 / spec.bpm / 4; // 16th note
  const totalSteps = spec.bars * 16;

  // Gentle soft-clipping bus compressor for glue
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.setValueAtTime(-10, 0);
  comp.knee.setValueAtTime(8, 0);
  comp.ratio.setValueAtTime(4, 0);
  comp.attack.setValueAtTime(0.005, 0);
  comp.release.setValueAtTime(0.12, 0);
  comp.connect(master);

  for (let s = 0; s < totalSteps; s++) {
    const bar = Math.floor(s / 16);
    const step = s % 16;
    const isPhraseEnd = bar === 3 || bar === 7;
    // Slight 16th swing on odd steps for groove
    const swing = step % 2 === 1 ? stepSec * 0.08 : 0;
    const t = s * stepSec + swing;

    switch (spec.id) {
      case 'demo-deep-break': {
        // Syncopated breakbeat with warm sub & minor 7th stabs
        if (step === 0 || step === 6 || step === 10 || (bar % 2 === 1 && step === 15)) {
          scheduleKick(ctx, comp, t, 0.92, 130, 44, 0.28);
        }
        if (step === 4 || step === 12) {
          scheduleSnare(ctx, comp, noiseBuf, t, 0.62, 185, 0.16, 0.03);
        } else if (step === 7 || step === 9 || (isPhraseEnd && step === 14)) {
          scheduleSnare(ctx, comp, noiseBuf, t, 0.22, 220, 0.08, -0.1);
        }
        if (step % 2 === 0) {
          scheduleHat(ctx, comp, noiseBuf, t, step === 2 || step === 14 ? 0.24 : 0.13, step === 14, step % 4 === 0 ? -0.18 : 0.22);
        }
        if (step === 0 || step === 10) {
          const root = bar % 4 < 2 ? 33 : bar % 4 === 2 ? 36 : 31; // A1, C2, G1
          scheduleBassNote(ctx, comp, t, stepSec * (step === 0 ? 5.2 : 3.5), root, 0.45, 'sine', 280, 120, 1.4);
        }
        if (step === 0 && bar % 2 === 0) {
          const chord = bar < 4 ? [57, 60, 64, 67] : [55, 58, 62, 65];
          scheduleChordStab(ctx, comp, t, stepSec * 5.5, chord, 0.24, 900, bar % 4 === 0 ? -0.25 : 0.25);
        } else if (step === 10 && bar % 2 === 1) {
          const chord = bar < 4 ? [57, 60, 64, 67] : [53, 57, 60, 64];
          scheduleChordStab(ctx, comp, t, stepSec * 3.0, chord, 0.18, 1200, 0.22);
        }
        break;
      }

      case 'demo-miami-electro': {
        // Classic boom-bap 808 electro break + cowbell
        if (step === 0 || step === 3 || step === 10 || (bar % 2 === 1 && step === 6)) {
          scheduleKick(ctx, comp, t, 0.96, 175, 40, 0.38);
        }
        if (step === 4 || step === 12) {
          scheduleClap(ctx, comp, noiseBuf, t, 0.65, 0.05);
          scheduleSnare(ctx, comp, noiseBuf, t, 0.4, 210, 0.13, -0.05);
        }
        if (step % 2 === 0 || (isPhraseEnd && step >= 12)) {
          scheduleHat(ctx, comp, noiseBuf, t, step === 2 || step === 10 ? 0.26 : 0.16, step === 10, step % 4 === 0 ? 0.24 : -0.24);
        }
        if (step === 0 || step === 3 || step === 6 || step === 9 || step === 11 || step === 14) {
          scheduleCowbell(ctx, comp, t, step === 0 || step === 6 ? 0.14 : 0.1, 0.28);
        }
        const bassSeq = [36, null, null, 36, null, null, 39, null, null, null, 41, null, 36, null, 43, null];
        const bNote = bassSeq[step];
        if (bNote !== null) {
          scheduleBassNote(ctx, comp, t, stepSec * 1.8, bNote, 0.34, 'sawtooth', 950, 200, 2.5);
        }
        if (step === 12 && bar % 2 === 1) {
          scheduleChordStab(ctx, comp, t, stepSec * 2.2, [60, 63, 67], 0.2, 2200, -0.28);
        }
        break;
      }

      case 'demo-classic-electro': {
        // Signature Planet-Rock style electro break @ 128 BPM
        if (step === 0 || step === 6 || step === 10 || (isPhraseEnd && step === 14)) {
          scheduleKick(ctx, comp, t, 0.94, 165, 45, 0.28);
        }
        if (step === 4 || step === 12) {
          scheduleSnare(ctx, comp, noiseBuf, t, 0.68, 205, 0.17, 0);
        }
        if (step === 12 || (bar % 2 === 0 && step === 4)) {
          scheduleClap(ctx, comp, noiseBuf, t, 0.38, 0.08);
        }
        scheduleHat(ctx, comp, noiseBuf, t, step === 2 || step === 6 || step === 10 || step === 14 ? 0.22 : 0.12, step === 14, step % 2 === 0 ? -0.25 : 0.25);

        const electroBass = [38, null, 38, null, null, null, 41, null, 38, null, 45, null, null, 43, null, 41];
        const note = electroBass[step];
        if (note !== null) {
          scheduleBassNote(ctx, comp, t, stepSec * 1.5, note + (bar >= 4 ? 2 : 0), 0.36, 'square', 1400, 240, 3.0);
        }
        if (step % 4 === 0 && bar >= 2) {
          const arp = [62, 65, 69, 72][((s / 4) | 0) % 4] + (bar >= 6 ? 2 : 0);
          scheduleFmBlip(ctx, comp, t, stepSec * 1.4, arp, 0.18, (bar % 2 === 0 ? -1 : 1) * 0.3);
        }
        break;
      }

      case 'demo-acid-breakbeat': {
        // Amen-inspired breakbeat with resonant 303 acid line
        if (step === 0 || step === 2 || step === 10 || (bar % 2 === 1 && step === 11)) {
          scheduleKick(ctx, comp, t, 0.9, 155, 48, 0.22);
        }
        if (step === 4 || step === 12 || (isPhraseEnd && step === 15)) {
          scheduleSnare(ctx, comp, noiseBuf, t, 0.65, 215, 0.15, 0.05);
        } else if (step === 7 || step === 9 || step === 14) {
          scheduleSnare(ctx, comp, noiseBuf, t, 0.28, 250, 0.09, -0.14);
        }
        if (step % 2 === 0 || step === 15) {
          scheduleHat(ctx, comp, noiseBuf, t, step === 6 || step === 14 ? 0.24 : 0.14, step === 6, step % 4 === 0 ? -0.2 : 0.24);
        }
        const acidNotes = [33, 33, 45, 33, 36, 33, 43, 33, 33, 45, 40, 33, 36, 48, 33, 40];
        const cutoffSweep = 380 + 1800 * (0.5 + 0.5 * Math.sin((s / totalSteps) * Math.PI * 2));
        if (step !== 5 && step !== 13) {
          const accent = step === 0 || step === 2 || step === 9 || step === 14;
          scheduleBassNote(
            ctx,
            comp,
            t,
            stepSec * (accent ? 1.1 : 0.72),
            acidNotes[step],
            accent ? 0.4 : 0.26,
            'sawtooth',
            cutoffSweep * (accent ? 1.85 : 0.9),
            210,
            accent ? 8.5 : 5.5
          );
        }
        break;
      }

      case 'demo-broken-techno': {
        // Driving industrial/broken techno @ 134 BPM
        if (step === 0 || step === 3 || step === 8 || step === 11 || (isPhraseEnd && step === 14)) {
          scheduleKick(ctx, comp, t, 0.95, 180, 46, 0.24);
        }
        if (step === 4 || step === 12) {
          scheduleClap(ctx, comp, noiseBuf, t, 0.54, -0.05);
          scheduleSnare(ctx, comp, noiseBuf, t, 0.46, 170, 0.14, 0.05);
        }
        scheduleHat(ctx, comp, noiseBuf, t, step % 4 === 2 ? 0.28 : 0.13, step % 4 === 2, step % 2 === 0 ? 0.3 : -0.3);
        if (step === 6 || step === 14) {
          scheduleFmBlip(ctx, comp, t, stepSec * 1.2, bar % 2 === 0 ? 55 : 58, 0.24, step === 6 ? -0.35 : 0.35);
        }
        if (step === 0 || step === 6 || step === 10 || step === 13) {
          scheduleBassNote(ctx, comp, t, stepSec * 1.3, bar < 4 ? 31 : 34, 0.36, 'sawtooth', 620, 140, 4.0);
        }
        if (bar % 2 === 1 && (step === 2 || step === 10)) {
          scheduleChordStab(ctx, comp, t, stepSec * 1.8, [55, 58, 62], 0.22, 1300, 0.2);
        }
        break;
      }

      case 'demo-electro-roller': {
        // High-energy breakbeat roller @ 138 BPM
        if (step === 0 || step === 6 || step === 10 || (bar % 2 === 1 && step === 3)) {
          scheduleKick(ctx, comp, t, 0.92, 165, 50, 0.2);
        }
        if (step === 4 || step === 12 || (isPhraseEnd && (step === 14 || step === 15))) {
          scheduleSnare(ctx, comp, noiseBuf, t, isPhraseEnd && step >= 14 ? 0.44 : 0.66, 225, 0.14, 0);
        } else if (step === 7 || step === 9) {
          scheduleSnare(ctx, comp, noiseBuf, t, 0.22, 260, 0.07, 0.16);
        }
        scheduleHat(ctx, comp, noiseBuf, t, step % 2 === 0 ? 0.22 : 0.12, step === 10 || step === 14, step % 2 === 0 ? -0.22 : 0.26);

        const rollerNotes = [40, 40, 43, 40, 47, 45, 43, 40, 40, 43, 50, 47, 45, 43, 40, 38];
        scheduleBassNote(
          ctx,
          comp,
          t,
          stepSec * 0.85,
          rollerNotes[step] - 12,
          step % 2 === 0 ? 0.34 : 0.22,
          'sawtooth',
          1100 + (bar % 4) * 320,
          190,
          4.2
        );
        if (step % 2 === 1 && bar >= 2) {
          scheduleFmBlip(
            ctx,
            comp,
            t,
            stepSec * 0.9,
            rollerNotes[(step + bar) % rollerNotes.length] + 24,
            0.13,
            step % 4 === 1 ? -0.38 : 0.38
          );
        }
        break;
      }

      default:
        break;
    }
  }
}

export async function renderDemoLoop(specId: string): Promise<RenderedDemoLoop> {
  const cached = renderedCache.get(specId);
  if (cached) return cached;

  const existingPromise = inFlightCache.get(specId);
  if (existingPromise) return existingPromise;

  const spec = DEMO_LOOP_SPECS.find((item) => item.id === specId);
  if (!spec) {
    throw new Error(`Unknown demo loop spec: ${specId}`);
  }

  const task = (async () => {
    const beatSec = 60 / spec.bpm;
    const durationSec = spec.bars * 4 * beatSec;
    const totalFrames = Math.ceil(durationSec * SAMPLE_RATE);

    const ctx = new OfflineAudioContext(2, totalFrames, SAMPLE_RATE);
    const noiseBuf = createNoiseBuffer(ctx, 1.0);
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.85, 0);
    masterGain.connect(ctx.destination);

    schedulePatternForSpec(ctx, masterGain, noiseBuf, spec);

    const buffer = await ctx.startRendering();
    normalizeAudioBuffer(buffer, 0.89);

    const { overviewPeaks, detailPeaks } = extractPeaksFromAudioBuffer(buffer);
    const left = buffer.getChannelData(0);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
    const blob = encodeWav16BitStereo(left, right, SAMPLE_RATE);

    const result: RenderedDemoLoop = {
      blob,
      durationSec: buffer.duration,
      overviewPeaks,
      detailPeaks,
    };

    renderedCache.set(specId, result);
    inFlightCache.delete(specId);
    return result;
  })();

  inFlightCache.set(specId, task);
  return task;
}
