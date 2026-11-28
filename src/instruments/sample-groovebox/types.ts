/**
 * src/instruments/sample-groovebox/types.ts
 *
 * Complete TypeScript Data Schema for Sampler Groovebox v1.0.
 * Maintains 100% structural isomorphism with `src/instruments/groovebox/types.ts`
 * (StepData, NoteEvent, Pattern, InsertFxUnit, PerformanceSessionState, SongGrid, GlobalFx)
 * while adding `engineType: 'sample'` and `SampleEngineConfig` for zero-friction
 * future merging into a 16-track Hybrid Groovebox instrument.
 */

export type AppMode = 'beginner' | 'pro';
export type SamplePlaybackMode = 'oneshot' | 'gate' | 'loop';
export type SampleKeyMappingMode = 'chromatic' | 'slice';
export type ChokeGroup = 0 | 1 | 2 | 3 | 4; // 0 = Off

export type FilterType = 'lp12' | 'lp24' | 'bp12' | 'hp12' | 'notch';
export type LfoWave = 'sine' | 'triangle' | 'saw' | 'square' | 'sample-hold';
export type RatchetCurve = 'flat' | 'fade-out' | 'swell' | 'bouncing-ball';
export type TrigCondition =
  | 'ALWAYS'
  | '1:2'
  | '2:2'
  | '1:4'
  | '2:4'
  | '3:4'
  | '4:4'
  | 'FILL'
  | 'PRE'
  | '!PRE';

export type LaunchQuantize =
  | 'immediate'
  | '1/16'
  | '1-beat'
  | '1-bar'
  | '2-bars';

export type CrossfadeCurveMode =
  | 'dj-eq-blend'
  | 'filter-morph'
  | 'step-probability-morph';

export type Subdivision =
  | '1/4'
  | '1/8'
  | '1/16'
  | '1/32'
  | '1/64'
  | '1/4T'
  | '1/8T'
  | '1/16T'
  | '1/32T'
  | '1/8D'
  | '1/16D';

export type SamplerDeckTab =
  | 'sample'
  | 'mixer'
  | 'pads'
  | 'kaoss'
  | 'performance'
  | 'pianoroll'
  | 'song';

export type PunchInFxType =
  | 'none'
  | 'tape-stop'
  | 'beat-repeat'
  | 'dub-wash'
  | 'sub-drop'
  | 'hpf-riser';

export type RecordMode = 'both' | 'notes' | 'motion';

export type ArpRateDivision =
  | '1/4'
  | '1/8'
  | '1/8T'
  | '1/16'
  | '1/16T'
  | '1/32';

export type ArpDirection = 'up' | 'down' | 'up-down' | 'random';

export type KaossAxisDest =
  | 'cutoff'
  | 'resonance'
  | 'sampleStart'
  | 'loopLength'
  | 'drive'
  | 'delaySend'
  | 'reverbSend'
  | 'pan'
  | 'pitch'
  | 'decay'
  | 'arpRate'
  | 'arpPitch';

export const KAOSS_DEST_OPTIONS: { id: KaossAxisDest; label: string }[] = [
  { id: 'cutoff', label: 'Filter Cutoff' },
  { id: 'resonance', label: 'Filter Resonance' },
  { id: 'sampleStart', label: 'Sample Start Scrub' },
  { id: 'loopLength', label: 'Loop Stutter Size' },
  { id: 'drive', label: 'Tape Grit / Drive' },
  { id: 'delaySend', label: 'Dub Delay Send / FB' },
  { id: 'reverbSend', label: 'Space Reverb Wash' },
  { id: 'pan', label: 'Stereo Pan Sweep' },
  { id: 'pitch', label: 'Pitch Transpose (±12st)' },
  { id: 'decay', label: 'Amp Envelope Decay' },
  { id: 'arpRate', label: 'Arp Sync Speed (1/4 → 1/32)' },
  { id: 'arpPitch', label: 'Arp Pitch / Octave (±18st)' },
];

export type ParameterDotPath = string;

export interface PerformanceSessionState {
  activeTrackPatterns: string[]; // 8 pattern IDs (one per track 0..7)
  queuedTrackPatterns: (string | null)[];
  launchQuantize: LaunchQuantize;
  legatoPhaseLock: boolean;
  deckA: string[];
  deckB: string[];
  crossfaderPosition: number; // 0.0 (Deck A) .. 1.0 (Deck B)
  crossfadeMode: CrossfadeCurveMode;
  activePunchInFx: PunchInFxType;
  sceneCount?: 4 | 8 | 12 | 16;
  kaossXDest?: KaossAxisDest;
  kaossYDest?: KaossAxisDest;
  arpEnabled?: boolean;
  arpLatch?: boolean;
  arpBeat1Sync?: boolean;
  arpDirection?: ArpDirection;
  arpRate?: ArpRateDivision;
  arpOctaves?: 1 | 2 | 3;
  arpPitchSemis?: number;
}

