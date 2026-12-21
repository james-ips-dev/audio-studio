import { createDefaultModuleParamsForTrack } from '../audio/grooveboxAdapter';
import type {
  ModulizerPattern,
  ModulizerProject,
  ModulizerTrack,
  PatternSlotId,
  StepCell,
  TrackSequence,
} from '../types';
import { isDrumEngine, PATTERN_SLOT_IDS } from '../types';
import type { SynthEngineId } from '../../groovebox/types';

export const TRACK_COLORS = [
  '#F43F5E', // T1 Kick - Rose
  '#F97316', // T2 Snare - Orange
  '#F59E0B', // T3 CHat - Amber
  '#EAB308', // T4 OHat - Yellow
  '#10B981', // T5 Bass - Emerald
  '#06B6D4', // T6 Lead - Cyan
  '#38BDF8', // T7 Pad - Sky
  '#A855F7', // T8 FX - Violet
];

const INITIAL_TRACK_SPECS: {
  name: string;
  engineId: SynthEngineId;
  drumVoice?: string;
  defaultPitch: number;
  volume: number;
  pan: number;
  reverbSend: number;
  delaySend: number;
}[] = [
  { name: 'KICK 808', engineId: 'tr-808', drumVoice: 'bd', defaultPitch: 36, volume: 0.86, pan: 0, reverbSend: 0.0, delaySend: 0.0 },
  { name: 'SNARE 808', engineId: 'tr-808', drumVoice: 'sd', defaultPitch: 38, volume: 0.78, pan: 0, reverbSend: 0.16, delaySend: 0.0 },
  { name: 'CH 909', engineId: 'tr-909', drumVoice: 'ch', defaultPitch: 42, volume: 0.70, pan: -0.18, reverbSend: 0.05, delaySend: 0.12 },
  { name: 'OH 909', engineId: 'tr-909', drumVoice: 'oh', defaultPitch: 46, volume: 0.66, pan: 0.22, reverbSend: 0.14, delaySend: 0.18 },
  { name: 'ACID 303', engineId: 'tb-303', defaultPitch: 36, volume: 0.74, pan: 0, reverbSend: 0.08, delaySend: 0.28 },
  { name: 'MOOG SUB', engineId: 'minimoog-d', defaultPitch: 48, volume: 0.72, pan: -0.12, reverbSend: 0.12, delaySend: 0.2 },
  { name: 'JUNO PAD', engineId: 'juno-106', defaultPitch: 60, volume: 0.72, pan: 0.18, reverbSend: 0.42, delaySend: 0.22 },
  { name: 'MS-20 MOD', engineId: 'korg-ms20', defaultPitch: 60, volume: 0.68, pan: 0.08, reverbSend: 0.35, delaySend: 0.45 },
];

export function createEmptyStep(defaultPitch = 60): StepCell {
  return {
    active: false,
    gate: 0.8,
    pitch: defaultPitch,
    velocity: 0.82,
  };
}

export function createEmptyTrackSequence(
  trackIndex: number,
  defaultPitch = 60
): TrackSequence {
  return {
    trackIndex,
    steps: Array.from({ length: 64 }, () => createEmptyStep(defaultPitch)),
  };
}

export function createEmptyPattern(
  id: PatternSlotId,
  tracks: ModulizerTrack[],
  bars: 1 | 2 | 3 | 4 = 1
): ModulizerPattern {
  return {
    id,
    name: `Pattern ${id}`,
    bars,
    tracks: tracks.map((t) => createEmptyTrackSequence(t.index, t.defaultPitch)),
  };
}

function createInitialTracks(): ModulizerTrack[] {
  return INITIAL_TRACK_SPECS.map((spec, index) => {
    const baseTrack: ModulizerTrack = {
      index,
      name: spec.name,
      color: TRACK_COLORS[index] ?? '#38BDF8',
      isDrum: isDrumEngine(spec.engineId),
      engineId: spec.engineId,
      moduleParams: {},
      mixer: {
        volume: spec.volume,
        pan: spec.pan,
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
        reverbSend: spec.reverbSend,
        delaySend: spec.delaySend,
        mute: false,
        solo: false,
      },
      insertFx: [],
      defaultPitch: spec.defaultPitch,
    };

    const params = createDefaultModuleParamsForTrack(spec.engineId, baseTrack);
    if (spec.drumVoice) {
      params.voice = spec.drumVoice;
    }
    baseTrack.moduleParams[spec.engineId] = params;
    return baseTrack;
  });
}

