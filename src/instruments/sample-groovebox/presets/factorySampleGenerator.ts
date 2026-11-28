/**
 * src/instruments/sample-groovebox/presets/factorySampleGenerator.ts
 *
 * Dual-Source Factory Sample & Kit Loader:
 * 1. Checks `public/presets/...` for static `.wav` files first (zero-config upgrade path).
 * 2. Deterministically synthesizes rich, normalized 44.1 kHz studio `AudioBuffer`s via
 *    `OfflineAudioContext` whenever static `.wav` files are not present—including
 *    multi-hit pre-sliced Breakbeat & Amen Jungle loops on Track 8!
 * 3. Provides Curated CC0 On-Demand Pack Catalog definitions.
 */

import type {
  StoredSampleBlobRecord,
  StoredSampleKitRecord,
} from '../../../core/sampleStorage';
import {
  encodeAudioBufferToWav16,
  TARGET_SAMPLE_RATE,
} from '../audio/sampleImportPipeline';
import {
  computeCompactPeaks,
  createEqualSlices,
} from '../audio/transientSlicer';
import type {
  ChokeGroup,
  OnDemandSamplePackItem,
  SampleCategoryTag,
  SampleEngineConfig,
  SampleKeyMappingMode,
  SamplePlaybackMode,
} from '../types';

export interface FactorySampleRecipe {
  sampleId: string;
  name: string;
  kitId: string;
  trackIndex: number;
  staticUrl?: string;
  durationSec: number;
  channels: 1 | 2;
  tags: SampleCategoryTag[];
  playbackMode: SamplePlaybackMode;
  keyMappingMode: SampleKeyMappingMode;
  rootNote: number;
  chokeGroup: ChokeGroup;
  defaultSlices?: number;
  synthKind:
    | '808-kick'
    | '808-snare'
    | '808-ch'
    | '808-oh'
    | '808-clap'
    | '808-cowbell'
    | '808-sub'
    | '808-fx-stab'
    | 'lofi-kick'
    | 'lofi-snare'
    | 'lofi-ch'
    | 'lofi-shaker'
    | 'lofi-snap'
    | 'lofi-bass'
    | 'lofi-rhodes-chord'
    | 'lofi-break-loop'
    | 'ukg-kick'
    | 'ukg-rim-snare'
    | 'ukg-skip-hat'
    | 'ukg-open-hat'
    | 'ukg-zap'
    | 'ukg-reese-bass'
    | 'ukg-pad-stab'
    | 'ukg-amen-loop'
    | 'dub-909-kick'
    | 'dub-909-clap'
    | 'dub-909-ch'
    | 'dub-909-oh'
    | 'dub-rim-echo'
    | 'dub-sub-roller'
    | 'dub-minor9-chord'
    | 'dub-siren-fx';
}

export interface FactoryKitDefinition {
  kitId: string;
  name: string;
  description: string;
  tags: SampleCategoryTag[];
  recipes: FactorySampleRecipe[];
}

