import type { SynthEngineId } from '../groovebox/types';

export type ModulizerTab = 'seq' | 'rack' | 'patch' | 'matrix' | 'mix';

export type PatternSlotId =
  | 'A1' | 'A2' | 'A3' | 'A4'
  | 'B1' | 'B2' | 'B3' | 'B4'
  | 'C1' | 'C2' | 'C3' | 'C4'
  | 'D1' | 'D2' | 'D3' | 'D4';

export const PATTERN_SLOT_IDS: PatternSlotId[] = [
  'A1', 'A2', 'A3', 'A4',
  'B1', 'B2', 'B3', 'B4',
  'C1', 'C2', 'C3', 'C4',
  'D1', 'D2', 'D3', 'D4',
];

export type LaunchQuantize = 'immediate' | '1-beat' | '1-bar' | '2-bars';

export type ModSourceId =
  | 'lfo1'
  | 'lfo2'
  | 'clockDiv'
  | 'randomSH'
  | 'macro1'
  | 'macro2'
  | 'velocity'
  | 'pitchCV'
  | 'gateEnv'
  | 'stepSeqCV';

export type ModDestId =
  | 'cutoff'
  | 'resonance'
  | 'fmDepth'
  | 'ampDecay'
  | 'pitchOffset'
  | 'channelFilterCutoff'
  | 'channelFilterRes'
  | 'pan'
  | 'volume'
  | 'reverbSend'
  | 'delaySend';

export interface PatchCable {
  id: string;
  enabled: boolean;
  source: ModSourceId;
  sourceTrack?: number;
  destination: ModDestId;
  targetTrack: number;
  depth: number; // -1.0 to +1.0
  curve: 'linear' | 'exponential' | 's-curve' | 'stepped';
  color: string;
}

export type ModulizerInsertFxType =
  | 'drive'
  | 'bitcrusher'
  | 'chorusTape'
  | 'phaser'
  | 'flanger'
  | 'multimodeFilter'
  | 'tapeEcho'
  | 'pingPongDelay'
  | 'sidechainComp';

export interface ModulizerInsertFxUnit {
  type: ModulizerInsertFxType;
  enabled: boolean;
  params: Record<string, number>;
  sidechainSourceTrack?: number;
}

export type ChordType = 'none' | 'triad' | '7th' | '5th' | 'oct';

export interface StepCell {
  active: boolean;
  gate: number; // 0.05..4.0 steps
  pitch: number; // MIDI note 0..127
  velocity: number; // 0.01..1.0
  chord?: ChordType;
}

export interface TrackSequence {
  trackIndex: number;
  steps: StepCell[]; // Always 64 steps allocated (4 bars x 16)
}

export interface ModulizerPattern {
  id: PatternSlotId;
  name: string;
  bars: 1 | 2 | 3 | 4;
  tracks: TrackSequence[]; // 8 tracks
}

export interface TrackMixerState {
  volume: number; // 0..1.5
  pan: number; // -1..1
  eqLow: number; // -12..+12 dB
  eqMid: number; // -12..+12 dB
  eqHigh: number; // -12..+12 dB
  reverbSend: number; // 0..1
  delaySend: number; // 0..1
  mute: boolean;
  solo: boolean;
}

export interface ModulizerTrack {
  index: number;
  name: string;
  color: string;
  isDrum: boolean;
  engineId: SynthEngineId;
  moduleParams: Record<string, Record<string, unknown>>;
  mixer: TrackMixerState;
  insertFx: ModulizerInsertFxUnit[];
  defaultPitch: number;
}

export interface SongBlock {
  id: string;
  patternId: PatternSlotId;
  repeats: number;
  mutedTracks: number[];
}

export interface GlobalFxState {
  reverbSize: number;
  reverbDamp: number;
  reverbReturn: number;
  delayTimeSec: number;
  delayFeedback: number;
  delayReturn: number;
  masterFilterCutoff: number;
  masterVolume: number;
}

export interface LfoState {
  wave: 'sine' | 'triangle' | 'saw' | 'square' | 'sample-hold';
  rateHz: number;
  sync: boolean;
}

