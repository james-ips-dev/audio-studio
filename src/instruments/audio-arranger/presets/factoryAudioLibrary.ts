/**
 * src/instruments/audio-arranger/presets/factoryAudioLibrary.ts
 *
 * Categorized Studio Factory Audio Library for AUDIO ARRANGER.
 * Deterministically synthesizes 38 categorized loops, one-shots, and stems
 * across 7 musical part categories (Drums, Percussion, Bass, Chords, Synth, Vocal, FX)
 * using OfflineAudioContext with zero external dependencies.
 */

import type { StoredSampleBlobRecord } from '../../../core/sampleStorage';
import { encodeAudioBufferToWav16Blob } from '../audio/arrangerImportPipeline';
import { computeCompactThumbnailPeaks } from '../audio/waveformPeaks';

export type FactoryAudioCategory =
  | 'Drums'
  | 'Percussion'
  | 'Bass'
  | 'Chords'
  | 'Synth'
  | 'Vocal'
  | 'FX';

export const FACTORY_AUDIO_CATEGORIES: readonly FactoryAudioCategory[] = [
  'Drums',
  'Percussion',
  'Bass',
  'Chords',
  'Synth',
  'Vocal',
  'FX',
] as const;

export interface FactoryAudioSpec {
  sampleId: string;
  name: string;
  category: FactoryAudioCategory;
  bars: number;
  bpm: number;
  tags: string[];
  color: string;
  synthType:
    | 'drum-pocket'
    | 'drum-lofi'
    | 'drum-909'
    | 'drum-trap'
    | 'drum-dnb'
    | 'drum-house'
    | 'perc-shaker'
    | 'perc-conga'
    | 'perc-industrial'
    | 'perc-disco'
    | 'perc-dubrim'
    | 'bass-sub'
    | 'bass-808'
    | 'bass-303'
    | 'bass-synthwave'
    | 'bass-funk'
    | 'bass-reese'
    | 'chords-velvet'
    | 'chords-lofi'
    | 'chords-house'
    | 'chords-dub'
    | 'chords-ambient'
    | 'chords-cinematic'
    | 'synth-arp'
    | 'synth-outrun'
    | 'synth-techno'
    | 'synth-bell'
    | 'synth-trapbell'
    | 'synth-neosoul'
    | 'vocal-choir'
    | 'vocal-soul'
    | 'vocal-airy'
    | 'vocal-vocoder'
    | 'fx-riser'
    | 'fx-impact'
    | 'fx-vinyl'
    | 'fx-downsweep'
    | 'fx-siren';
}

