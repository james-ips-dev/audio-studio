/**
 * src/instruments/sample-groovebox/presets/factoryProjects.ts
 *
 * Groovebox-compatible music theory helpers, Euclidean generator, Answer-Me Co-Play,
 * Beginner 6-Macro mapper, and 4 curated 8-track Sampler Starter Projects.
 */

import type {
  InsertFxUnit,
  Pattern,
  PatternTrackSequence,
  SampleEngineConfig,
  SamplerGrooveboxProject,
  SamplerTrackConfig,
  StepData,
} from '../types';
import {
  buildSampleConfigFromRecipe,
  FACTORY_KIT_DEFINITIONS,
} from './factorySampleGenerator';

export interface TrackMetaSpec {
  index: number;
  name: string;
  icon: string;
  color: string;
  isDrum: boolean;
  defaultMidi: number;
}

export const TRACK_IDENTITIES: TrackMetaSpec[] = [
  { index: 0, name: 'KICK', icon: '🥁', color: '#F43F5E', isDrum: true, defaultMidi: 60 },
  { index: 1, name: 'SNARE', icon: '💥', color: '#FB923C', isDrum: true, defaultMidi: 60 },
  { index: 2, name: 'CL HAT', icon: '🥢', color: '#FACC15', isDrum: true, defaultMidi: 60 },
  { index: 3, name: 'OP HAT', icon: '✨', color: '#4ADE80', isDrum: true, defaultMidi: 60 },
  { index: 4, name: 'CLAP/PERC', icon: '👏', color: '#2DD4BF', isDrum: true, defaultMidi: 60 },
  { index: 5, name: '808/BASS', icon: '🔊', color: '#38BDF8', isDrum: false, defaultMidi: 60 },
  { index: 6, name: 'CHORD', icon: '🎹', color: '#A78BFA', isDrum: false, defaultMidi: 60 },
  { index: 7, name: 'CHOP/FX', icon: '✂️', color: '#F472B6', isDrum: false, defaultMidi: 48 },
];

export const ROOT_NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export const SCALE_DEFINITIONS: Record<string, number[]> = {
  'Minor Pentatonic': [0, 3, 5, 7, 10],
  'Natural Minor': [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Major: [0, 2, 4, 5, 7, 9, 11],
  'Major Pentatonic': [0, 2, 4, 7, 9],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const GROOVE_TEMPLATES: Record<string, { label: string; swing: number }> = {
  straight: { label: 'Straight 0%', swing: 0 },
  'mpc-54': { label: 'MPC Classic 54%', swing: 0.16 },
  'mpc-60': { label: 'MPC Boom-Bap 60%', swing: 0.38 },
  'ukg-shuffle': { label: '2-Step Garage 64%', swing: 0.52 },
  'sp1200-heavy': { label: 'SP-1200 Heavy 67%', swing: 0.65 },
};

export const PATTERN_BANK_IDS = [
  'A1', 'A2', 'A3', 'A4',
  'B1', 'B2', 'B3', 'B4',
  'C1', 'C2', 'C3', 'C4',
  'D1', 'D2', 'D3', 'D4',
];

export type NoteGravity = 'home' | 'color' | 'tension';

export function getNoteGravity(midiNote: number, rootNote: number): NoteGravity {
  const rel = (((midiNote - rootNote) % 12) + 12) % 12;
  if (rel === 0 || rel === 7) return 'home';
  if (rel === 3 || rel === 4 || rel === 9 || rel === 10) return 'color';
  return 'tension';
}

export function midiToNoteName(midiNote: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midiNote)));
  const pc = clamped % 12;
  const oct = Math.floor(clamped / 12) - 1;
  return `${ROOT_NOTE_NAMES[pc]}${oct}`;
}

