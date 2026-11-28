// src/types/grooveboxStorage.ts
// Unified TypeScript schema for 16-Track Hybrid Groovebox (8 Sample + 8 Synth) & IndexedDB Storage

export type TrackEngineType = 'sample' | 'synth';

export type PresetCategoryTag =
  | 'Factory'
  | 'User'
  | 'Drums'
  | 'Bass'
  | 'Synth'
  | 'FX'
  | 'Resampled'
  | 'Percussion';

export interface SampleSlice {
  id: number;
  name?: string;
  start: number; // Start time in seconds
  end: number;   // End time in seconds
}

export type SamplePlaybackMode = 'oneshot' | 'gate' | 'loop';
export type SampleKeyMappingMode = 'chromatic' | 'slice';

export interface SampleTrackConfig {
  sampleId: string | null;
  sampleName: string;
  rootNote: number; // Default 60 (C4)
  trimStart: number; // Seconds
  trimEnd: number;   // Seconds
  playbackMode: SamplePlaybackMode;
  keyMappingMode: SampleKeyMappingMode;
  chokeGroup: number | null; // e.g., 1 for hi-hat group, null for none
  reverse: boolean;
  slices: SampleSlice[];
}

export interface SynthTrackConfig {
  presetId: string | null;
  patchName: string;
  // Extends existing synth engine parameters
  params: Record<string, number | string | boolean>;
}

export interface TrackDefinition {
  index: number; // 0-7 = Bank A (Sample), 8-15 = Bank B (Synth)
  bank: 'A' | 'B';
  engineType: TrackEngineType;
  name: string;
  muted: boolean;
  soloed: boolean;
  volume: number;
  pan: number;
  sampleConfig?: SampleTrackConfig;
  synthConfig?: SynthTrackConfig;
  fxParams: Record<string, number>;
  busSends: Record<string, number>;
}

export interface StepData {
  active: boolean;
  note: number;
  velocity: number;
  gateLength: number; // In steps
  probability: number; // 0-100
  condition?: string;  // e.g., '1:2', '3:4', 'FILL'
  microTiming: number; // Offset in ms
  sliceIndex?: number; // Optional P-lock override for slice mode
  pLocks?: Record<string, number | boolean>;
}

export interface PatternData {
  id: string;
  name: string;
  lengthSteps: number; // Max 64 (4 bars)
  tracks: {
    trackIndex: number;
    trackLengthSteps: number; // Polymeter support (1-64)
    clockDivider: number;     // e.g., 0.5, 1, 2
    steps: StepData[];
  }[];
}

export interface ModMatrixSlot {
  id: number;
  source: string;
  destinationTrack: number; // 0-15
  destinationParam: string; // Supports sample params ('playbackRate', 'sampleStart', 'sampleEnd', etc.)
  amount: number;
}

export interface GrooveboxProject {
  schemaVersion: number; // e.g., 2 (v1 = legacy 8-track synth, v2 = 16-track hybrid)
  id: string;
  name: string;
  bpm: number;
  swing: number;
  createdAt: number;
  updatedAt: number;
  tracks: TrackDefinition[]; // Always length 16 (0-7 Sample, 8-15 Synth)
  patterns: PatternData[];
  patternChain: string[];
  songArrangement: { patternId: string; repeats: number }[];
  modMatrix: ModMatrixSlot[];
  busFx: Record<string, Record<string, number>>;
}

// IndexedDB Store Interfaces
export interface StoredSampleBlob {
  sampleId: string;      // Content hash or UUID for deduplication
  name: string;
  mimeType: string;      // e.g., 'audio/wav', 'audio/ogg'
  sampleRate: number;    // Normalized to 44100
  channels: number;      // 1 (mono) or 2 (stereo)
  duration: number;      // Seconds (max 30s guardrail)
  sizeBytes: number;
  tags: PresetCategoryTag[];
  isFactory: boolean;
  createdAt: number;
  blob: Blob;
}

export interface StoredSampleKit {
  kitId: string;
  name: string;
  description?: string;
  tags: PresetCategoryTag[];
  isFactory: boolean;
  createdAt: number;
  slots: {
    trackIndex: number; // 0-7
    sampleId: string;
    config: Omit<SampleTrackConfig, 'sampleId'>;
  }[];
}

export interface StoredSynthPreset {
  presetId: string;
  name: string;
  tags: PresetCategoryTag[];
  isFactory: boolean;
  createdAt: number;
  params: Record<string, number | string | boolean>;
}