export const FACTORY_AUDIO_LIBRARY_SPECS: readonly FactoryAudioSpec[] = [
  // ── DRUMS (6) ────────────────────────────────────────────────────────────────
  {
    sampleId: 'factory-aa-drum-break-120',
    name: 'Studio Pocket Break (120 BPM)',
    category: 'Drums',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'Drums', 'Loop', 'Funk'],
    color: '#A855F7',
    synthType: 'drum-pocket',
  },
  {
    sampleId: 'factory-aa-lofi-drums-84',
    name: 'Lo-Fi Dusty Tape Beat (84 BPM)',
    category: 'Drums',
    bars: 2,
    bpm: 84,
    tags: ['Factory', 'Drums', 'Loop', 'Lo-Fi'],
    color: '#F59E0B',
    synthType: 'drum-lofi',
  },
  {
    sampleId: 'factory-aa-909-techno-132',
    name: '909 Warehouse Kick & Hat (132 BPM)',
    category: 'Drums',
    bars: 2,
    bpm: 132,
    tags: ['Factory', 'Drums', 'Loop', 'Techno'],
    color: '#EF4444',
    synthType: 'drum-909',
  },
  {
    sampleId: 'factory-aa-trap-drums-140',
    name: 'Trap 808 Crisp Kit (140 BPM)',
    category: 'Drums',
    bars: 2,
    bpm: 140,
    tags: ['Factory', 'Drums', 'Loop', 'Trap'],
    color: '#EC4899',
    synthType: 'drum-trap',
  },
  {
    sampleId: 'factory-aa-dnb-break-172',
    name: 'Liquid DnB Fast Break (172 BPM)',
    category: 'Drums',
    bars: 2,
    bpm: 172,
    tags: ['Factory', 'Drums', 'Loop', 'DnB'],
    color: '#06B6D4',
    synthType: 'drum-dnb',
  },
  {
    sampleId: 'factory-aa-house-drums-122',
    name: 'Deep House Four-on-Floor (122 BPM)',
    category: 'Drums',
    bars: 2,
    bpm: 122,
    tags: ['Factory', 'Drums', 'Loop', 'House'],
    color: '#8B5CF6',
    synthType: 'drum-house',
  },

  // ── PERCUSSION (5) ───────────────────────────────────────────────────────────
  {
    sampleId: 'factory-aa-top-perc-120',
    name: 'Crisp Shaker & Rim Top Loop (120 BPM)',
    category: 'Percussion',
    bars: 1,
    bpm: 120,
    tags: ['Factory', 'Percussion', 'Drums', 'Loop'],
    color: '#F59E0B',
    synthType: 'perc-shaker',
  },
  {
    sampleId: 'factory-aa-latin-conga-96',
    name: 'Sunset Conga & Dem-Bow Perc (96 BPM)',
    category: 'Percussion',
    bars: 2,
    bpm: 96,
    tags: ['Factory', 'Percussion', 'Loop', 'Reggaeton'],
    color: '#FB923C',
    synthType: 'perc-conga',
  },
  {
    sampleId: 'factory-aa-industrial-top-132',
    name: 'Metallic Industrial Top Loop (132 BPM)',
    category: 'Percussion',
    bars: 1,
    bpm: 132,
    tags: ['Factory', 'Percussion', 'Loop', 'Techno'],
    color: '#94A3B8',
    synthType: 'perc-industrial',
  },
  {
    sampleId: 'factory-aa-disco-perc-118',
    name: 'Nu-Disco Tambourine & Clap (118 BPM)',
    category: 'Percussion',
    bars: 1,
    bpm: 118,
    tags: ['Factory', 'Percussion', 'Loop', 'Disco'],
    color: '#FBBF24',
    synthType: 'perc-disco',
  },
  {
    sampleId: 'factory-aa-dub-rim-124',
    name: 'Dub Techno Rimshot & Delay (124 BPM)',
    category: 'Percussion',
    bars: 2,
    bpm: 124,
    tags: ['Factory', 'Percussion', 'Loop', 'Dub'],
    color: '#2DD4BF',
    synthType: 'perc-dubrim',
  },

  // ── BASS (6) ─────────────────────────────────────────────────────────────────
  {
    sampleId: 'factory-aa-sub-bass-120',
    name: 'Warm Sub & Pluck Bass (120 BPM)',
    category: 'Bass',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'Bass', 'Loop'],
    color: '#38BDF8',
    synthType: 'bass-sub',
  },
  {
    sampleId: 'factory-aa-808-glide-140',
    name: '808 Sub Glide Bass (140 BPM)',
    category: 'Bass',
    bars: 2,
    bpm: 140,
    tags: ['Factory', 'Bass', 'Loop', 'Trap'],
    color: '#F43F5E',
    synthType: 'bass-808',
  },
  {
    sampleId: 'factory-aa-acid-303-132',
    name: 'Acid 303 Squelch Bass (132 BPM)',
    category: 'Bass',
    bars: 2,
    bpm: 132,
    tags: ['Factory', 'Bass', 'Loop', 'Techno'],
    color: '#84CC16',
    synthType: 'bass-303',
  },
  {
    sampleId: 'factory-aa-synthwave-bass-110',
    name: 'Outrun Octave Synth Bass (110 BPM)',
    category: 'Bass',
    bars: 2,
    bpm: 110,
    tags: ['Factory', 'Bass', 'Loop', 'Synthwave'],
    color: '#E879F9',
    synthType: 'bass-synthwave',
  },
  {
    sampleId: 'factory-aa-funk-bass-118',
    name: 'Nu-Disco Slap & Pluck Bass (118 BPM)',
    category: 'Bass',
    bars: 2,
    bpm: 118,
    tags: ['Factory', 'Bass', 'Loop', 'Disco'],
    color: '#34D399',
    synthType: 'bass-funk',
  },
  {
    sampleId: 'factory-aa-reese-bass-172',
    name: 'Liquid Reese Sub Bass (172 BPM)',
    category: 'Bass',
    bars: 2,
    bpm: 172,
    tags: ['Factory', 'Bass', 'Loop', 'DnB'],
    color: '#0EA5E9',
    synthType: 'bass-reese',
  },

  // ── CHORDS (6) ───────────────────────────────────────────────────────────────
  {
    sampleId: 'factory-aa-velvet-chords-120',
    name: 'Velvet EP Progression Am9-F-C-G (120 BPM)',
    category: 'Chords',
    bars: 4,
    bpm: 120,
    tags: ['Factory', 'Chords', 'Chord', 'Loop'],
    color: '#10B981',
    synthType: 'chords-velvet',
  },
  {
    sampleId: 'factory-aa-lofi-rhodes-84',
    name: 'Lo-Fi Jazzy Rhodes Chords (84 BPM)',
    category: 'Chords',
    bars: 4,
    bpm: 84,
    tags: ['Factory', 'Chords', 'Chord', 'Loop', 'Lo-Fi'],
    color: '#FBBF24',
    synthType: 'chords-lofi',
  },
  {
    sampleId: 'factory-aa-house-stab-122',
    name: 'Deep House Minor7 Stabs (122 BPM)',
    category: 'Chords',
    bars: 2,
    bpm: 122,
    tags: ['Factory', 'Chords', 'Chord', 'Loop', 'House'],
    color: '#A78BFA',
    synthType: 'chords-house',
  },
  {
    sampleId: 'factory-aa-dub-chord-124',
    name: 'Berlin Dub Echo Chord (124 BPM)',
    category: 'Chords',
    bars: 2,
    bpm: 124,
    tags: ['Factory', 'Chords', 'Chord', 'Loop', 'Dub'],
    color: '#14B8A6',
    synthType: 'chords-dub',
  },
  {
    sampleId: 'factory-aa-ambient-pad-80',
    name: 'Orbital Lush Drone Pad (80 BPM)',
    category: 'Chords',
    bars: 4,
    bpm: 80,
    tags: ['Factory', 'Chords', 'Stem', 'Ambient'],
    color: '#6366F1',
    synthType: 'chords-ambient',
  },
  {
    sampleId: 'factory-aa-cinematic-brass-100',
    name: 'Horizon Cinematic Strings & Brass (100 BPM)',
    category: 'Chords',
    bars: 4,
    bpm: 100,
    tags: ['Factory', 'Chords', 'Stem', 'Cinematic'],
    color: '#F97316',
    synthType: 'chords-cinematic',
  },

  // ── SYNTH (6) ────────────────────────────────────────────────────────────────
  {
    sampleId: 'factory-aa-arp-motif-120',
    name: 'Neon Pluck Arp Motif (120 BPM)',
    category: 'Synth',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'Synth', 'Loop'],
    color: '#EC4899',
    synthType: 'synth-arp',
  },
  {
    sampleId: 'factory-aa-outrun-lead-110',
    name: 'Neon Outrun Saw Lead (110 BPM)',
    category: 'Synth',
    bars: 2,
    bpm: 110,
    tags: ['Factory', 'Synth', 'Loop', 'Synthwave'],
    color: '#F472B6',
    synthType: 'synth-outrun',
  },
  {
    sampleId: 'factory-aa-techno-seq-132',
    name: 'Hypnotic Modular Sequence (132 BPM)',
    category: 'Synth',
    bars: 2,
    bpm: 132,
    tags: ['Factory', 'Synth', 'Loop', 'Techno'],
    color: '#22D3EE',
    synthType: 'synth-techno',
  },
  {
    sampleId: 'factory-aa-disco-bell-118',
    name: 'Boogie FM Bell Riff (118 BPM)',
    category: 'Synth',
    bars: 2,
    bpm: 118,
    tags: ['Factory', 'Synth', 'Loop', 'Disco'],
    color: '#FCD34D',
    synthType: 'synth-bell',
  },
  {
    sampleId: 'factory-aa-trap-bell-140',
    name: 'Dark Trap Bell Melody (140 BPM)',
    category: 'Synth',
    bars: 2,
    bpm: 140,
    tags: ['Factory', 'Synth', 'Loop', 'Trap'],
    color: '#C084FC',
    synthType: 'synth-trapbell',
  },
  {
    sampleId: 'factory-aa-neosoul-lead-92',
    name: 'Velvet Neo-Soul Keys Lead (92 BPM)',
    category: 'Synth',
    bars: 2,
    bpm: 92,
    tags: ['Factory', 'Synth', 'Loop', 'Neo-Soul'],
    color: '#34D399',
    synthType: 'synth-neosoul',
  },

  // ── VOCAL (4) ────────────────────────────────────────────────────────────────
  {
    sampleId: 'factory-aa-choir-pad-100',
    name: 'Formant Choir Pad (100 BPM)',
    category: 'Vocal',
    bars: 4,
    bpm: 100,
    tags: ['Factory', 'Vocal', 'Stem', 'Cinematic'],
    color: '#F472B6',
    synthType: 'vocal-choir',
  },
  {
    sampleId: 'factory-aa-soul-vox-92',
    name: 'Chopped Soul Vox Phrase (92 BPM)',
    category: 'Vocal',
    bars: 2,
    bpm: 92,
    tags: ['Factory', 'Vocal', 'Loop', 'Neo-Soul'],
    color: '#FB7185',
    synthType: 'vocal-soul',
  },
  {
    sampleId: 'factory-aa-airy-vox-122',
    name: 'Breath & Airy Vox Texture (122 BPM)',
    category: 'Vocal',
    bars: 2,
    bpm: 122,
    tags: ['Factory', 'Vocal', 'Loop', 'House'],
    color: '#C4B5FD',
    synthType: 'vocal-airy',
  },
  {
    sampleId: 'factory-aa-vocoder-harm-110',
    name: 'Vocoder Harmony Chord (110 BPM)',
    category: 'Vocal',
    bars: 2,
    bpm: 110,
    tags: ['Factory', 'Vocal', 'Loop', 'Synthwave'],
    color: '#38BDF8',
    synthType: 'vocal-vocoder',
  },

  // ── FX (5) ───────────────────────────────────────────────────────────────────
  {
    sampleId: 'factory-aa-riser-fx-120',
    name: 'Filtered Air Riser Sweep (120 BPM)',
    category: 'FX',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'FX', 'One-Shot'],
    color: '#22D3EE',
    synthType: 'fx-riser',
  },
  {
    sampleId: 'factory-aa-sub-impact-100',
    name: 'Cinematic Sub Drop Impact (100 BPM)',
    category: 'FX',
    bars: 1,
    bpm: 100,
    tags: ['Factory', 'FX', 'One-Shot', 'Cinematic'],
    color: '#F97316',
    synthType: 'fx-impact',
  },
  {
    sampleId: 'factory-aa-vinyl-crackle-84',
    name: 'Lo-Fi Vinyl Crackle & Tape (84 BPM)',
    category: 'FX',
    bars: 2,
    bpm: 84,
    tags: ['Factory', 'FX', 'Loop', 'Lo-Fi'],
    color: '#D97706',
    synthType: 'fx-vinyl',
  },
  {
    sampleId: 'factory-aa-downsweep-fx-122',
    name: 'White Noise Downsweep (122 BPM)',
    category: 'FX',
    bars: 2,
    bpm: 122,
    tags: ['Factory', 'FX', 'One-Shot', 'House'],
    color: '#06B6D4',
    synthType: 'fx-downsweep',
  },
  {
    sampleId: 'factory-aa-dub-siren-124',
    name: 'Space Echo Dub Siren (124 BPM)',
    category: 'FX',
    bars: 1,
    bpm: 124,
    tags: ['Factory', 'FX', 'One-Shot', 'Dub'],
    color: '#10B981',
    synthType: 'fx-siren',
  },
];

