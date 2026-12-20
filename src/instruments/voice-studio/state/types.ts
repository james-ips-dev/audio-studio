export interface StepNoteEvent {
  step: number;        // Integer 0..15 (16th-note position within 1 bar)
  note: string;        // MIDI note name, e.g., "C3", "D#4", "F4"
  lengthSteps: number; // Duration in 16th-note steps (1..16)
  velocity: number;    // 0.05..1.0
}

export type ScaleType =
  | 'minor'
  | 'major'
  | 'dorian'
  | 'phrygian'
  | 'pentatonicMinor';

export type ChordSynthPreset =
  | 'warmPad'
  | 'electricPiano'
  | 'analogBrass'
  | 'glassPluck';

export type BassSynthPreset =
  | 'acidBass'
  | 'subBass'
  | 'fmDonk'
  | 'reeseBass';

export type LeadSynthPreset =
  | 'pluck'
  | 'syncLead'
  | 'bellFm'
  | 'softFlute';

export type CameraMode =
  | 'orbit'
  | 'pulse'
  | 'flythrough'
  | 'kaleidoscope';

export type GeometryPreset =
  | 'neonGrid'
  | 'cyberSphere'
  | 'crystalRings'
  | 'starTunnel';

export interface DrumPatterns {
  kick: number[];  // Length-16 array of velocities (0 = off, 0.1..1.0 = hit)
  snare: number[]; // Length-16 array
  hihat: number[]; // Length-16 array
  perc: number[];  // Length-16 array (clap / rim / accent)
}

export interface TrackMutes {
  chords: boolean;
  bassline: boolean;
  melody: boolean;
  drums: boolean;
}

export interface TrackVolumes {
  chords: number;   // 0.0..1.0
  bassline: number; // 0.0..1.0
  melody: number;   // 0.0..1.0
  drums: number;    // 0.0..1.0
}

export interface SongState {
  transport: {
    bpm: number;          // Clamped 60..180
    swing: number;        // Clamped 0.0..0.5
    rootNote: string;     // e.g., "C", "D#", "F", "A"
    scale: ScaleType;
    isPlaying: boolean;
    masterVolume: number; // 0.0..1.0
  };
  tracks: {
    chords: StepNoteEvent[];
    bassline: StepNoteEvent[];
    melody: StepNoteEvent[];
    drums: DrumPatterns;
    mutes: TrackMutes;
    volumes: TrackVolumes;
  };
  soundDesign: {
    chordPreset: ChordSynthPreset;
    bassPreset: BassSynthPreset;
    leadPreset: LeadSynthPreset;
    filterCutoff: number;    // Hz (180..14000)
    filterResonance: number; // Q (0.5..12.0)
    delaySend: number;       // 0.0..0.75
    reverbWet: number;       // 0.0..0.80
  };
  visuals: {
    geometry: GeometryPreset;
    primaryColor: string;   // "#RRGGBB"
    secondaryColor: string; // "#RRGGBB"
    cameraMode: CameraMode;
    reactivity: number;     // 0.1..2.0
    bloomIntensity: number; // 0.0..1.5
  };
}

export interface SongPatch {
  transport?: Partial<SongState['transport']>;
  chords?: StepNoteEvent[];
  bassline?: StepNoteEvent[];
  melody?: StepNoteEvent[];
  drums?: Partial<DrumPatterns>;
  mutes?: Partial<TrackMutes>;
  volumes?: Partial<TrackVolumes>;
  soundDesign?: Partial<SongState['soundDesign']>;
  visuals?: Partial<SongState['visuals']>;
  summary?: string;
}

export interface FftBandEnergy {
  subBass: number; // 0..1 (20-120 Hz)
  mid: number;     // 0..1 (120-2000 Hz)
  high: number;    // 0..1 (2000-12000 Hz)
  rms: number;     // 0..1 overall level
}

export interface PatchHistoryEntry {
  id: string;
  timestamp: number;
  prompt: string;
  summary: string;
  latencyMs: number | null;
  source: 'preset' | 'text' | 'voice' | 'hum';
}

export interface FactoryScenePreset {
  id: string;
  nameEn: string;
  nameJa: string;
  badge: string;
  state: SongState;
}

export type KeyStatus = 'unconfigured' | 'verifying' | 'ready' | 'error';

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function normalizeStepArray(arr: number[] | undefined, fallback: number[]): number[] {
  if (!Array.isArray(arr)) return [...fallback];
  const out = new Array<number>(16).fill(0);
  for (let i = 0; i < 16; i++) {
    const raw = arr[i];
    out[i] = typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 0, 1) : 0;
  }
  return out;
}

function normalizeNoteEvents(events: StepNoteEvent[] | undefined): StepNoteEvent[] {
  if (!Array.isArray(events)) return [];
  return events
    .filter((ev) => ev && typeof ev.note === 'string')
    .slice(0, 48)
    .map((ev) => ({
      step: Math.round(clamp(ev.step, 0, 15)),
      note: ev.note.trim(),
      lengthSteps: Math.round(clamp(ev.lengthSteps, 1, 16)),
      velocity: clamp(ev.velocity, 0.05, 1.0),
    }));
}