export interface ModulizerProject {
  id: string;
  name: string;
  updatedAt: number;
  bpm: number;
  swing: number; // 0..75
  rootNote?: number; // 0=C .. 11=B
  scaleId?: ModulizerScaleId;
  playbackMode: 'pattern' | 'song';
  activePatternId: PatternSlotId;
  activeTrackPatterns?: (PatternSlotId | null)[]; // Per-track clip assignment in LIVE mode (null = paused/stopped)
  queuedPatternId: PatternSlotId | null;
  launchQuantize: LaunchQuantize;
  songLoop: boolean;
  tracks: ModulizerTrack[];
  patterns: Record<PatternSlotId, ModulizerPattern>;
  songTimeline: SongBlock[];
  patchCables: PatchCable[];
  lfos: {
    lfo1: LfoState;
    lfo2: LfoState;
  };
  macros: {
    macro1: number;
    macro2: number;
  };
  globalFx: GlobalFxState;
}

export interface VoiceModOverrides {
  cutoff?: number;
  resonance?: number;
  fmDepth?: number;
  ampDecay?: number;
  pitchOffset?: number;
}

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export type ModulizerScaleId = 'minor' | 'major' | 'pentatonic' | 'dorian' | 'chromatic';

export const MODULIZER_SCALES: { id: ModulizerScaleId; label: string; intervals: number[] }[] = [
  { id: 'minor', label: 'MIN', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'major', label: 'MAJ', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'pentatonic', label: 'PEN', intervals: [0, 3, 5, 7, 10] },
  { id: 'dorian', label: 'DOR', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'chromatic', label: 'CHR', intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];

export function getScaleIntervals(scaleId: ModulizerScaleId = 'minor'): number[] {
  return MODULIZER_SCALES.find((s) => s.id === scaleId)?.intervals ?? [0, 2, 3, 5, 7, 8, 10];
}

export function snapMidiToScale(
  midi: number,
  rootNote = 0,
  scaleId: ModulizerScaleId = 'minor'
): number {
  if (scaleId === 'chromatic') return Math.max(12, Math.min(96, Math.round(midi)));
  const intervals = getScaleIntervals(scaleId);
  const clamped = Math.max(12, Math.min(96, Math.round(midi)));
  let best = clamped;
  let bestDist = 999;
  for (let candidate = clamped - 6; candidate <= clamped + 6; candidate++) {
    if (candidate < 12 || candidate > 96) continue;
    const pc = (((candidate - rootNote) % 12) + 12) % 12;
    if (intervals.includes(pc)) {
      const dist = Math.abs(candidate - clamped);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
  }
  return best;
}

export function expandChordNotes(
  rootMidi: number,
  chord: ChordType = 'none',
  rootNote = 0,
  scaleId: ModulizerScaleId = 'minor'
): number[] {
  if (!chord || chord === 'none') return [rootMidi];
  if (chord === '5th') return [rootMidi, Math.min(96, rootMidi + 7)];
  if (chord === 'oct') return [rootMidi, Math.min(96, rootMidi + 12)];

  const intervals = getScaleIntervals(scaleId);
  const snappedRoot = snapMidiToScale(rootMidi, rootNote, scaleId);
  const rootPc = (((snappedRoot - rootNote) % 12) + 12) % 12;
  const degreeIdx = Math.max(0, intervals.indexOf(rootPc));

  const noteAtDegree = (degOffset: number): number => {
    const rawDeg = degreeIdx + degOffset;
    const octWrap = Math.floor(rawDeg / intervals.length);
    const wrapped = ((rawDeg % intervals.length) + intervals.length) % intervals.length;
    const semi = intervals[wrapped] - intervals[degreeIdx] + octWrap * 12;
    return Math.max(12, Math.min(96, snappedRoot + semi));
  };

  if (chord === 'triad') {
    return [snappedRoot, noteAtDegree(2), noteAtDegree(4)];
  }
  if (chord === '7th') {
    return [snappedRoot, noteAtDegree(2), noteAtDegree(4), noteAtDegree(6)];
  }
  return [rootMidi];
}

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES[clamped % 12]}${octave}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function isDrumEngine(engineId: SynthEngineId): boolean {
  return engineId === 'tr-808' || engineId === 'tr-909' || engineId === 'linndrum';
}