// ── Synthesis Helpers ──────────────────────────────────────────────────────────

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeNoiseBuffer(ctx: BaseAudioContext, durationSec: number, seedInit = 0x12345678): AudioBuffer {
  const len = Math.max(64, Math.ceil(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = seedInit >>> 0;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function trigKick(
  ctx: OfflineAudioContext,
  t: number,
  gainVal = 0.85,
  startHz = 138,
  endHz = 44,
  decay = 0.24
): void {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(startHz, t);
  osc.frequency.exponentialRampToValueAtTime(endHz, t + 0.07);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + decay + 0.02);
}

function trigSnare(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  t: number,
  gainVal = 0.45,
  toneHz = 185,
  decay = 0.17
): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2200, t);
  bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainVal, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(t);
  src.stop(t + decay + 0.02);

  const body = ctx.createOscillator();
  const bg = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(toneHz, t);
  body.frequency.exponentialRampToValueAtTime(90, t + 0.08);
  bg.gain.setValueAtTime(gainVal * 0.7, t);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  body.connect(bg).connect(ctx.destination);
  body.start(t);
  body.stop(t + 0.13);
}

function trigHat(
  ctx: OfflineAudioContext,
  noiseBuf: AudioBuffer,
  t: number,
  gainVal = 0.18,
  decay = 0.045,
  hpHz = 7200
): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(hpHz, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainVal, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(hp).connect(g).connect(ctx.destination);
  src.start(t);
  src.stop(t + decay + 0.01);
}