export function midiToFreq(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

export function getScaleNotes(
  rootNote: number,
  scaleName: string,
  baseOctave: number = 4,
  count: number = 16
): number[] {
  const intervals =
    SCALE_DEFINITIONS[scaleName] ?? SCALE_DEFINITIONS['Natural Minor'];
  const baseMidi = (baseOctave + 1) * 12 + rootNote;
  const notes: number[] = [];
  let oct = 0;
  while (notes.length < count) {
    for (const iv of intervals) {
      notes.push(Math.min(108, Math.max(24, baseMidi + oct * 12 + iv)));
      if (notes.length >= count) break;
    }
    oct++;
  }
  return notes;
}

export function buildVoiceLedChord(
  degreeIndex: number,
  rootNote: number,
  scaleName: string,
  flavor: 'triad' | '7th' | '9th' | 'sus4' | 'spread' = '7th',
  voiceLeading: boolean = true
): number[] {
  const scale = getScaleNotes(rootNote, scaleName, 4, 24);
  const root = scale[degreeIndex % 7] ?? 60;
  const third = scale[(degreeIndex + 2) % 7] ?? root + 3;
  const fourth = scale[(degreeIndex + 3) % 7] ?? root + 5;
  const fifth = scale[(degreeIndex + 4) % 7] ?? root + 7;
  const seventh = scale[(degreeIndex + 6) % 7] ?? root + 10;
  const ninth = (scale[(degreeIndex + 1) % 7] ?? root + 2) + 12;

  let chord: number[];
  if (flavor === 'triad') chord = [root, third, fifth];
  else if (flavor === 'sus4') chord = [root, fourth, fifth];
  else if (flavor === '9th') chord = [root, third, seventh, ninth];
  else if (flavor === 'spread') chord = [root - 12, fifth, third + 12, seventh + 12];
  else chord = [root, third, fifth, seventh];

  if (voiceLeading) {
    chord = chord.map((n) => {
      let m = n;
      while (m > 74) m -= 12;
      while (m < 53) m += 12;
      return m;
    });
  }
  return Array.from(new Set(chord)).sort((a, b) => a - b);
}

export function computeEuclideanSteps(
  steps: number,
  pulses: number,
  rotation: number = 0
): boolean[] {
  const n = Math.max(1, Math.min(64, Math.round(steps)));
  const k = Math.max(0, Math.min(n, Math.round(pulses)));
  const raw: boolean[] = new Array(n).fill(false);
  if (k > 0) {
    for (let i = 0; i < n; i++) {
      if (((i * k) % n) < k) {
        raw[i] = true;
      }
    }
  }
  const rot = ((Math.round(rotation) % n) + n) % n;
  return raw.map((_, idx) => raw[(idx - rot + n) % n]);
}

export function createEmptyStep(defaultMidiNote: number = 60): StepData {
  return {
    active: false,
    notes: [
      {
        midiNote: defaultMidiNote,
        velocity: 0.85,
        durationSteps: 1,
        glide: false,
      },
    ],
    velocity: 0.85,
    microTiming: 0,
    ratchet: 1,
    ratchetCurve: 'flat',
    probability: 1.0,
    condition: 'ALWAYS',
    pLocks: {},
  };
}

export function applyBeginnerMacroToSample(
  prev: SampleEngineConfig,
  key: keyof SampleEngineConfig['beginnerMacros'],
  val: number
): SampleEngineConfig {
  const v = Math.max(0, Math.min(1, val));
  const nextMacros = { ...prev.beginnerMacros, [key]: v };

  if (key === 'pitch') {
    const semis = Math.round((v - 0.5) * 24);
    return {
      ...prev,
      beginnerMacros: nextMacros,
      pitch: { ...prev.pitch, coarseSemis: semis },
    };
  }
  if (key === 'brightness') {
    const cutoff = Math.round(60 * Math.pow(19000 / 60, v));
    return {
      ...prev,
      beginnerMacros: nextMacros,
      filter: { ...prev.filter, cutoff },
    };
  }
  if (key === 'punch') {
    return {
      ...prev,
      beginnerMacros: nextMacros,
      pitch: { ...prev.pitch, pitchEnvSemis: Math.round(v * 18) },
      filter: { ...prev.filter, envDepth: Number((v * 0.75).toFixed(2)) },
    };
  }
  if (key === 'tail') {
    const decay = Number((0.04 + Math.pow(v, 1.7) * 1.9).toFixed(3));
    const release = Number((0.02 + v * 0.65).toFixed(3));
    return {
      ...prev,
      beginnerMacros: nextMacros,
      ampEnv: { ...prev.ampEnv, decay, release },
    };
  }
  if (key === 'startTrim') {
    const maxEnd = prev.trimEndSec > 0.05 ? prev.trimEndSec : 1.0;
    const trimStartSec = Number((v * maxEnd * 0.82).toFixed(4));
    return {
      ...prev,
      beginnerMacros: nextMacros,
      trimStartSec,
    };
  }
  // grit
  return {
    ...prev,
    beginnerMacros: nextMacros,
    filter: { ...prev.filter, drive: Number((v * 0.9).toFixed(2)) },
  };
}

export function applyAnswerMeCoPlay(
  pattern: Pattern,
  targetTrackIndex: number,
  rootNote: number,
  scaleName: string
): Pattern {
  const kickSeq = pattern.tracks[0];
  const scale = getScaleNotes(rootNote, scaleName, 4, 8);
  const nextTracks = pattern.tracks.map((seq) => {
    if (seq.trackIndex !== targetTrackIndex) return seq;
    const isSliceTrack = targetTrackIndex === 7;
    const nextSteps = seq.steps.map((st, idx) => {
      const kickHit = kickSeq?.steps[idx]?.active ?? false;
      const offbeat = idx % 4 === 2 || idx % 4 === 3;
      const shouldFire = !kickHit && offbeat && (idx * 7 + targetTrackIndex * 3) % 5 < 3;
      if (!shouldFire) {
        return { ...st, active: false };
      }
      const midi = isSliceTrack
        ? 48 + (idx % 8) // Trigger slices 0..7!
        : scale[(idx + targetTrackIndex) % scale.length] ?? 60;
      return {
        ...st,
        active: true,
        velocity: idx % 2 === 1 ? 0.68 : 0.88,
        notes: [
          {
            midiNote: midi,
            velocity: idx % 2 === 1 ? 0.68 : 0.88,
            durationSteps: targetTrackIndex >= 5 && !isSliceTrack ? 2 : 1,
            glide: false,
          },
        ],
      };
    });
    return { ...seq, steps: nextSteps };
  });
  return { ...pattern, tracks: nextTracks };
}

function createDefaultInsertFx(trackIndex: number): InsertFxUnit[] {
  return [
    { type: 'drive', enabled: trackIndex === 0 || trackIndex === 5, params: { drive: 0.22, tone: 9500, mix: 0.4 } },
    { type: 'transientShaper', enabled: false, params: { attack: 0.35, sustain: 0 } },
    { type: 'bitcrusher', enabled: false, params: { bits: 12, downsample: 2, tone: 7500, mix: 0.45 } },
    { type: 'chorusTape', enabled: trackIndex === 6, params: { rate: 0.8, depth: 0.35, wow: 0.18, mix: 0.32 } },
    { type: 'eq4', enabled: false, params: { low: 0, high: 0 } },
    { type: 'sidechainComp', enabled: trackIndex === 5 || trackIndex === 6, params: { depth: 0.55, release: 0.18 }, sidechainSourceTrack: 0 },
    { type: 'phaser', enabled: false, params: { rate: 0.6, depth: 0.5, feedback: 0.35, mix: 0.4 } },
    { type: 'flanger', enabled: false, params: { rate: 0.45, depth: 0.5, feedback: 0.4, mix: 0.35 } },
    { type: 'multimodeFilter', enabled: false, params: { cutoff: 12000, resonance: 1.2, lfoDepth: 0, mode: 0 } },
    { type: 'tapeEcho', enabled: false, params: { time: 0.32, feedback: 0.42, tone: 3400, wow: 0.15, mix: 0.3 } },
    { type: 'pingPongDelay', enabled: false, params: { time: 0.25, feedback: 0.38, tone: 5200, mix: 0.28 } },
  ];
}

export interface StarterProjectSpec {
  id: string;
  name: string;
  kitId: string;
  bpm: number;
  grooveTemplate: string;
  swing: number;
  rootNote: number;
  scaleName: string;
  tagline: string;
}

export const STARTER_PROJECT_SPECS: StarterProjectSpec[] = [
  {
    id: 'lofi-chop-session',
    name: 'Lo-Fi Chop Session',
    kitId: 'factory-kit-lofi-breaks',
    bpm: 90,
    grooveTemplate: 'mpc-60',
    swing: 0.34,
    rootNote: 0, // C
    scaleName: 'Dorian',
    tagline: 'Dusty Rhodes chords & sliced boom-bap breakbeat',
  },
  {
    id: '808-electro-bounce',
    name: '808 Electro Bounce',
    kitId: 'factory-kit-808-classic',
    bpm: 124,
    grooveTemplate: 'mpc-54',
    swing: 0.16,
    rootNote: 5, // F
    scaleName: 'Minor Pentatonic',
    tagline: 'Classic 808 drums, gliding sub-bass & chord stabs',
  },
  {
    id: 'jungle-amen-roller',
    name: 'Jungle Amen Science',
    kitId: 'factory-kit-ukg-jungle',
    bpm: 164,
    grooveTemplate: 'straight',
    swing: 0,
    rootNote: 2, // D
    scaleName: 'Natural Minor',
    tagline: '16-slice chopped Amen break & detuned Reese sub',
  },
  {
    id: 'dub-chord-echoes',
    name: 'Dub Techno Echoes',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 118,
    grooveTemplate: 'mpc-54',
    swing: 0.14,
    rootNote: 7, // G
    scaleName: 'Natural Minor',
    tagline: '909 groove, hypnotic sub roller & dub delay chords',
  },
  // --- Hip Hop & Boom Bap ---
  {
    id: 'boom-bap-93',
    name: '93 Boom Bap',
    kitId: 'factory-kit-lofi-breaks',
    bpm: 91,
    grooveTemplate: 'mpc-60',
    swing: 0.36,
    rootNote: 5, // F
    scaleName: 'Natural Minor',
    tagline: 'Hard MPC60 swing, crack snare & dusty Rhodes chops',
  },
  {
    id: 'g-funk-west',
    name: 'West Coast G-Funk',
    kitId: 'factory-kit-808-classic',
    bpm: 96,
    grooveTemplate: 'mpc-60',
    swing: 0.3,
    rootNote: 7, // G
    scaleName: 'Minor Pentatonic',
    tagline: 'Laid-back 808 bounce, cowbell pocket & gliding sub',
  },
  {
    id: 'trap-808-anthem',
    name: 'Trap 808 Anthem',
    kitId: 'factory-kit-808-classic',
    bpm: 140,
    grooveTemplate: 'straight',
    swing: 0,
    rootNote: 1, // C#
    scaleName: 'Natural Minor',
    tagline: 'Half-time clap, ratcheting hi-hat rolls & 808 glides',
  },
  {
    id: 'jazz-hop-rhodes',
    name: 'Jazz-Hop Rhodes',
    kitId: 'factory-kit-lofi-breaks',
    bpm: 86,
    grooveTemplate: 'mpc-60',
    swing: 0.38,
    rootNote: 2, // D
    scaleName: 'Dorian',
    tagline: 'Dusty swung drums, walking sub & warm Rhodes voicings',
  },
  {
    id: 'nyc-subway-cypher',
    name: 'NYC Subway Cypher',
    kitId: 'factory-kit-lofi-breaks',
    bpm: 94,
    grooveTemplate: 'mpc-54',
    swing: 0.28,
    rootNote: 9, // A
    scaleName: 'Minor Pentatonic',
    tagline: 'Gritty sliced breakbeat & heavy boom-bap low end',
  },
  // --- Funk & Neo-Soul ---
  {
    id: 'parliament-p-funk',
    name: 'P-Funk Mothership',
    kitId: 'factory-kit-808-classic',
    bpm: 108,
    grooveTemplate: 'mpc-54',
    swing: 0.22,
    rootNote: 4, // E
    scaleName: 'Mixolydian',
    tagline: 'On-the-one kick, cowbell pocket & rubbery synth bass',
  },
  {
    id: 'slap-funk-pocket',
    name: '70s Funk Pocket',
    kitId: 'factory-kit-lofi-breaks',
    bpm: 104,
    grooveTemplate: 'mpc-60',
    swing: 0.26,
    rootNote: 7, // G
    scaleName: 'Dorian',
    tagline: 'Syncopated breakbeat pocket, ghost snares & funk stabs',
  },
  {
    id: 'neo-soul-pocket',
    name: 'Neo-Soul Dilla Swing',
    kitId: 'factory-kit-lofi-breaks',
    bpm: 82,
    grooveTemplate: 'mpc-60',
    swing: 0.42,
    rootNote: 3, // Eb
    scaleName: 'Major',
    tagline: 'Deep behind-the-beat swing, lush Rhodes & warm sub',
  },
  {
    id: 'electro-boogie-83',
    name: "Electro Boogie '83",
    kitId: 'factory-kit-808-classic',
    bpm: 114,
    grooveTemplate: 'mpc-54',
    swing: 0.18,
    rootNote: 10, // Bb
    scaleName: 'Minor Pentatonic',
    tagline: 'Crisp 808 claps, syncopated cowbell & boogie bassline',
  },
  // --- Dub & Reggae ---
  {
    id: 'roots-one-drop',
    name: 'Roots One-Drop',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 74,
    grooveTemplate: 'mpc-60',
    swing: 0.28,
    rootNote: 9, // A
    scaleName: 'Natural Minor',
    tagline: 'Classic reggae One-Drop on 3 with offbeat skank chords',
  },
  {
    id: 'king-tubby-steppers',
    name: 'King Tubby Steppers',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 136,
    grooveTemplate: 'mpc-54',
    swing: 0.16,
    rootNote: 7, // G
    scaleName: 'Natural Minor',
    tagline: 'Driving four-on-the-floor steppers, rim echoes & siren',
  },
  {
    id: 'rockers-dub-plate',
    name: 'Rockers Dub Plate',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 78,
    grooveTemplate: 'mpc-60',
    swing: 0.24,
    rootNote: 2, // D
    scaleName: 'Natural Minor',
    tagline: 'Syncopated rockers groove, deep sub drop & dub skank',
  },
  {
    id: 'dancehall-riddim',
    name: '90s Dancehall Riddim',
    kitId: 'factory-kit-808-classic',
    bpm: 98,
    grooveTemplate: 'mpc-54',
    swing: 0.2,
    rootNote: 0, // C
    scaleName: 'Natural Minor',
    tagline: 'Dembow-style 808 bounce, cowbell & sub bassline',
  },
  {
    id: 'uk-dub-sound-system',
    name: 'UK Sound System Dub',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 140,
    grooveTemplate: 'straight',
    swing: 0,
    rootNote: 5, // F
    scaleName: 'Natural Minor',
    tagline: 'Heavyweight half-time dub sub, rim echoes & min9 stabs',
  },
  // --- Breakbeat, UKG, House & Electronic ---
  {
    id: 'uk-garage-2step',
    name: 'UK Garage 2-Step',
    kitId: 'factory-kit-ukg-jungle',
    bpm: 132,
    grooveTemplate: 'mpc-60',
    swing: 0.32,
    rootNote: 0, // C
    scaleName: 'Natural Minor',
    tagline: 'Skippy 2-step shuffle, chopped hits & Reese bass',
  },
  {
    id: 'afrobeat-lagos',
    name: 'Lagos Afrobeat',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 112,
    grooveTemplate: 'mpc-54',
    swing: 0.18,
    rootNote: 4, // E
    scaleName: 'Dorian',
    tagline: 'Polyrhythmic rimshot pocket, deep bass & chord stabs',
  },
  {
    id: 'detroit-deep-house',
    name: 'Detroit Deep House',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 122,
    grooveTemplate: 'mpc-54',
    swing: 0.16,
    rootNote: 6, // F#
    scaleName: 'Natural Minor',
    tagline: '909 four-on-the-floor, offbeat hats & warm min9 chords',
  },
  {
    id: 'miami-bass-808',
    name: 'Miami Bass 808',
    kitId: 'factory-kit-808-classic',
    bpm: 130,
    grooveTemplate: 'straight',
    swing: 0,
    rootNote: 2, // D
    scaleName: 'Minor Pentatonic',
    tagline: 'Fast 808 electro-bass, cowbell syncopation & booms',
  },
  {
    id: 'breakbeat-bboy',
    name: 'B-Boy Breakbeat',
    kitId: 'factory-kit-ukg-jungle',
    bpm: 116,
    grooveTemplate: 'mpc-54',
    swing: 0.18,
    rootNote: 9, // A
    scaleName: 'Minor Pentatonic',
    tagline: 'Chopped funk/amen slices, laser zap & punchy bass',
  },
  {
    id: 'ambient-dub-mist',
    name: 'Ambient Dub Mist',
    kitId: 'factory-kit-dub-chord-lab',
    bpm: 105,
    grooveTemplate: 'mpc-54',
    swing: 0.12,
    rootNote: 0, // C
    scaleName: 'Dorian',
    tagline: 'Spacious dub percussion, sub swells & atmospheric chords',
  },
];

function populateStarterPattern(
  specId: string,
  patternId: string
): Pattern {
  const isVarB = patternId.startsWith('B');
  const isVarC = patternId.startsWith('C');
  const isVarD = patternId.startsWith('D');
  const isAlt = patternId.endsWith('2') || patternId.endsWith('4');
  const isFillPat = patternId.endsWith('3') || patternId.endsWith('4');

  const tracks: PatternTrackSequence[] = TRACK_IDENTITIES.map((meta) => {
    const steps = Array.from({ length: 64 }, () =>
      createEmptyStep(meta.defaultMidi)
    );

    const activate = (
      stepIdx: number,
      midi: number = meta.defaultMidi,
      vel: number = 0.88,
      dur: number = 1,
      pLocks: Record<string, number> = {}
    ) => {
      for (let bar = 0; bar < 4; bar++) {
        const idx = bar * 16 + stepIdx;
        if (idx >= 64) continue;
        steps[idx] = {
          ...steps[idx],
          active: true,
          velocity: vel,
          notes: [{ midiNote: midi, velocity: vel, durationSteps: dur, glide: false }],
          pLocks: { ...pLocks },
        };
      }
    };

    if (specId === 'lofi-chop-session') {
      if (meta.index === 0 && !isVarB) {
        const kSteps = isVarD ? [0, 3, 8, 11] : isFillPat ? [0, 6, 10, 15] : [0, 7, 10];
        kSteps.forEach((s, i) => activate(s, 60, i === 1 ? 0.76 : 0.95));
        if (isAlt) activate(14, 60, 0.72);
      } else if (meta.index === 1 && !isVarB) {
        [4, 12].forEach((s) => activate(s, 60, 0.92));
        if (patternId.endsWith('4')) activate(15, 60, 0.74);
      } else if (meta.index === 2) {
        const stepStride = isVarC ? 1 : 2;
        for (let s = 0; s < 16; s += stepStride) {
          activate(s, 60, s % 4 === 0 ? 0.78 : 0.52);
        }
      } else if (meta.index === 3 && (isAlt || isVarC)) {
        activate(14, 60, 0.74);
        if (isFillPat) activate(6, 60, 0.68);
      } else if (meta.index === 4 && (isVarC || isVarD || isFillPat)) {
        [3, 11].forEach((s) => activate(s, 60, 0.75));
      } else if (meta.index === 5) {
        activate(0, isVarD ? 58 : 60, 0.9, 3);
        activate(7, 63, 0.82, 2);
        activate(10, isFillPat ? 67 : 65, 0.86, 3);
      } else if (meta.index === 6) {
        activate(0, 60, 0.82, 4);
        activate(6, isVarB ? 63 : 65, 0.76, 3);
        if (isVarC || isVarD || isAlt) activate(11, 67, 0.78, 3);
      } else if (meta.index === 7) {
        // Slice mode! C3 (48) .. G3 (55) trigger slices 0..7!
        for (let s = 0; s < 16; s += 2) {
          const base = s / 2;
          const sliceNum = isVarD
            ? (base * 3) % 8
            : isAlt
              ? (7 - base) % 8
              : (base + (isFillPat ? 2 : 0)) % 8;
          activate(s, 48 + sliceNum, 0.85, 2);
        }
      }
    } else if (specId === 'jungle-amen-roller') {
      if (meta.index === 0 && !isVarB) {
        (isFillPat ? [0, 6, 10] : [0, 10]).forEach((s) => activate(s, 60, 0.94));
      } else if (meta.index === 1 && !isVarB) {
        [4, 12].forEach((s) => activate(s, 60, 0.92));
      } else if (meta.index === 2) {
        for (let s = 0; s < 16; s += isVarC ? 1 : 2) activate(s, 60, 0.68);
      } else if (meta.index === 4 && (isVarC || isVarD)) {
        activate(0, 60, 0.82);
      } else if (meta.index === 5) {
        activate(0, 62, 0.92, 6);
        activate(10, isAlt ? 60 : 65, 0.88, 6);
      } else if (meta.index === 6) {
        activate(0, isVarD ? 65 : 62, 0.75, 8);
      } else if (meta.index === 7) {
        const order = isVarD
          ? [0, 0, 4, 4, 8, 9, 12, 12, 0, 2, 4, 6, 12, 13, 14, 15]
          : isAlt
            ? [0, 1, 4, 5, 0, 0, 12, 13, 8, 9, 10, 11, 4, 4, 14, 15]
            : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
        for (let s = 0; s < 16; s++) {
          activate(s, 48 + order[s], s % 4 === 0 ? 0.92 : 0.8);
        }
      }
    } else if (specId === 'dub-chord-echoes') {
      if (meta.index === 0 && !isVarB) {
        [0, 4, 8, 12].forEach((s) => activate(s, 60, 0.95));
      } else if (meta.index === 1 && (isVarC || isVarD)) {
        [4, 12].forEach((s) => activate(s, 60, 0.84));
      } else if (meta.index === 2) {
        [2, 6, 10, 14].forEach((s) => activate(s, 60, 0.74));
      } else if (meta.index === 3 && (isAlt || isVarC)) {
        [2, 10].forEach((s) => activate(s, 60, 0.78));
      } else if (meta.index === 4) {
        activate(isFillPat ? 7 : 12, 60, 0.82);
      } else if (meta.index === 5) {
        [2, 6, 11, 14].forEach((s, i) => activate(s, i === 2 ? 63 : 60, 0.86, 2));
      } else if (meta.index === 6) {
        activate(2, 60, 0.85, 2);
        if (isAlt || isVarC || isVarD) activate(11, 65, 0.8, 2, { cutoff: 4200 });
      } else if (meta.index === 7 && (isVarC || isVarD)) {
        activate(0, 60, 0.74);
      }
    } else if (specId === '808-electro-bounce') {
      // 808-electro-bounce
      if (meta.index === 0 && !isVarB) {
        (isVarD ? [0, 4, 8, 12] : [0, 3, 6, 10]).forEach((s, i) =>
          activate(s, 60, i === 0 ? 0.96 : 0.85)
        );
      } else if (meta.index === 1 && !isVarB) {
        [4, 12].forEach((s) => activate(s, 60, 0.92));
      } else if (meta.index === 2) {
        for (let s = 0; s < 16; s++) {
          if (s === 13 && isAlt) {
            steps[s] = {
              ...createEmptyStep(60),
              active: true,
              velocity: 0.82,
              ratchet: 3,
              ratchetCurve: 'fade-out',
            };
          } else if (s % 2 === 0 || isVarC) {
            activate(s, 60, s % 4 === 0 ? 0.8 : 0.58);
          }
        }
      } else if (meta.index === 3) {
        activate(2, 60, 0.76);
        activate(10, 60, 0.76);
      } else if (meta.index === 4) {
        [4, 12].forEach((s) => activate(s, 60, 0.84));
      } else if (meta.index === 6) {
        activate(0, 60, 0.92, 3);
        activate(6, isFillPat ? 67 : 63, 0.86, 3);
        activate(10, 65, 0.88, 3);
      } else if (meta.index === 7) {
        activate(0, 60, 0.82, 2);
        if (isAlt || isVarD) activate(14, 67, 0.78, 2);
      }
    } else {
      // Data-driven genre pattern generator for the 20 expanded factory presets
      const isDub =
        specId === 'roots-one-drop' ||
        specId === 'king-tubby-steppers' ||
        specId === 'rockers-dub-plate' ||
        specId === 'uk-dub-sound-system' ||
        specId === 'ambient-dub-mist';
      const isOneDrop = specId === 'roots-one-drop' || specId === 'rockers-dub-plate';
      const isTrapOrHalf =
        specId === 'trap-808-anthem' || specId === 'uk-dub-sound-system';
      const isFourOnFloor =
        specId === 'king-tubby-steppers' ||
        specId === 'detroit-deep-house' ||
        specId === 'afrobeat-lagos';
      const isFunk =
        specId === 'parliament-p-funk' ||
        specId === 'slap-funk-pocket' ||
        specId === 'electro-boogie-83' ||
        specId === 'miami-bass-808';
      const isBreak =
        specId === 'uk-garage-2step' || specId === 'breakbeat-bboy';

      if (meta.index === 0 && !isVarB) {
        const kicks = isOneDrop
          ? specId === 'roots-one-drop'
            ? [8]
            : [0, 6, 8, 14]
          : isFourOnFloor
            ? [0, 4, 8, 12]
            : isTrapOrHalf
              ? [0, 3, 10]
              : isFunk
                ? [0, 6, 10, 14]
                : isBreak
                  ? [0, 3, 10, 14]
                  : [0, 7, 10]; // Boom bap / Hip hop / Neo-soul
        kicks.forEach((s, i) => activate(s, 60, i === 0 ? 0.96 : 0.84));
        if (isFillPat) activate(15, 60, 0.72);
      } else if (meta.index === 1 && !isVarB) {
        if (isTrapOrHalf) {
          activate(8, 60, 0.95);
          if (isAlt) activate(14, 60, 0.68);
        } else if (isOneDrop) {
          activate(8, 60, 0.88);
        } else if (specId === 'dancehall-riddim') {
          [3, 6, 11, 14].forEach((s) => activate(s, 60, 0.86));
        } else {
          [4, 12].forEach((s) => activate(s, 60, 0.92));
          if (isFunk && isAlt) activate(7, 60, 0.62);
        }
      } else if (meta.index === 2) {
        for (let s = 0; s < 16; s++) {
          if (isTrapOrHalf && (s === 10 || s === 11 || (isAlt && s === 14))) {
            steps[s] = {
              ...createEmptyStep(60),
              active: true,
              velocity: 0.78,
              ratchet: 3,
              ratchetCurve: 'fade-out',
            };
          } else if (s % 2 === 0 || isVarC || (isBreak && s % 3 === 0)) {
            activate(s, 60, s % 4 === 0 ? 0.82 : 0.54);
          }
        }
      } else if (meta.index === 3) {
        if (isFourOnFloor) {
          [2, 6, 10, 14].forEach((s) => activate(s, 60, 0.72));
        } else if (isAlt || isVarC) {
          activate(14, 60, 0.7);
        }
      } else if (meta.index === 4) {
        if (isDub) {
          activate(isOneDrop ? 8 : 4, 60, 0.84);
          if (isAlt) activate(12, 60, 0.76);
        } else if (isFunk || specId === 'dancehall-riddim') {
          [4, 12, 14].forEach((s) => activate(s, 60, 0.78));
        }
      } else if (meta.index === 5) {
        if (isDub) {
          [0, 6, 10].forEach((s, i) =>
            activate(s, i === 1 ? 63 : 60, 0.9, 3)
          );
        } else if (isFunk) {
          [0, 3, 6, 10, 12].forEach((s, i) =>
            activate(s, i % 2 === 0 ? 60 : 63, 0.86, 2)
          );
        } else {
          activate(0, 60, 0.9, 3);
          activate(7, 63, 0.82, 2);
          activate(10, isFillPat ? 67 : 65, 0.86, 2);
        }
      } else if (meta.index === 6) {
        if (isDub) {
          // Classic offbeat reggae/dub skank chords on 2, 6, 10, 14
          [2, 6, 10, 14].forEach((s) =>
            activate(s, isVarB ? 63 : 60, 0.84, 2)
          );
        } else {
          activate(0, 60, 0.84, 4);
          activate(6, isVarB ? 63 : 65, 0.78, 3);
          if (isVarC || isAlt) activate(11, 67, 0.76, 3);
        }
      } else if (meta.index === 7) {
        if (isBreak) {
          const seq8 = [0, 2, 4, 6, 8, 10, 12, 14];
          seq8.forEach((s, i) => {
            const sliceIdx = (i * 2 + (isAlt ? 1 : 0)) % 16;
            activate(s, 48 + sliceIdx, 0.86, 2, { sliceIndex: sliceIdx });
          });
        } else if (isDub && (isAlt || isVarD)) {
          activate(0, 60, 0.75, 2);
        } else if (isAlt) {
          activate(12, 60, 0.72, 2);
        }
      }
    }

    return {
      trackIndex: meta.index,
      lengthSteps: 16,
      phraseResetBars: 0,
      subdivision: '1/16',
      steps,
    };
  });

  return {
    id: patternId,
    bars: patternId === 'A1' || patternId === 'A2' ? 2 : 1,
    tracks,
  };
}

export function createStarterProject(
  specId: string = 'lofi-chop-session'
): SamplerGrooveboxProject {
  const spec =
    STARTER_PROJECT_SPECS.find((s) => s.id === specId) ??
    STARTER_PROJECT_SPECS[0];
  const kitDef =
    FACTORY_KIT_DEFINITIONS.find((k) => k.kitId === spec.kitId) ??
    FACTORY_KIT_DEFINITIONS[0];

  const tracks: SamplerTrackConfig[] = TRACK_IDENTITIES.map((meta, idx) => {
    const recipe = kitDef.recipes[idx] ?? kitDef.recipes[0];
    return {
      index: idx,
      engineType: 'sample',
      name: meta.name,
      icon: meta.icon,
      color: meta.color,
      isDrum: meta.isDrum,
      presetName: recipe.name,
      sample: buildSampleConfigFromRecipe(recipe),
      insertFx: createDefaultInsertFx(idx),
      voiceLeading: idx === 6,
      chordStrumMs: idx === 6 ? 14 : 0,
      mixer: {
        volume: idx === 0 ? 0.88 : idx === 5 ? 0.84 : 0.78,
        pan: idx === 2 ? -0.15 : idx === 3 ? 0.18 : 0,
        stereoWidth: idx >= 6 ? 1.25 : 1.0,
        bassMonoHz: 120,
        reverbSend: idx === 6 ? 0.36 : idx === 1 || idx === 4 ? 0.16 : 0.04,
        delaySend: idx === 6 && spec.id === 'dub-chord-echoes' ? 0.48 : idx === 7 ? 0.18 : 0.02,
        mute: false,
        solo: false,
      },
      recordArmed: idx === 7,
      recordLocked: false,
    };
  });

  const patterns: Record<string, Pattern> = {};
  for (const pid of PATTERN_BANK_IDS) {
    patterns[pid] = populateStarterPattern(spec.id, pid);
  }

  const defaultCells: (string | null)[] = new Array(32).fill(null);
  defaultCells[0] = 'A1';
  defaultCells[1] = 'A2';
  defaultCells[2] = 'B1';
  defaultCells[3] = 'C1';

  return {
    schemaVersion: 2,
    id: `sgb_${spec.id}_${Date.now()}`,
    name: spec.name,
    kitId: kitDef.kitId,
    updatedAt: Date.now(),
    mode: 'beginner',
    ecoMode: false,
    safeLockEnabled: false,
    bpm: spec.bpm,
    grooveTemplate: spec.grooveTemplate,
    swing: spec.swing,
    rootNote: spec.rootNote,
    scaleName: spec.scaleName,
    activePatternId: 'A1',
    tracks,
    patterns,
    performance: {
      activeTrackPatterns: Array(8).fill('A1'),
      queuedTrackPatterns: Array(8).fill(null),
      launchQuantize: '1-bar',
      legatoPhaseLock: true,
      deckA: Array(8).fill('A1'),
      deckB: Array(8).fill('A2'),
      crossfaderPosition: 0,
      crossfadeMode: 'dj-eq-blend',
      activePunchInFx: 'none',
      kaossXDest: 'cutoff',
      kaossYDest: 'sampleStart',
      arpEnabled: false,
      arpLatch: false,
      arpDirection: 'up',
      arpRate: '1/16',
      arpOctaves: 1,
      arpPitchSemis: 0,
    },
    songTimeline: [
      { id: 'sb_1', patternId: 'A1', repeats: 2, mutedTracks: [] },
      { id: 'sb_2', patternId: 'A2', repeats: 2, mutedTracks: [] },
      { id: 'sb_3', patternId: 'B1', repeats: 1, mutedTracks: [0] },
      { id: 'sb_4', patternId: 'C1', repeats: 2, mutedTracks: [] },
    ],
    songGrid: {
      rows: 4,
      cols: 8,
      cells: defaultCells,
    },
    savedSongs: [],
    macros: Array.from({ length: 8 }, (_, i) => ({
      id: i,
      name: `Macro ${i + 1}`,
      value: 0.5,
      mappings: [],
    })),
    sceneA: {},
    sceneB: {},
    sceneCrossfader: 0,
    midiMappings: [],
    globalFx: {
      reverbSize: 0.55,
      reverbDamp: 0.45,
      reverbReturn: 0.28,
      delayDiv: '1/8D',
      delayFeedback: 0.38,
      delayReturn: 0.24,
      masterFilterCutoff: 19000,
      masterCompressorThreshold: -14,
      masterCompressorRatio: 3.2,
      masterTiltEq: 0,
      masterLimiterCeilingDb: -0.3,
      masterVolume: 0.82,
    },
  };
}

export function createEmptyProject(
  mode: 'beginner' | 'pro' = 'beginner'
): SamplerGrooveboxProject {
  const base = createStarterProject('808-electro-bounce');
  const clearedPatterns: Record<string, Pattern> = {};
  for (const pid of PATTERN_BANK_IDS) {
    clearedPatterns[pid] = {
      id: pid,
      bars: 1,
      tracks: TRACK_IDENTITIES.map((m) => ({
        trackIndex: m.index,
        lengthSteps: 16,
        phraseResetBars: 0,
        subdivision: '1/16',
        steps: Array.from({ length: 64 }, () => createEmptyStep(m.defaultMidi)),
      })),
    };
  }
  return {
    ...base,
    id: `sgb_init_${Date.now()}`,
    name: 'Init Beat Project',
    mode,
    patterns: clearedPatterns,
    songGrid: {
      rows: 4,
      cols: 8,
      cells: new Array(32).fill(null),
    },
  };
}