export const FACTORY_KIT_DEFINITIONS: FactoryKitDefinition[] = [
  {
    kitId: 'factory-kit-808-classic',
    name: '808 Classic Kit',
    description: 'Punchy analog drum machine essentials with deep sub-bass and chord stab.',
    tags: ['Factory', 'Drums', 'Bass'],
    recipes: [
      { sampleId: 'factory-808-kick', name: '808 Boom Kick', kitId: 'factory-kit-808-classic', trackIndex: 0, staticUrl: '/presets/808-classic/01-kick.wav', durationSec: 0.72, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: '808-kick' },
      { sampleId: 'factory-808-snare', name: '808 Crispy Snare', kitId: 'factory-kit-808-classic', trackIndex: 1, staticUrl: '/presets/808-classic/02-snare.wav', durationSec: 0.34, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: '808-snare' },
      { sampleId: 'factory-808-ch', name: '808 Closed Hat', kitId: 'factory-kit-808-classic', trackIndex: 2, staticUrl: '/presets/808-classic/03-closed-hat.wav', durationSec: 0.09, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 1, synthKind: '808-ch' },
      { sampleId: 'factory-808-oh', name: '808 Open Hat', kitId: 'factory-kit-808-classic', trackIndex: 3, staticUrl: '/presets/808-classic/04-open-hat.wav', durationSec: 0.42, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 1, synthKind: '808-oh' },
      { sampleId: 'factory-808-clap', name: '808 Hand Clap', kitId: 'factory-kit-808-classic', trackIndex: 4, staticUrl: '/presets/808-classic/05-clap.wav', durationSec: 0.32, channels: 1, tags: ['Factory', 'Drums', 'Percussion'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: '808-clap' },
      { sampleId: 'factory-808-perc', name: '808 Cowbell', kitId: 'factory-kit-808-classic', trackIndex: 5, staticUrl: '/presets/808-classic/06-perc.wav', durationSec: 0.28, channels: 1, tags: ['Factory', 'Percussion'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: '808-cowbell' },
      { sampleId: 'factory-808-bass', name: '808 Sub Glide C', kitId: 'factory-kit-808-classic', trackIndex: 6, staticUrl: '/presets/808-classic/07-sub-bass.wav', durationSec: 1.35, channels: 1, tags: ['Factory', 'Bass'], playbackMode: 'gate', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 2, synthKind: '808-sub' },
      { sampleId: 'factory-808-fx', name: 'Electro Chord Stab', kitId: 'factory-kit-808-classic', trackIndex: 7, staticUrl: '/presets/808-classic/08-fx.wav', durationSec: 0.68, channels: 2, tags: ['Factory', 'Chord', 'FX'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: '808-fx-stab' },
    ],
  },
  {
    kitId: 'factory-kit-lofi-breaks',
    name: 'Lo-Fi Breaks & Chops',
    description: 'Dusty boom-bap drums, warm tape Rhodes chord, and a pre-sliced 8-hit breakbeat loop on Track 8.',
    tags: ['Factory', 'Drums', 'Loop', 'Chord'],
    recipes: [
      { sampleId: 'factory-lofi-kick', name: 'Dusty MPC Kick', kitId: 'factory-kit-lofi-breaks', trackIndex: 0, staticUrl: '/presets/lofi-breaks/01-kick.wav', durationSec: 0.42, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'lofi-kick' },
      { sampleId: 'factory-lofi-snare', name: 'Crunchy Vinyl Snare', kitId: 'factory-kit-lofi-breaks', trackIndex: 1, staticUrl: '/presets/lofi-breaks/02-snare.wav', durationSec: 0.29, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'lofi-snare' },
      { sampleId: 'factory-lofi-ch', name: 'Vinyl Closed Hat', kitId: 'factory-kit-lofi-breaks', trackIndex: 2, staticUrl: '/presets/lofi-breaks/03-closed-hat.wav', durationSec: 0.08, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 1, synthKind: 'lofi-ch' },
      { sampleId: 'factory-lofi-shaker', name: 'Tape Shaker', kitId: 'factory-kit-lofi-breaks', trackIndex: 3, staticUrl: '/presets/lofi-breaks/04-shaker.wav', durationSec: 0.16, channels: 1, tags: ['Factory', 'Percussion'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'lofi-shaker' },
      { sampleId: 'factory-lofi-snap', name: 'Foley Rim Snap', kitId: 'factory-kit-lofi-breaks', trackIndex: 4, staticUrl: '/presets/lofi-breaks/05-snap.wav', durationSec: 0.18, channels: 1, tags: ['Factory', 'Percussion'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'lofi-snap' },
      { sampleId: 'factory-lofi-bass', name: 'Warm Upright Bass', kitId: 'factory-kit-lofi-breaks', trackIndex: 5, staticUrl: '/presets/lofi-breaks/06-bass.wav', durationSec: 1.15, channels: 1, tags: ['Factory', 'Bass'], playbackMode: 'gate', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 2, synthKind: 'lofi-bass' },
      { sampleId: 'factory-lofi-chord', name: 'Tape Rhodes Min7', kitId: 'factory-kit-lofi-breaks', trackIndex: 6, staticUrl: '/presets/lofi-breaks/07-chord.wav', durationSec: 1.5, channels: 2, tags: ['Factory', 'Chord'], playbackMode: 'gate', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'lofi-rhodes-chord' },
      { sampleId: 'factory-lofi-break', name: 'Sliced Boom-Bap Break', kitId: 'factory-kit-lofi-breaks', trackIndex: 7, staticUrl: '/presets/lofi-breaks/08-breakbeat.wav', durationSec: 2.0, channels: 1, tags: ['Factory', 'Loop', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'slice', rootNote: 60, chokeGroup: 3, defaultSlices: 8, synthKind: 'lofi-break-loop' },
    ],
  },
  {
    kitId: 'factory-kit-ukg-jungle',
    name: 'UK Garage & Jungle',
    description: 'Skippy 2-step drums, heavy Reese bass, jungle pad stab, and a 16-slice Amen breakbeat loop.',
    tags: ['Factory', 'Drums', 'Bass', 'Loop'],
    recipes: [
      { sampleId: 'factory-ukg-kick', name: '2-Step Punch Kick', kitId: 'factory-kit-ukg-jungle', trackIndex: 0, durationSec: 0.36, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'ukg-kick' },
      { sampleId: 'factory-ukg-snare', name: 'Ghost Rim Snare', kitId: 'factory-kit-ukg-jungle', trackIndex: 1, durationSec: 0.24, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'ukg-rim-snare' },
      { sampleId: 'factory-ukg-ch', name: 'Skippy Hat', kitId: 'factory-kit-ukg-jungle', trackIndex: 2, durationSec: 0.065, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 1, synthKind: 'ukg-skip-hat' },
      { sampleId: 'factory-ukg-oh', name: '90s Ride Hat', kitId: 'factory-kit-ukg-jungle', trackIndex: 3, durationSec: 0.38, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 1, synthKind: 'ukg-open-hat' },
      { sampleId: 'factory-ukg-zap', name: 'Soundboy Laser Zap', kitId: 'factory-kit-ukg-jungle', trackIndex: 4, durationSec: 0.34, channels: 1, tags: ['Factory', 'FX'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'ukg-zap' },
      { sampleId: 'factory-ukg-reese', name: 'Detuned Reese Bass', kitId: 'factory-kit-ukg-jungle', trackIndex: 5, durationSec: 1.45, channels: 2, tags: ['Factory', 'Bass'], playbackMode: 'gate', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 2, synthKind: 'ukg-reese-bass' },
      { sampleId: 'factory-ukg-pad', name: 'Jungle Atmospheric Stab', kitId: 'factory-kit-ukg-jungle', trackIndex: 6, durationSec: 1.4, channels: 2, tags: ['Factory', 'Chord', 'Synth'], playbackMode: 'gate', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'ukg-pad-stab' },
      { sampleId: 'factory-ukg-amen', name: '16-Slice Jungle Break', kitId: 'factory-kit-ukg-jungle', trackIndex: 7, durationSec: 1.5, channels: 1, tags: ['Factory', 'Loop', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'slice', rootNote: 60, chokeGroup: 3, defaultSlices: 16, synthKind: 'ukg-amen-loop' },
    ],
  },
  {
    kitId: 'factory-kit-dub-chord-lab',
    name: 'Dub Techno & 909 Lab',
    description: 'Classic 909 percussion, deep sub roller, lush minor 9th dub chord, and dub siren FX.',
    tags: ['Factory', 'Drums', 'Chord', 'FX'],
    recipes: [
      { sampleId: 'factory-dub-kick', name: '909 Punch Kick', kitId: 'factory-kit-dub-chord-lab', trackIndex: 0, durationSec: 0.48, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'dub-909-kick' },
      { sampleId: 'factory-dub-clap', name: '909 Crisp Clap', kitId: 'factory-kit-dub-chord-lab', trackIndex: 1, durationSec: 0.31, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'dub-909-clap' },
      { sampleId: 'factory-dub-ch', name: '909 Tight Hat', kitId: 'factory-kit-dub-chord-lab', trackIndex: 2, durationSec: 0.075, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 1, synthKind: 'dub-909-ch' },
      { sampleId: 'factory-dub-oh', name: '909 Open Hat', kitId: 'factory-kit-dub-chord-lab', trackIndex: 3, durationSec: 0.44, channels: 1, tags: ['Factory', 'Drums'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 1, synthKind: 'dub-909-oh' },
      { sampleId: 'factory-dub-rim', name: 'Dub Rim Shot', kitId: 'factory-kit-dub-chord-lab', trackIndex: 4, durationSec: 0.22, channels: 1, tags: ['Factory', 'Percussion'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'dub-rim-echo' },
      { sampleId: 'factory-dub-sub', name: 'Deep Sub Roller', kitId: 'factory-kit-dub-chord-lab', trackIndex: 5, durationSec: 1.25, channels: 1, tags: ['Factory', 'Bass'], playbackMode: 'gate', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 2, synthKind: 'dub-sub-roller' },
      { sampleId: 'factory-dub-chord', name: 'Basic Channel Min9 Chord', kitId: 'factory-kit-dub-chord-lab', trackIndex: 6, durationSec: 1.4, channels: 2, tags: ['Factory', 'Chord', 'Synth'], playbackMode: 'gate', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'dub-minor9-chord' },
      { sampleId: 'factory-dub-siren', name: 'King Tubby Dub Siren', kitId: 'factory-kit-dub-chord-lab', trackIndex: 7, durationSec: 1.1, channels: 2, tags: ['Factory', 'FX'], playbackMode: 'oneshot', keyMappingMode: 'chromatic', rootNote: 60, chokeGroup: 0, synthKind: 'dub-siren-fx' },
    ],
  },
];

// Deterministic PRNG so procedurally baked factory samples have 100% consistent waveforms
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function synthesizeHitIntoArray(
  outL: Float32Array,
  outR: Float32Array | null,
  sr: number,
  kind: FactorySampleRecipe['synthKind'],
  seed: number
): void {
  const rng = mulberry32(seed);
  const len = outL.length;
  let phase1 = 0;
  let phase2 = 0;
  let phase3 = 0;
  let lpState = 0;
  let bpState = 0;

  const writeSample = (i: number, valL: number, valR?: number) => {
    outL[i] += valL;
    if (outR) outR[i] += valR ?? valL;
  };

  // Helper for synthesized multi-hit breakbeat loops!
  if (kind === 'lofi-break-loop' || kind === 'ukg-amen-loop') {
    const numHits = kind === 'ukg-amen-loop' ? 16 : 8;
    const stepSamples = Math.floor(len / numHits);
    // Classic Amen / Boom-bap hit pattern: K=kick, S=snare, H=hat, G=ghost snare, O=open hat
    const pattern =
      kind === 'ukg-amen-loop'
        ? ['K', 'H', 'K', 'H', 'S', 'H', 'G', 'S', 'H', 'G', 'K', 'K', 'S', 'H', 'O', 'G']
        : ['K', 'H', 'S', 'H', 'K', 'K', 'S', 'O'];

    for (let step = 0; step < numHits; step++) {
      const hitType = pattern[step];
      const offset = step * stepSamples;
      const hitLen = Math.min(len - offset, Math.floor(stepSamples * 1.15));
      let p = 0;
      let lp = 0;
      for (let i = 0; i < hitLen; i++) {
        const t = i / sr;
        const n = rng() * 2 - 1;
        let s = 0;
        if (hitType === 'K') {
          const f = (kind === 'ukg-amen-loop' ? 68 : 56) + 135 * Math.exp(-t * 42);
          p += (f * Math.PI * 2) / sr;
          s = Math.sin(p) * Math.exp(-t * 9.5) + n * 0.18 * Math.exp(-t * 55);
        } else if (hitType === 'S' || hitType === 'G') {
          const amp = hitType === 'G' ? 0.45 : 0.95;
          const f = 195 + 95 * Math.exp(-t * 35);
          p += (f * Math.PI * 2) / sr;
          lp += 0.38 * (n - lp);
          s = amp * (Math.sin(p) * 0.48 * Math.exp(-t * 18) + (n - lp * 0.4) * 0.72 * Math.exp(-t * 14));
        } else if (hitType === 'O') {
          lp += 0.18 * (n - lp);
          s = (n - lp) * 0.55 * Math.exp(-t * 7.5);
        } else {
          lp += 0.15 * (n - lp);
          s = (n - lp) * 0.42 * Math.exp(-t * 28);
        }
        // Dusty vinyl saturation
        s = Math.tanh(s * 1.65);
        writeSample(offset + i, s);
      }
    }
    return;
  }

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const noise = rng() * 2 - 1;
    let sL = 0;
    let sR = 0;

    switch (kind) {
      case '808-kick': {
        const freq = 46 + 150 * Math.exp(-t * 44);
        phase1 += (freq * Math.PI * 2) / sr;
        const body = Math.sin(phase1) * Math.exp(-t * 4.2);
        const click = noise * 0.25 * Math.exp(-t * 120);
        sL = Math.tanh((body + click) * 1.45);
        sR = sL;
        break;
      }
      case 'lofi-kick':
      case 'ukg-kick':
      case 'dub-909-kick': {
        const baseF = kind === 'dub-909-kick' ? 52 : kind === 'ukg-kick' ? 58 : 50;
        const sweep = kind === 'dub-909-kick' ? 185 : 130;
        const freq = baseF + sweep * Math.exp(-t * 50);
        phase1 += (freq * Math.PI * 2) / sr;
        const env = Math.exp(-t * (kind === 'ukg-kick' ? 9.5 : 7.2));
        const vinyl = kind === 'lofi-kick' ? noise * 0.025 * Math.exp(-t * 4) : 0;
        sL = Math.tanh((Math.sin(phase1) * env + noise * 0.22 * Math.exp(-t * 95) + vinyl) * 1.6);
        sR = sL;
        break;
      }
      case '808-snare':
      case 'lofi-snare':
      case 'ukg-rim-snare': {
        const f1 = kind === 'ukg-rim-snare' ? 340 : 185;
        const f2 = kind === 'ukg-rim-snare' ? 520 : 330;
        phase1 += ((f1 + 90 * Math.exp(-t * 45)) * Math.PI * 2) / sr;
        phase2 += (f2 * Math.PI * 2) / sr;
        const tone = (Math.sin(phase1) * 0.65 + Math.sin(phase2) * 0.35) * Math.exp(-t * 22);
        lpState += 0.32 * (noise - lpState);
        const crisp = (noise - lpState * 0.55) * Math.exp(-t * (kind === 'lofi-snare' ? 13 : 16));
        sL = Math.tanh((tone * 0.65 + crisp * 0.78) * 1.5);
        sR = sL;
        break;
      }
      case '808-clap':
      case 'dub-909-clap': {
        // Classic 4-microburst handclap envelope
        const burstEnv =
          t < 0.011
            ? Math.exp(-t * 160)
            : t < 0.022
              ? Math.exp(-(t - 0.011) * 160)
              : t < 0.033
                ? Math.exp(-(t - 0.022) * 160)
                : Math.exp(-(t - 0.033) * (kind === 'dub-909-clap' ? 14 : 17));
        lpState += 0.26 * (noise - lpState);
        bpState += 0.14 * (lpState - bpState);
        sL = Math.tanh((lpState - bpState) * burstEnv * 2.6);
        sR = sL;
        break;
      }
      case '808-ch':
      case '808-oh':
      case 'lofi-ch':
      case 'ukg-skip-hat':
      case 'ukg-open-hat':
      case 'dub-909-ch':
      case 'dub-909-oh': {
        const isOpen = kind.endsWith('oh') || kind === 'ukg-open-hat';
        // Metallic 6-square ratio cluster + high-passed noise
        const freqs = [263, 400, 421, 474, 587, 845];
        let metal = 0;
        for (let m = 0; m < freqs.length; m++) {
          metal += Math.sin(t * freqs[m] * Math.PI * 2 * 3.1) > 0 ? 0.16 : -0.16;
        }
        lpState += 0.18 * (noise - lpState);
        const hpNoise = noise - lpState;
        const decayRate = isOpen ? 7.2 : 42;
        sL = (metal * 0.45 + hpNoise * 0.65) * Math.exp(-t * decayRate);
        sR = sL;
        break;
      }
      case '808-cowbell': {
        phase1 += (540 * Math.PI * 2) / sr;
        phase2 += (800 * Math.PI * 2) / sr;
        const sq1 = Math.sin(phase1) > 0 ? 0.5 : -0.5;
        const sq2 = Math.sin(phase2) > 0 ? 0.5 : -0.5;
        lpState += 0.22 * (sq1 + sq2 - lpState);
        sL = lpState * Math.exp(-t * 14);
        sR = sL;
        break;
      }
      case 'lofi-shaker': {
        const swell = Math.sin(Math.min(1, t / 0.045) * (Math.PI / 2)) * Math.exp(-t * 22);
        lpState += 0.2 * (noise - lpState);
        sL = (noise - lpState) * swell * 0.85;
        sR = sL;
        break;
      }
      case 'lofi-snap':
      case 'dub-rim-echo': {
        phase1 += ((kind === 'dub-rim-echo' ? 460 : 920) * Math.PI * 2) / sr;
        const click = noise * Math.exp(-t * 140);
        const rim = Math.sin(phase1) * Math.exp(-t * 36);
        sL = Math.tanh((click * 0.8 + rim * 0.9) * 1.6);
        sR = sL;
        break;
      }
      case 'ukg-zap': {
        const f = 1400 * Math.exp(-t * 11) + 55;
        phase1 += (f * Math.PI * 2) / sr;
        sL = Math.tanh(Math.sin(phase1) * Math.exp(-t * 6.5) * 1.4);
        sR = sL;
        break;
      }
      case '808-sub':
      case 'lofi-bass':
      case 'dub-sub-roller': {
        // Tuned exactly to C2/C3 fundamental (65.406 Hz / 130.81 Hz) so Root Note C4 plays in-key!
        const baseC = 65.4064;
        const punch = kind === '808-sub' ? 48 * Math.exp(-t * 36) : 18 * Math.exp(-t * 45);
        phase1 += ((baseC + punch) * Math.PI * 2) / sr;
        phase2 += (baseC * 2 * Math.PI * 2) / sr;
        const harm = kind === 'lofi-bass' ? 0.35 * Math.exp(-t * 5) : 0.16;
        const env = Math.min(1, t / 0.004) * Math.exp(-t * 1.6);
        sL = Math.tanh((Math.sin(phase1) + Math.sin(phase2) * harm) * env * 1.35);
        sR = sL;
        break;
      }
      case 'ukg-reese-bass': {
        // Stereo detuned sawtooth Reese bass filtered at ~320 Hz (Root C2 = 65.406 Hz)
        const fCenter = 65.4064;
        phase1 = (phase1 + (fCenter * 0.992) / sr) % 1;
        phase2 = (phase2 + (fCenter * 1.008) / sr) % 1;
        phase3 = (phase3 + (fCenter * 0.5) / sr) % 1;
        const saw1 = phase1 * 2 - 1;
        const saw2 = phase2 * 2 - 1;
        const sub = Math.sin(phase3 * Math.PI * 2) * 0.65;
        const cutoffMod = 0.045 + 0.025 * Math.sin(t * Math.PI * 2 * 2.2);
        lpState += cutoffMod * (saw1 + saw2 * 0.8 - lpState);
        bpState += cutoffMod * (saw2 + saw1 * 0.8 - bpState);
        const env = Math.min(1, t / 0.012) * Math.exp(-t * 0.85);
        sL = Math.tanh((lpState + sub) * env * 1.4);
        sR = Math.tanh((bpState + sub) * env * 1.4);
        break;
      }
      case '808-fx-stab':
      case 'lofi-rhodes-chord':
      case 'ukg-pad-stab':
      case 'dub-minor9-chord': {
        // C Minor 9th / Minor 7th chord (C4, Eb4, G4, Bb4, D5) so chromatic transposition tracks Song Key!
        const chordSemis =
          kind === 'dub-minor9-chord'
            ? [0, 3, 7, 10, 14]
            : [0, 3, 7, 10];
        let sumL = 0;
        let sumR = 0;
        const wow = kind === 'lofi-rhodes-chord' ? Math.sin(t * 5.2 * Math.PI * 2) * 0.0025 : 0;
        for (let nIdx = 0; nIdx < chordSemis.length; nIdx++) {
          const f = 261.6256 * Math.pow(2, chordSemis[nIdx] / 12) * (1 + wow);
          const ph = t * f * Math.PI * 2;
          const voice =
            kind === 'lofi-rhodes-chord'
              ? Math.sin(ph + Math.sin(ph * 2) * 0.45 * Math.exp(-t * 8))
              : Math.sin(ph) * 0.65 + (((t * f) % 1) * 2 - 1) * 0.35;
          const pan = (nIdx / Math.max(1, chordSemis.length - 1)) * 0.6 - 0.3;
          sumL += voice * (0.5 - pan * 0.5);
          sumR += voice * (0.5 + pan * 0.5);
        }
        const decay = kind === '808-fx-stab' ? 4.8 : 1.9;
        const env = Math.min(1, t / 0.008) * Math.exp(-t * decay);
        const filtAlpha = kind === 'dub-minor9-chord' ? 0.06 + 0.28 * Math.exp(-t * 6.5) : 0.24;
        lpState += filtAlpha * (sumL - lpState);
        bpState += filtAlpha * (sumR - bpState);
        sL = Math.tanh(lpState * env * 0.9);
        sR = Math.tanh(bpState * env * 0.9);
        break;
      }
      case 'dub-siren-fx': {
        const lfo = Math.sin(t * Math.PI * 2 * 4.5) > 0 ? 1 : -1;
        const f = 580 + lfo * 165;
        phase1 += (f * Math.PI * 2) / sr;
        const env = Math.min(1, t / 0.01) * Math.exp(-t * 1.8);
        sL = Math.tanh(Math.sin(phase1) * env * 0.85);
        sR = Math.tanh(Math.sin(phase1 + 0.5) * env * 0.85);
        break;
      }
    }

    writeSample(i, sL, sR);
  }
}

/**
 * Generates (or loads from `/presets/...` if present) a normalized 44.1 kHz `AudioBuffer`
 * and `StoredSampleBlobRecord` for a factory recipe.
 */
export async function buildFactorySample(
  recipe: FactorySampleRecipe
): Promise<{ audioBuffer: AudioBuffer; record: StoredSampleBlobRecord }> {
  // 1. Optional static file upgrade check (only if staticUrl is configured & actually returns audio/wav)
  if (recipe.staticUrl && typeof fetch !== 'undefined') {
    try {
      const resp = await fetch(recipe.staticUrl, { method: 'GET' });
      const contentType = resp.headers.get('content-type') || '';
      if (resp.ok && contentType.includes('audio')) {
        const rawBytes = await resp.arrayBuffer();
        const offline = new OfflineAudioContext(
          recipe.channels,
          128,
          TARGET_SAMPLE_RATE
        );
        const decoded = await offline.decodeAudioData(rawBytes.slice(0));
        const { wavBytes, blob } = encodeAudioBufferToWav16(decoded);
        return {
          audioBuffer: decoded,
          record: {
            sampleId: recipe.sampleId,
            name: recipe.name,
            mimeType: 'audio/wav',
            sampleRate: decoded.sampleRate,
            channels: decoded.numberOfChannels,
            durationSec: Number(decoded.duration.toFixed(4)),
            sizeBytes: wavBytes.byteLength,
            tags: recipe.tags,
            isFactory: true,
            peaks: computeCompactPeaks(decoded, 96),
            createdAt: 0,
            blob,
          },
        };
      }
    } catch {
      // Gracefully fall back to procedural baker below
    }
  }

  // 2. Deterministic studio sample synthesis @ 44.1 kHz
  const length = Math.max(64, Math.round(recipe.durationSec * TARGET_SAMPLE_RATE));
  const offline = new OfflineAudioContext(
    recipe.channels,
    length,
    TARGET_SAMPLE_RATE
  );
  const buffer = offline.createBuffer(recipe.channels, length, TARGET_SAMPLE_RATE);
  const outL = buffer.getChannelData(0);
  const outR = recipe.channels === 2 ? buffer.getChannelData(1) : null;

  let seed = 2166136261;
  for (let i = 0; i < recipe.sampleId.length; i++) {
    seed ^= recipe.sampleId.charCodeAt(i);
    seed = Math.imul(seed, 16777619) >>> 0;
  }

  synthesizeHitIntoArray(outL, outR, TARGET_SAMPLE_RATE, recipe.synthKind, seed);

  // Peak-normalize to -0.6 dBFS
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak > 0.001) {
    const scale = 0.93 / peak;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const ch = buffer.getChannelData(c);
      for (let i = 0; i < ch.length; i++) {
        ch[i] *= scale;
      }
    }
  }
  // Smooth 3ms fade-out at buffer tail to guarantee zero clicks
  const fadeSamples = Math.min(Math.floor(length * 0.2), Math.round(0.003 * TARGET_SAMPLE_RATE));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = 0; i < fadeSamples; i++) {
      ch[length - 1 - i] *= i / fadeSamples;
    }
  }

  const { wavBytes, blob } = encodeAudioBufferToWav16(buffer);
  return {
    audioBuffer: buffer,
    record: {
      sampleId: recipe.sampleId,
      name: recipe.name,
      mimeType: 'audio/wav',
      sampleRate: TARGET_SAMPLE_RATE,
      channels: recipe.channels,
      durationSec: Number(buffer.duration.toFixed(4)),
      sizeBytes: wavBytes.byteLength,
      tags: recipe.tags,
      isFactory: true,
      peaks: computeCompactPeaks(buffer, 96),
      createdAt: 0,
      blob,
    },
  };
}

/**
 * Builds a default `SampleEngineConfig` for a given `FactorySampleRecipe` and optional `AudioBuffer`.
 */
export function buildSampleConfigFromRecipe(
  recipe: FactorySampleRecipe,
  audioBuffer?: AudioBuffer | null
): SampleEngineConfig {
  const dur = audioBuffer ? audioBuffer.duration : recipe.durationSec;
  const slices = recipe.defaultSlices
    ? createEqualSlices(audioBuffer ?? null, 0, dur, recipe.defaultSlices, true)
    : [];

  return {
    sampleId: recipe.sampleId,
    sampleName: recipe.name,
    gainDb: 0,
    playbackMode: recipe.playbackMode,
    keyMappingMode: recipe.keyMappingMode,
    rootNote: recipe.rootNote,
    polyVoices: recipe.playbackMode === 'gate' ? 4 : 2,
    chokeGroup: recipe.chokeGroup,
    reverse: false,
    zeroCrossSnap: true,
    trimStartSec: 0,
    trimEndSec: Number(dur.toFixed(4)),
    loopStartSec: 0,
    loopEndSec: Number(dur.toFixed(4)),
    loopCrossfadeMs: 8,
    slices,
    pitch: {
      coarseSemis: 0,
      fineCents: 0,
      glideTimeMs: recipe.tags.includes('Bass') ? 45 : 0,
      pitchEnvSemis: 0,
      keyTrack: recipe.keyMappingMode === 'chromatic',
    },
    filter: {
      type: 'lp12',
      cutoff: 18500,
      resonance: 0.85,
      drive: 0.05,
      keyTrack: 0.25,
      envDepth: 0,
      velocityTimbre: 0.25,
    },
    ampEnv: {
      attack: 0.002,
      decay: recipe.playbackMode === 'gate' ? 0.65 : Math.max(0.12, dur),
      sustain: recipe.playbackMode === 'gate' ? 0.78 : 1.0,
      release: recipe.playbackMode === 'gate' ? 0.18 : 0.08,
    },
    filterEnv: {
      attack: 0.005,
      decay: 0.28,
      sustain: 0.2,
      release: 0.15,
    },
    lfo1: {
      wave: 'sine',
      sync: true,
      rateHz: 2.0,
      rateDiv: '1/8',
      fadeIn: 0,
      retrigger: false,
    },
    lfo2: {
      wave: 'triangle',
      sync: true,
      rateHz: 0.5,
      rateDiv: '1/4',
      fadeIn: 0,
      retrigger: false,
    },
    modMatrix: Array.from({ length: 8 }, (_, idx) => ({
      id: idx,
      enabled: false,
      source: idx % 2 === 0 ? 'lfo1' : 'velocity',
      curve: 'linear',
      depth: 0,
      destination: idx === 0 ? 'cutoff' : idx === 1 ? 'pitch' : 'pan',
    })),
    beginnerMacros: {
      pitch: 0.5,
      brightness: 0.92,
      punch: 0.15,
      tail: 0.75,
      startTrim: 0,
      grit: 0.05,
    },
  };
}

/**
 * Builds the `StoredSampleKitRecord` metadata for all 4 built-in factory kits.
 */
export function buildFactoryKitRecords(
  bufferMap: Map<string, AudioBuffer>
): StoredSampleKitRecord<SampleEngineConfig>[] {
  return FACTORY_KIT_DEFINITIONS.map((kit) => ({
    kitId: kit.kitId,
    name: kit.name,
    description: kit.description,
    tags: kit.tags,
    isFactory: true,
    createdAt: 0,
    slots: kit.recipes.map((r) => ({
      trackIndex: r.trackIndex,
      sampleId: r.sampleId,
      sampleName: r.name,
      config: buildSampleConfigFromRecipe(r, bufferMap.get(r.sampleId)),
    })),
  }));
}

/**
 * Curated On-Demand CC0 Pack catalog (supports external `catalogUrl` JSON fetch via jsDelivr/CDN
 * plus built-in instant CC0 expansion packs).
 */
export const DEFAULT_CC0_ONLINE_PACKS: OnDemandSamplePackItem[] = [
  {
    packId: 'cc0-pack-analog-perc-vault',
    name: 'CC0 Analog Percussion & Breaks Expansion',
    author: 'Audio Studio CC0 Archive',
    license: 'CC0',
    description: 'Royalty-free CC0 electro toms, dub sirens, reese subs, and chopped breakbeats.',
    tags: ['Drums', 'Percussion', 'Loop', 'FX'],
    samples: FACTORY_KIT_DEFINITIONS[2].recipes.map((r) => ({
      sampleId: r.sampleId,
      name: r.name,
      role: r.tags[1] ?? 'Drums',
      trackIndex: r.trackIndex,
      url: r.staticUrl ?? '',
      tags: r.tags,
      playbackMode: r.playbackMode,
      keyMappingMode: r.keyMappingMode,
      chokeGroup: r.chokeGroup,
      defaultSlices: r.defaultSlices,
    })),
  },
  {
    packId: 'cc0-pack-dub-techno-chords',
    name: 'CC0 Dub Techno Chords & 909 Kit',
    author: 'Audio Studio CC0 Archive',
    license: 'CC0',
    description: 'Warm minor 9th dub stabs, 909 drums, and deep sub rollers.',
    tags: ['Chord', 'Drums', 'Bass'],
    samples: FACTORY_KIT_DEFINITIONS[3].recipes.map((r) => ({
      sampleId: r.sampleId,
      name: r.name,
      role: r.tags[1] ?? 'Chord',
      trackIndex: r.trackIndex,
      url: r.staticUrl ?? '',
      tags: r.tags,
      playbackMode: r.playbackMode,
      keyMappingMode: r.keyMappingMode,
      chokeGroup: r.chokeGroup,
      defaultSlices: r.defaultSlices,
    })),
  },
];

export async function fetchOnDemandCatalog(
  catalogUrl?: string
): Promise<OnDemandSamplePackItem[]> {
  if (catalogUrl && typeof fetch !== 'undefined') {
    try {
      const resp = await fetch(catalogUrl);
      if (resp.ok) {
        const json = (await resp.json()) as { packs?: OnDemandSamplePackItem[] };
        if (Array.isArray(json.packs) && json.packs.length > 0) {
          return [...json.packs, ...DEFAULT_CC0_ONLINE_PACKS];
        }
      }
    } catch {
      // Fallback to built-in CC0 catalog
    }
  }
  return DEFAULT_CC0_ONLINE_PACKS;
}