export type SampleCategoryTag =
  | 'Factory'
  | 'User'
  | 'Drums'
  | 'Percussion'
  | 'Bass'
  | 'Synth'
  | 'Chord'
  | 'Loop'
  | 'FX'
  | 'Resampled';

export interface SampleSlice {
  id: number;       // 0..31
  name?: string;
  startSec: number; // Non-destructive pointer into AudioBuffer
  endSec: number;
  attackMs?: number;
  decayMs?: number;
  gain?: number;
}

export type SampleModSource =
  | 'lfo1'
  | 'lfo2'
  | 'filterEnv'
  | 'ampEnv'
  | 'velocity'
  | 'keyTrack'
  | 'voiceRandom'
  | 'kaossX'
  | 'kaossY'
  | 'macro1'
  | 'macro2';

export type SampleModDestination =
  | 'pitch'
  | 'sampleStart'
  | 'loopLength'
  | 'cutoff'
  | 'resonance'
  | 'drive'
  | 'pan'
  | 'level'
  | 'ampAttack'
  | 'ampDecay'
  | 'lfo1Rate'
  | 'reverbSend'
  | 'delaySend';

export interface SampleModMatrixSlot {
  id: number; // 0..7
  enabled: boolean;
  source: SampleModSource;
  curve: 'linear' | 'exponential' | 's-curve' | 'stepped';
  depth: number; // -1.0 to +1.0
  destination: SampleModDestination;
}

export interface SampleEngineConfig {
  sampleId: string | null;
  sampleName: string;
  gainDb: number; // -18..+12 dB
  playbackMode: SamplePlaybackMode;
  keyMappingMode: SampleKeyMappingMode;
  rootNote: number; // Default 60 (C4)
  polyVoices: number; // 1..6
  chokeGroup: ChokeGroup;
  reverse: boolean;
  zeroCrossSnap: boolean;

  // Non-destructive region pointers in seconds (0..duration, where trimEndSec = 0 means full buffer end)
  trimStartSec: number;
  trimEndSec: number; // <= 0 means use full buffer duration
  loopStartSec: number;
  loopEndSec: number; // <= 0 means use trimEndSec / full buffer duration
  loopCrossfadeMs: number; // 0..50 ms
  slices: SampleSlice[];

  // Pitch & Glide
  pitch: {
    coarseSemis: number; // -24..+24
    fineCents: number; // -100..+100
    glideTimeMs: number; // 0..1000
    pitchEnvSemis: number; // -24..+24
    keyTrack: boolean;
  };

  // Multi-Mode Filter (Matches Groovebox v4)
  filter: {
    type: FilterType;
    cutoff: number; // 20..20000 Hz
    resonance: number; // 0.5..20 Q
    drive: number; // 0..1
    keyTrack: number; // 0..1
    envDepth: number; // -1..1
    velocityTimbre: number; // 0..1
  };

  // Envelopes & LFOs
  ampEnv: { attack: number; decay: number; sustain: number; release: number };
  filterEnv: { attack: number; decay: number; sustain: number; release: number };
  lfo1: {
    wave: LfoWave;
    sync: boolean;
    rateHz: number;
    rateDiv: Subdivision;
    fadeIn: number;
    retrigger: boolean;
  };
  lfo2: {
    wave: LfoWave;
    sync: boolean;
    rateHz: number;
    rateDiv: Subdivision;
    fadeIn: number;
    retrigger: boolean;
  };
  modMatrix: SampleModMatrixSlot[];

  // Beginner Mode 6-Macro Snapshot
  beginnerMacros: {
    pitch: number; // 0..1 (-12..+12 st, 0.5 = 0 st)
    brightness: number; // 0..1 (Filter cutoff)
    punch: number; // 0..1 (Transient pitch zap & snap)
    tail: number; // 0..1 (Amp decay/release length)
    startTrim: number; // 0..1 (Normalized start offset scrub)
    grit: number; // 0..1 (Warm tape saturation / drive)
  };
}

export type InsertFxType =
  | 'drive'
  | 'transientShaper'
  | 'bitcrusher'
  | 'chorusTape'
  | 'eq4'
  | 'sidechainComp'
  | 'phaser'
  | 'flanger'
  | 'multimodeFilter'
  | 'tapeEcho'
  | 'pingPongDelay';