export function cloneSongState(state: SongState): SongState {
  return {
    transport: { ...state.transport },
    tracks: {
      chords: state.tracks.chords.map((n) => ({ ...n })),
      bassline: state.tracks.bassline.map((n) => ({ ...n })),
      melody: state.tracks.melody.map((n) => ({ ...n })),
      drums: {
        kick: [...state.tracks.drums.kick],
        snare: [...state.tracks.drums.snare],
        hihat: [...state.tracks.drums.hihat],
        perc: [...state.tracks.drums.perc],
      },
      mutes: { ...state.tracks.mutes },
      volumes: { ...state.tracks.volumes },
    },
    soundDesign: { ...state.soundDesign },
    visuals: { ...state.visuals },
  };
}

export function applySongPatch(prev: SongState, patch: SongPatch): SongState {
  const next = cloneSongState(prev);

  if (patch.transport) {
    if (patch.transport.bpm !== undefined) {
      next.transport.bpm = clamp(patch.transport.bpm, 60, 180);
    }
    if (patch.transport.swing !== undefined) {
      next.transport.swing = clamp(patch.transport.swing, 0, 0.5);
    }
    if (patch.transport.rootNote !== undefined) {
      next.transport.rootNote = patch.transport.rootNote;
    }
    if (patch.transport.scale !== undefined) {
      next.transport.scale = patch.transport.scale;
    }
    if (patch.transport.isPlaying !== undefined) {
      next.transport.isPlaying = Boolean(patch.transport.isPlaying);
    }
    if (patch.transport.masterVolume !== undefined) {
      next.transport.masterVolume = clamp(patch.transport.masterVolume, 0, 1);
    }
  }

  if (patch.chords !== undefined) {
    next.tracks.chords = normalizeNoteEvents(patch.chords);
  }
  if (patch.bassline !== undefined) {
    next.tracks.bassline = normalizeNoteEvents(patch.bassline);
  }
  if (patch.melody !== undefined) {
    next.tracks.melody = normalizeNoteEvents(patch.melody);
  }

  if (patch.drums) {
    next.tracks.drums = {
      kick: normalizeStepArray(patch.drums.kick, next.tracks.drums.kick),
      snare: normalizeStepArray(patch.drums.snare, next.tracks.drums.snare),
      hihat: normalizeStepArray(patch.drums.hihat, next.tracks.drums.hihat),
      perc: normalizeStepArray(patch.drums.perc, next.tracks.drums.perc),
    };
  }

  if (patch.mutes) {
    next.tracks.mutes = {
      ...next.tracks.mutes,
      ...patch.mutes,
    };
  }

  if (patch.volumes) {
    next.tracks.volumes = {
      chords:
        patch.volumes.chords !== undefined
          ? clamp(patch.volumes.chords, 0, 1)
          : next.tracks.volumes.chords,
      bassline:
        patch.volumes.bassline !== undefined
          ? clamp(patch.volumes.bassline, 0, 1)
          : next.tracks.volumes.bassline,
      melody:
        patch.volumes.melody !== undefined
          ? clamp(patch.volumes.melody, 0, 1)
          : next.tracks.volumes.melody,
      drums:
        patch.volumes.drums !== undefined
          ? clamp(patch.volumes.drums, 0, 1)
          : next.tracks.volumes.drums,
    };
  }

  if (patch.soundDesign) {
    const sd = patch.soundDesign;
    if (sd.chordPreset !== undefined) next.soundDesign.chordPreset = sd.chordPreset;
    if (sd.bassPreset !== undefined) next.soundDesign.bassPreset = sd.bassPreset;
    if (sd.leadPreset !== undefined) next.soundDesign.leadPreset = sd.leadPreset;
    if (sd.filterCutoff !== undefined) {
      next.soundDesign.filterCutoff = clamp(sd.filterCutoff, 180, 14000);
    }
    if (sd.filterResonance !== undefined) {
      next.soundDesign.filterResonance = clamp(sd.filterResonance, 0.5, 12);
    }
    if (sd.delaySend !== undefined) {
      next.soundDesign.delaySend = clamp(sd.delaySend, 0, 0.75);
    }
    if (sd.reverbWet !== undefined) {
      next.soundDesign.reverbWet = clamp(sd.reverbWet, 0, 0.8);
    }
  }

  if (patch.visuals) {
    const vis = patch.visuals;
    if (vis.geometry !== undefined) next.visuals.geometry = vis.geometry;
    if (vis.primaryColor !== undefined) next.visuals.primaryColor = vis.primaryColor;
    if (vis.secondaryColor !== undefined) next.visuals.secondaryColor = vis.secondaryColor;
    if (vis.cameraMode !== undefined) next.visuals.cameraMode = vis.cameraMode;
    if (vis.reactivity !== undefined) {
      next.visuals.reactivity = clamp(vis.reactivity, 0.1, 2.0);
    }
    if (vis.bloomIntensity !== undefined) {
      next.visuals.bloomIntensity = clamp(vis.bloomIntensity, 0, 1.5);
    }
  }

  return next;
}