function trigTone(
  ctx: OfflineAudioContext,
  t: number,
  dur: number,
  hz: number,
  type: OscillatorType,
  gainVal: number,
  cutoffHz = 3200,
  q = 1.0,
  attack = 0.008
): void {
  const osc = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(hz, t);
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(cutoffHz, t);
  lp.Q.value = q;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gainVal, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(lp).connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function trigChordProg(
  ctx: OfflineAudioContext,
  chords: readonly number[][],
  barSec: number,
  type: OscillatorType,
  cutoffHz: number,
  gainPerVoice: number,
  attack = 0.03
): void {
  chords.forEach((notes, barIdx) => {
    const start = barIdx * barSec;
    const dur = barSec * 0.94;
    for (const m of notes) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(midiToHz(m), start);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(cutoffHz, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(gainPerVoice, start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(lp).connect(g).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    }
  });
}

function renderSynth(
  ctx: OfflineAudioContext,
  spec: FactoryAudioSpec,
  durSec: number
): void {
  const stepSec = 60 / spec.bpm / 4; // 16th note
  const barSec = (60 / spec.bpm) * 4;
  const totalSteps = Math.round(durSec / stepSec);
  const noiseBuf = makeNoiseBuffer(ctx, Math.max(0.5, durSec));

  switch (spec.synthType) {
    // ── DRUMS ──
    case 'drum-pocket': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        const m = s % 16;
        if (m === 0 || m === 7 || m === 10) trigKick(ctx, t, 0.85);
        if (m === 4 || m === 12) trigSnare(ctx, noiseBuf, t, 0.45);
        if (m % 2 === 0) trigHat(ctx, noiseBuf, t, m % 4 === 0 ? 0.17 : 0.09);
      }
      break;
    }
    case 'drum-lofi': {
      for (let s = 0; s < totalSteps; s++) {
        const swing = s % 2 === 1 ? stepSec * 0.14 : 0;
        const t = s * stepSec + swing;
        const m = s % 16;
        if (m === 0 || m === 6 || m === 10) trigKick(ctx, t, 0.78, 105, 42, 0.28);
        if (m === 4 || m === 12) trigSnare(ctx, noiseBuf, t, 0.36, 160, 0.19);
        if (m % 2 === 0) trigHat(ctx, noiseBuf, t, 0.1, 0.04, 4800);
      }
      break;
    }
    case 'drum-909': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        const m = s % 16;
        if (m % 4 === 0) trigKick(ctx, t, 0.92, 165, 48, 0.22);
        if (m % 4 === 2) trigHat(ctx, noiseBuf, t, 0.24, 0.11, 6500);
        if (m % 4 === 1 || m % 4 === 3) trigHat(ctx, noiseBuf, t, 0.1, 0.035, 8500);
        if (m === 4 || m === 12) trigSnare(ctx, noiseBuf, t, 0.38, 210, 0.14);
      }
      break;
    }
    case 'drum-trap': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        const m = s % 16;
        if (m === 0 || m === 3 || m === 10) trigKick(ctx, t, 0.9, 150, 38, 0.28);
        if (m === 8) trigSnare(ctx, noiseBuf, t, 0.52, 220, 0.16);
        if (m === 14 || m === 15) trigHat(ctx, noiseBuf, t, 0.16, 0.025, 9000);
        else trigHat(ctx, noiseBuf, t, m % 2 === 0 ? 0.15 : 0.08, 0.03, 8500);
      }
      break;
    }
    case 'drum-dnb': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        const m = s % 16;
        if (m === 0 || m === 10) trigKick(ctx, t, 0.88, 155, 52, 0.18);
        if (m === 4 || m === 12) trigSnare(ctx, noiseBuf, t, 0.54, 230, 0.15);
        if (m === 7 || m === 9 || m === 15) trigSnare(ctx, noiseBuf, t, 0.22, 240, 0.08);
        trigHat(ctx, noiseBuf, t, m % 2 === 0 ? 0.16 : 0.09, 0.03, 8000);
      }
      break;
    }
    case 'drum-house': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        const m = s % 16;
        if (m % 4 === 0) trigKick(ctx, t, 0.88, 130, 46, 0.24);
        if (m === 4 || m === 12) trigSnare(ctx, noiseBuf, t, 0.35, 195, 0.14);
        if (m % 4 === 2) trigHat(ctx, noiseBuf, t, 0.22, 0.09, 7500);
      }
      break;
    }

    // ── PERCUSSION ──
    case 'perc-shaker': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        trigHat(ctx, noiseBuf, t, s % 2 === 0 ? 0.13 : 0.06, 0.03, 7600);
        if (s === 6 || s === 14) trigTone(ctx, t, 0.06, 860, 'triangle', 0.25, 4500, 1, 0.002);
      }
      break;
    }
    case 'perc-conga': {
      const pattern = [0, 3, 6, 8, 11, 14];
      for (let s = 0; s < totalSteps; s++) {
        const m = s % 16;
        if (pattern.includes(m)) {
          const t = s * stepSec;
          const hz = m % 6 === 0 ? 220 : 310;
          trigTone(ctx, t, 0.14, hz, 'sine', 0.38, 1800, 2.0, 0.003);
        }
        if (s % 4 === 2) trigHat(ctx, noiseBuf, s * stepSec, 0.08, 0.03, 6800);
      }
      break;
    }
    case 'perc-industrial': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        if (s % 2 === 1) trigHat(ctx, noiseBuf, t, 0.16, 0.045, 5500);
        if (s % 8 === 3 || s % 8 === 6) {
          trigTone(ctx, t, 0.09, 1240, 'square', 0.14, 3800, 3.5, 0.002);
        }
      }
      break;
    }
    case 'perc-disco': {
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        trigHat(ctx, noiseBuf, t, s % 4 === 2 ? 0.2 : 0.09, 0.05, 8200);
        if (s === 4 || s === 12) trigSnare(ctx, noiseBuf, t, 0.3, 280, 0.11);
      }
      break;
    }
    case 'perc-dubrim': {
      const hits = [3, 6, 11, 19, 22, 27];
      for (const h of hits) {
        if (h >= totalSteps) continue;
        const t = h * stepSec;
        trigTone(ctx, t, 0.07, 940, 'triangle', 0.3, 4200, 2, 0.002);
        trigTone(ctx, t + stepSec * 3, 0.07, 940, 'triangle', 0.14, 3200, 2, 0.002);
        trigTone(ctx, t + stepSec * 6, 0.07, 940, 'triangle', 0.06, 2400, 2, 0.002);
      }
      break;
    }

    // ── BASS ──
    case 'bass-sub': {
      const seq = [
        [0, 33, 3], [6, 33, 2], [8, 36, 4], [14, 38, 2],
        [16, 41, 3], [22, 41, 2], [24, 40, 4], [30, 38, 2],
      ];
      for (const [step, midi, len] of seq) {
        trigTone(ctx, step * stepSec, len * stepSec, midiToHz(midi), 'sawtooth', 0.45, 520, 2.2);
      }
      break;
    }
    case 'bass-808': {
      const seq = [
        [0, 36, 7], [10, 36, 5], [16, 39, 7], [26, 41, 6],
      ];
      for (const [step, midi, len] of seq) {
        const t = step * stepSec;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToHz(midi + 12), t);
        osc.frequency.exponentialRampToValueAtTime(midiToHz(midi), t + 0.045);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.68, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len * stepSec);
        osc.connect(g).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + len * stepSec + 0.02);
      }
      break;
    }
    case 'bass-303': {
      const notes = [36, 36, 48, 36, 39, 36, 43, 46];
      for (let s = 0; s < totalSteps; s++) {
        const t = s * stepSec;
        const midi = notes[s % notes.length];
        const cutoff = s % 3 === 0 ? 2200 : 950;
        trigTone(ctx, t, stepSec * 0.85, midiToHz(midi), 'sawtooth', 0.36, cutoff, 7.5, 0.003);
      }
      break;
    }
    case 'bass-synthwave': {
      const roots = [33, 33, 36, 38];
      for (let s = 0; s < totalSteps; s++) {
        const barIdx = Math.floor(s / 8) % roots.length;
        const midi = roots[barIdx] + (s % 2 === 1 ? 12 : 0);
        trigTone(ctx, s * stepSec, stepSec * 0.8, midiToHz(midi), 'sawtooth', 0.35, 1100, 2.0, 0.004);
      }
      break;
    }
    case 'bass-funk': {
      const seq = [
        [0, 38, 2], [3, 38, 1], [6, 41, 2], [8, 43, 2], [11, 45, 1], [14, 43, 2],
        [16, 38, 2], [19, 41, 1], [22, 43, 2], [24, 48, 2], [28, 45, 2], [30, 41, 2],
      ];
      for (const [step, midi, len] of seq) {
        trigTone(ctx, step * stepSec, len * stepSec, midiToHz(midi), 'sawtooth', 0.4, 1500, 3.0, 0.003);
      }
      break;
    }
    case 'bass-reese': {
      const roots = [36, 39, 41, 38];
      roots.forEach((midi, idx) => {
        const t = idx * (durSec / 4);
        const dur = durSec / 4 - 0.02;
        trigTone(ctx, t, dur, midiToHz(midi), 'sawtooth', 0.32, 620, 2.0, 0.03);
        trigTone(ctx, t, dur, midiToHz(midi) * 1.008, 'sawtooth', 0.32, 620, 2.0, 0.03);
      });
      break;
    }

    // ── CHORDS ──
    case 'chords-velvet':
      trigChordProg(ctx, [
        [57, 60, 64, 67, 71],
        [53, 57, 60, 64],
        [48, 55, 60, 64, 67],
        [55, 59, 62, 67],
      ], barSec, 'triangle', 1700, 0.14, 0.03);
      break;
    case 'chords-lofi':
      trigChordProg(ctx, [
        [53, 57, 60, 64],
        [55, 59, 62, 65],
        [52, 55, 59, 62],
        [57, 60, 64, 67],
      ], barSec, 'sine', 1100, 0.16, 0.04);
      break;
    case 'chords-house': {
      const hits = [0, 3, 6, 10, 14, 16, 19, 22, 26, 30];
      const chord = [57, 60, 64, 67];
      for (const h of hits) {
        if (h >= totalSteps) continue;
        const t = h * stepSec;
        for (const m of chord) {
          trigTone(ctx, t, stepSec * 1.6, midiToHz(m), 'sawtooth', 0.11, 1400, 1.5, 0.005);
        }
      }
      break;
    }
    case 'chords-dub': {
      const hits = [2, 18];
      const chord = [55, 58, 62, 65];
      for (const h of hits) {
        for (let echo = 0; echo < 4; echo++) {
          const t = (h + echo * 3) * stepSec;
          if (t >= durSec) continue;
          const gain = 0.14 * Math.pow(0.58, echo);
          const cutoff = 1800 * Math.pow(0.72, echo);
          for (const m of chord) {
            trigTone(ctx, t, stepSec * 1.8, midiToHz(m), 'sawtooth', gain, cutoff, 2.2, 0.006);
          }
        }
      }
      break;
    }
    case 'chords-ambient':
      trigChordProg(ctx, [
        [48, 55, 60, 67],
        [50, 57, 62, 69],
        [48, 55, 60, 67],
        [45, 52, 57, 64],
      ], barSec, 'sine', 950, 0.15, 0.35);
      break;
    case 'chords-cinematic':
      trigChordProg(ctx, [
        [45, 52, 57, 64],
        [41, 48, 53, 60],
        [48, 55, 60, 67],
        [43, 50, 55, 62],
      ], barSec, 'sawtooth', 1450, 0.1, 0.2);
      break;

    // ── SYNTH ──
    case 'synth-arp': {
      const notes = [69, 72, 76, 79, 76, 72, 69, 74];
      for (let s = 0; s < totalSteps; s++) {
        trigTone(ctx, s * stepSec, stepSec * 0.85, midiToHz(notes[s % notes.length]), 'sawtooth', 0.2, 2400, 1.5, 0.006);
      }
      break;
    }
    case 'synth-outrun': {
      const seq = [
        [0, 69, 4], [4, 72, 4], [8, 76, 6], [14, 74, 2],
        [16, 72, 4], [20, 71, 4], [24, 69, 8],
      ];
      for (const [step, midi, len] of seq) {
        trigTone(ctx, step * stepSec, len * stepSec, midiToHz(midi), 'sawtooth', 0.22, 2800, 2.0, 0.01);
      }
      break;
    }
    case 'synth-techno': {
      const notes = [60, 63, 67, 70, 63, 60, 67, 72];
      for (let s = 0; s < totalSteps; s++) {
        const accent = s % 3 === 0 ? 2800 : 1200;
        trigTone(ctx, s * stepSec, stepSec * 0.65, midiToHz(notes[s % notes.length]), 'square', 0.16, accent, 4.5, 0.003);
      }
      break;
    }
    case 'synth-bell': {
      const seq = [
        [0, 74, 3], [4, 77, 3], [8, 81, 4], [12, 79, 4],
        [16, 74, 3], [20, 77, 3], [24, 84, 4], [28, 81, 4],
      ];
      for (const [step, midi, len] of seq) {
        trigTone(ctx, step * stepSec, len * stepSec, midiToHz(midi), 'triangle', 0.24, 4200, 1.0, 0.003);
      }
      break;
    }
    case 'synth-trapbell': {
      const notes = [72, 75, 79, 75, 74, 72, 70, 72];
      for (let s = 0; s < totalSteps; s += 2) {
        trigTone(ctx, s * stepSec, stepSec * 1.9, midiToHz(notes[(s / 2) % notes.length]), 'sine', 0.26, 3600, 1.0, 0.004);
      }
      break;
    }
    case 'synth-neosoul': {
      const seq = [
        [0, 67, 4], [5, 71, 3], [8, 74, 4], [13, 72, 3],
        [16, 69, 4], [21, 72, 3], [24, 76, 6], [30, 74, 2],
      ];
      for (const [step, midi, len] of seq) {
        trigTone(ctx, step * stepSec, len * stepSec, midiToHz(midi), 'triangle', 0.24, 2200, 1.2, 0.015);
      }
      break;
    }

    // ── VOCAL ──
    case 'vocal-choir':
      trigChordProg(ctx, [
        [60, 64, 67],
        [57, 60, 64],
        [53, 57, 60],
        [55, 59, 62],
      ], barSec, 'sawtooth', 900, 0.12, 0.28);
      break;
    case 'vocal-soul': {
      const seq = [[0, 69, 3], [4, 72, 4], [10, 74, 3], [16, 72, 5], [24, 69, 6]];
      for (const [step, midi, len] of seq) {
        trigTone(ctx, step * stepSec, len * stepSec, midiToHz(midi), 'triangle', 0.26, 1250, 3.2, 0.02);
      }
      break;
    }
    case 'vocal-airy': {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, 0);
      bp.Q.value = 3.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.linearRampToValueAtTime(0.16, durSec * 0.25);
      g.gain.linearRampToValueAtTime(0.08, durSec * 0.75);
      g.gain.exponentialRampToValueAtTime(0.0001, durSec);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(0);
      src.stop(durSec);
      trigTone(ctx, 0, durSec, midiToHz(69), 'sine', 0.14, 1500, 1, 0.25);
      break;
    }
    case 'vocal-vocoder':
      trigChordProg(ctx, [
        [57, 64, 69, 72],
        [53, 60, 65, 69],
      ], durSec / 2, 'sawtooth', 1350, 0.1, 0.04);
      break;

    // ── FX ──
    case 'fx-riser': {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(220, 0);
      bp.frequency.exponentialRampToValueAtTime(6400, durSec);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.exponentialRampToValueAtTime(0.32, durSec * 0.92);
      g.gain.exponentialRampToValueAtTime(0.0001, durSec);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(0);
      src.stop(durSec);
      break;
    }
    case 'fx-impact': {
      trigKick(ctx, 0, 0.95, 110, 32, durSec * 0.9);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, 0);
      lp.frequency.exponentialRampToValueAtTime(180, durSec * 0.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.4, 0);
      g.gain.exponentialRampToValueAtTime(0.0001, durSec * 0.95);
      src.connect(lp).connect(g).connect(ctx.destination);
      src.start(0);
      src.stop(durSec);
      break;
    }
    case 'fx-vinyl': {
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.abs(data[i]) > 0.985 ? data[i] * 0.7 : data[i] * 0.04;
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, 0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.28, 0);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(0);
      src.stop(durSec);
      break;
    }
    case 'fx-downsweep': {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2.5;
      lp.frequency.setValueAtTime(6200, 0);
      lp.frequency.exponentialRampToValueAtTime(180, durSec * 0.95);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, 0);
      g.gain.exponentialRampToValueAtTime(0.0001, durSec);
      src.connect(lp).connect(g).connect(ctx.destination);
      src.start(0);
      src.stop(durSec);
      break;
    }
    case 'fx-siren': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, 0);
      osc.frequency.linearRampToValueAtTime(520, durSec * 0.45);
      osc.frequency.linearRampToValueAtTime(760, durSec * 0.9);
      g.gain.setValueAtTime(0.22, 0);
      g.gain.exponentialRampToValueAtTime(0.0001, durSec);
      osc.connect(g).connect(ctx.destination);
      osc.start(0);
      osc.stop(durSec);
      break;
    }
  }
}

export async function synthesizeFactoryAudioItem(spec: FactoryAudioSpec): Promise<{
  record: StoredSampleBlobRecord;
  audioBuffer: AudioBuffer;
}> {
  const sampleRate = 44100;
  const barSec = (60 / spec.bpm) * 4;
  const durationSec = barSec * spec.bars;
  const frameCount = Math.max(1024, Math.ceil(sampleRate * durationSec));
  const ctx = new OfflineAudioContext(1, frameCount, sampleRate);

  renderSynth(ctx, spec, durationSec);

  const audioBuffer = await ctx.startRendering();
  const { blob } = encodeAudioBufferToWav16Blob(audioBuffer);
  const peaks = computeCompactThumbnailPeaks(audioBuffer, 48);

  const record: StoredSampleBlobRecord = {
    sampleId: spec.sampleId,
    name: spec.name,
    mimeType: 'audio/wav',
    durationSec: audioBuffer.duration,
    sampleRate: audioBuffer.sampleRate,
    channels: audioBuffer.numberOfChannels,
    sizeBytes: blob.size,
    createdAt: Date.now(),
    tags: spec.tags,
    isFactory: true,
    peaks,
    blob,
  };

  return { record, audioBuffer };
}