export interface InsertFxUnit {
  type: InsertFxType;
  enabled: boolean;
  params: Record<string, number>;
  sidechainSourceTrack?: number;
}

export interface NoteEvent {
  midiNote: number;
  velocity: number; // 0.01..1.0
  durationSteps: number; // >= 1
  glide: boolean;
}

export interface StepData {
  active: boolean;
  notes: NoteEvent[];
  velocity: number; // 0.01..1.0
  microTiming: number; // -0.50 to +0.50 step offset
  ratchet: 1 | 2 | 3 | 4 | 6;
  ratchetCurve: RatchetCurve;
  probability: number; // 0.0..1.0
  condition: TrigCondition;
  pLocks: Record<string, number>; // Supports cutoff, resonance, pitch, startTrim, sliceIndex, ampDecay, grit
}

export interface SamplerTrackConfig {
  index: number; // 0..7 (or 0..15 in future hybrid)
  engineType: 'sample'; // Discriminator for future 16-track hybrid workstation
  name: string;
  icon: string;
  color: string;
  isDrum: boolean;
  presetName: string;
  sample: SampleEngineConfig;
  insertFx: InsertFxUnit[];
  voiceLeading: boolean;
  chordStrumMs: number;
  mixer: {
    volume: number;
    pan: number;
    stereoWidth: number;
    bassMonoHz: number;
    reverbSend: number;
    delaySend: number;
    mute: boolean;
    solo: boolean;
  };
  recordArmed: boolean;
  recordLocked: boolean;
}

export interface PatternTrackSequence {
  trackIndex: number;
  lengthSteps: number; // 1..64
  phraseResetBars: 0 | 2 | 4;
  subdivision: Subdivision;
  steps: StepData[]; // 64 steps allocated per pattern
}

export interface Pattern {
  id: string;
  bars: 1 | 2 | 3 | 4;
  tracks: PatternTrackSequence[];
}

export interface PerformanceMacro {
  id: number;
  name: string;
  value: number;
  mappings: { path: ParameterDotPath; min: number; max: number }[];
}

export interface MidiCcMapping {
  cc: number;
  channel: number;
  targetPath: ParameterDotPath;
}

export interface SongBlock {
  id: string;
  patternId: string;
  repeats: number;
  mutedTracks: number[];
  masterFilterCutoff?: number;
}

export interface SongArrangementGrid {
  rows: number;
  cols: 8;
  cells: (string | null)[];
}

export interface SavedSongArrangement {
  id: string;
  name: string;
  rows: number;
  cells: (string | null)[];
  updatedAt: number;
}

export interface SamplerGrooveboxProject {
  schemaVersion: number; // 1 = 8-track sampler v1.0
  id: string;
  name: string;
  kitId?: string;
  updatedAt: number;
  mode: AppMode;
  ecoMode: boolean;
  safeLockEnabled: boolean;
  bpm: number;
  grooveTemplate: string;
  swing: number;
  rootNote: number; // 0 = C .. 11 = B
  scaleName: string;
  activePatternId: string;
  tracks: SamplerTrackConfig[];
  patterns: Record<string, Pattern>;
  performance: PerformanceSessionState;
  songTimeline: SongBlock[];
  songGrid?: SongArrangementGrid;
  savedSongs?: SavedSongArrangement[];
  macros: PerformanceMacro[];
  sceneA: Record<ParameterDotPath, number>;
  sceneB: Record<ParameterDotPath, number>;
  sceneCrossfader: number;
  midiMappings: MidiCcMapping[];
  globalFx: {
    reverbSize: number;
    reverbDamp: number;
    reverbReturn: number;
    delayDiv: Subdivision;
    delayFeedback: number;
    delayReturn: number;
    masterFilterCutoff: number;
    masterCompressorThreshold: number;
    masterCompressorRatio: number;
    masterTiltEq: number;
    masterLimiterCeilingDb: number;
    masterVolume: number;
  };
}

export interface OnDemandSamplePackItem {
  packId: string;
  name: string;
  author: string;
  license: 'CC0' | 'Public Domain';
  description: string;
  tags: SampleCategoryTag[];
  samples: {
    sampleId: string;
    name: string;
    role: string;
    trackIndex: number;
    url: string;
    tags: SampleCategoryTag[];
    playbackMode: SamplePlaybackMode;
    keyMappingMode?: SampleKeyMappingMode;
    chokeGroup?: ChokeGroup;
    defaultSlices?: number;
  }[];
}