function seedStarterGroove(pattern: ModulizerPattern): void {
  pattern.bars = 2;
  const setStep = (track: number, step: number, pitch: number, velocity = 0.85, gate = 0.8) => {
    const cell = pattern.tracks[track]?.steps[step];
    if (!cell) return;
    cell.active = true;
    cell.pitch = pitch;
    cell.velocity = velocity;
    cell.gate = gate;
  };

  // T1 Kick 808 (4-on-the-floor across 2 bars)
  for (const s of [0, 4, 8, 12, 16, 20, 24, 28]) {
    setStep(0, s, 36, 0.96, 0.85);
  }
  // T2 Snare 808
  for (const s of [4, 12, 20, 28]) {
    setStep(1, s, 38, 0.88, 0.65);
  }
  // T3 Closed Hat 909
  for (let s = 0; s < 32; s += 2) {
    setStep(2, s, 42, s % 4 === 2 ? 0.8 : 0.55, 0.35);
  }
  // T4 Open Hat 909
  for (const s of [2, 10, 18, 26]) {
    setStep(3, s, 46, 0.62, 0.65);
  }
  // T5 Acid 303 Bassline
  const bassNotes: [number, number, number, number][] = [
    [0, 36, 0.9, 0.75],
    [3, 36, 0.68, 0.55],
    [6, 39, 0.92, 0.8],
    [8, 36, 0.74, 0.6],
    [11, 43, 0.86, 0.7],
    [14, 41, 0.78, 0.6],
    [16, 36, 0.92, 0.85],
    [19, 36, 0.7, 0.55],
    [22, 39, 0.88, 0.75],
    [24, 43, 0.9, 0.8],
    [27, 46, 0.82, 0.65],
    [30, 48, 0.95, 0.7],
  ];
  for (const [s, p, v, g] of bassNotes) {
    setStep(4, s, p, v, g);
  }
  // T7 Juno Pad accents
  setStep(6, 0, 60, 0.62, 3.8);
  setStep(6, 16, 63, 0.6, 3.8);
}

export function createDefaultModulizerProject(): ModulizerProject {
  const tracks = createInitialTracks();
  const patterns = {} as Record<PatternSlotId, ModulizerPattern>;
  for (const id of PATTERN_SLOT_IDS) {
    patterns[id] = createEmptyPattern(id, tracks, 1);
  }
  seedStarterGroove(patterns.A1);

  // Seed A2 (Breakdown: Hats + Bass + Pad)
  patterns.A2.bars = 2;
  for (let s = 0; s < 32; s += 2) {
    patterns.A2.tracks[2].steps[s] = { active: true, pitch: 42, velocity: s % 4 === 2 ? 0.78 : 0.45, gate: 0.35 };
  }
  for (const [s, p] of [[0, 36], [6, 39], [12, 43], [16, 36], [22, 41], [28, 46]] as const) {
    patterns.A2.tracks[4].steps[s] = { active: true, pitch: p, velocity: 0.8, gate: 0.85 };
  }
  patterns.A2.tracks[6].steps[0] = { active: true, pitch: 60, velocity: 0.68, gate: 3.9 };
  patterns.A2.tracks[6].steps[16] = { active: true, pitch: 65, velocity: 0.66, gate: 3.9 };

  // Seed A3 (Peak: Full groove + Moog Sub stabs)
  patterns.A3 = {
    id: 'A3',
    name: 'Pattern A3',
    bars: 2,
    tracks: patterns.A1.tracks.map((seq) => ({
      trackIndex: seq.trackIndex,
      steps: seq.steps.map((s) => ({ ...s })),
    })),
  };
  for (const s of [0, 6, 10, 16, 22, 26, 30]) {
    patterns.A3.tracks[5].steps[s] = { active: true, pitch: 48, velocity: 0.84, gate: 0.65 };
  }

  return {
    id: 'modulizer-default',
    name: 'Modular Rig 01',
    updatedAt: Date.now(),
    bpm: 124,
    swing: 8,
    playbackMode: 'pattern',
    activePatternId: 'A1',
    queuedPatternId: null,
    launchQuantize: '1-bar',
    songLoop: true,
    tracks,
    patterns,
    songTimeline: [
      { id: 'blk-1', patternId: 'A2', repeats: 1, mutedTracks: [] },
      { id: 'blk-2', patternId: 'A1', repeats: 2, mutedTracks: [] },
      { id: 'blk-3', patternId: 'A3', repeats: 2, mutedTracks: [] },
    ],
    patchCables: [
      {
        id: 'cable-init-1',
        enabled: true,
        source: 'lfo1',
        sourceTrack: 0,
        destination: 'cutoff',
        targetTrack: 4,
        depth: 0.48,
        curve: 'linear',
        color: '#F59E0B',
      },
      {
        id: 'cable-init-2',
        enabled: true,
        source: 'lfo2',
        sourceTrack: 0,
        destination: 'pan',
        targetTrack: 6,
        depth: 0.42,
        curve: 'linear',
        color: '#38BDF8',
      },
    ],
    lfos: {
      lfo1: { wave: 'sine', rateHz: 0.4, sync: false },
      lfo2: { wave: 'triangle', rateHz: 2.2, sync: false },
    },
    macros: {
      macro1: 0.5,
      macro2: 0.5,
    },
    globalFx: {
      reverbSize: 0.6,
      reverbDamp: 0.45,
      reverbReturn: 0.28,
      delayTimeSec: 0.36,
      delayFeedback: 0.42,
      delayReturn: 0.3,
      masterFilterCutoff: 19500,
      masterVolume: 0.85,
    },
  };
}
