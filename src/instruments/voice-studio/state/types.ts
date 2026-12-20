export interface StepNoteEvent {
  step: number;        // Integer 0..15 (16th-note position within 1 bar)
  note: string;        // MIDI note name, e.g., "C3", "D#4", "F4"
  lengthSteps: number; // Duration in 16th-note steps (1..16)
  velocity: number;    // 0.05..1.0
  glide?: boolean;     // Optional acid/mono slide
}

export type ScaleType =
  | 'minor'
  | 'major'
  | 'dorian'
  | 'phrygian'
  | 'pentatonicMinor';

// All 16 Groovebox Synth & Drum Hardware Engines
export type DrumEngineId = 'tr-909' | 'tr-808' | 'linndrum' | 'pro-synth';

export type MelodicEngineId =
  | 'pro-synth'
  | 'tb-303'
  | 'sh-101'
  | 'minimoog-d'
  | 'bass-station-2'
  | 'juno-106'
  | 'jupiter-8'
  | 'prophet-5'
  | 'oberheim-obxa'
  | 'korg-ms20'
  | 'korg-ms2000'
  | 'arp-odyssey'
  | 'yamaha-dx7';

export type GrooveboxEngineId = DrumEngineId | MelodicEngineId;

export type DrumPercVoice =
  | 'cp'
  | 'rs'
  | 'cb'
  | 'tamb'
  | 'cabasa'
  | 'lt'
  | 'mt'
  | 'ht'
  | 'cr'
  | 'rd';

export type CustomOscWave =
  | 'sine'
  | 'triangle'
  | 'sawtooth'
  | 'square'
  | 'pwm'
  | 'supersaw';

export interface CustomTrackSynthParams {
  wave1?: CustomOscWave;
  wave2?: CustomOscWave;
  osc2Mix?: number;    // 0..1
  subLevel?: number;   // 0..1
  noiseLevel?: number; // 0..0.6
  cutoff?: number;     // 60..16000 Hz
  resonance?: number;  // 0.5..16 Q
  envMod?: number;     // 0..1
  fmDepth?: number;    // 0..1
  attack?: number;     // 0.002..1.5 s
  decay?: number;      // 0.04..2.5 s
  sustain?: number;    // 0..1
  release?: number;    // 0.02..2.0 s
  detune?: number;     // 0..60 cents
  glideMs?: number;    // 0..300 ms
  drive?: number;      // 0..1
}

export interface CustomDrumParams {
  tune?: number;          // -12..+12 semitones
  decay?: number;         // 0.08..1.0
  tone?: number;          // 0..1
  drive?: number;         // 0..1
  percVoice?: DrumPercVoice;
}

export type ArpMode = 'up' | 'down' | 'upDown' | 'random';
export type ArpRate = '8n' | '16n' | '32n';
export type ArpTarget = 'melody' | 'chords';

export interface ArpState {
  enabled: boolean;
  target: ArpTarget;
  mode: ArpMode;
  rate: ArpRate;
  octaves: 1 | 2 | 3;
  gate: number; // 0.15..1.0
}

export type MasterFilterType = 'lowpass' | 'highpass' | 'bandpass';
export type DelayStyle = 'pingPong' | 'tapeEcho';

export interface FxRackState {
  filterType: MasterFilterType;
  drive: number;       // 0..1 (bypassed when < 0.01)
  bitcrush: number;    // 0..1 (bypassed when < 0.01)
  phaserWet: number;   // 0..0.85 (bypassed when < 0.01)
  phaserRate: number;  // 0.1..6.0 Hz
  flangerWet: number;  // 0..0.85 (bypassed when < 0.01)
  flangerRate: number; // 0.1..5.0 Hz
  delayMode: DelayStyle;
}

export type TtsVoiceName =
  | 'Kore'
  | 'Puck'
  | 'Charon'
  | 'Fenrir'
  | 'Aoede'
  | 'Zephyr';

export type VocalChopMode = 'oneshot' | 'sliced';

export interface VocalTrackState {
  phrase: string;          // Spoken/sung phrase synthesized via Gemini TTS
  voice: TtsVoiceName;     // Prebuilt speaker voice
  steps: number[];         // Length-16 trigger/velocity array (0 = off, 0.1..1.0 = hit)
  chopMode: VocalChopMode; // 'oneshot' triggers phrase, 'sliced' slices syllables across active steps
  pitchSemis: number;      // -12..+12 semitones
}

// Legacy v1 preset aliases kept optional for backward-compatible JSON import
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
  | 'starTunnel'
  | 'gradientTunnel';

export interface DrumPatterns {
  kick: number[];  // Length-16 array of velocities (0 = off, 0.1..1.0 = hit)
  snare: number[]; // Length-16 array
  hihat: number[]; // Length-16 array
  perc: number[];  // Length-16 array
}

export interface TrackMutes {
  chords: boolean;
  bassline: boolean;
  melody: boolean;
  drums: boolean;
  vocals: boolean;
}

export interface TrackVolumes {
  chords: number;   // 0.0..1.0
  bassline: number; // 0.0..1.0
  melody: number;   // 0.0..1.0
  drums: number;    // 0.0..1.0
  vocals: number;   // 0.0..1.0
}

export interface TrackEngines {
  drums: DrumEngineId;
  bassline: MelodicEngineId;
  chords: MelodicEngineId;
  melody: MelodicEngineId;
}

export interface TrackCustomParamsMap {
  drums: CustomDrumParams;
  bassline: CustomTrackSynthParams;
  chords: CustomTrackSynthParams;
  melody: CustomTrackSynthParams;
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
    vocals: VocalTrackState;
    mutes: TrackMutes;
    volumes: TrackVolumes;
  };
  engines: TrackEngines;
  synthParams: TrackCustomParamsMap;
  arp: ArpState;
  fx: FxRackState;
  soundDesign: {
    chordPreset?: ChordSynthPreset;
    bassPreset?: BassSynthPreset;
    leadPreset?: LeadSynthPreset;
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
  vocals?: Partial<VocalTrackState>;
  mutes?: Partial<TrackMutes>;
  volumes?: Partial<TrackVolumes>;
  engines?: Partial<TrackEngines>;
  synthParams?: {
    drums?: Partial<CustomDrumParams>;
    bassline?: Partial<CustomTrackSynthParams>;
    chords?: Partial<CustomTrackSynthParams>;
    melody?: Partial<CustomTrackSynthParams>;
  };
  arp?: Partial<ArpState>;
  fx?: Partial<FxRackState>;
  soundDesign?: Partial<SongState['soundDesign']>;
  visuals?: Partial<SongState['visuals']>;
  summary?: string;
}

export interface FftBandEnergy {
  subBass: number; // 0..1 (20-140 Hz)
  mid: number;     // 0..1 (140-2200 Hz)
  high: number;    // 0..1 (2200-12500 Hz)
  rms: number;     // 0..1 overall level
  drums: number;   // 0..1 per-part impulse envelope
  bass: number;    // 0..1 per-part impulse envelope
  chords: number;  // 0..1 per-part impulse envelope
  lead: number;    // 0..1 per-part impulse envelope
  vocals: number;  // 0..1 per-part impulse envelope
}

export interface PatchHistoryEntry {
  id: string;
  timestamp: number;
  prompt: string;
  summary: string;
  latencyMs: number | null;
  source: 'preset' | 'text' | 'voice' | 'hum' | 'tts';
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

export function normalizeStepArray(
  arr: number[] | undefined,
  fallback: number[]
): number[] {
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
      ...(ev.glide !== undefined ? { glide: Boolean(ev.glide) } : {}),
    }));
}

function sanitizeSynthParams(
  prev: CustomTrackSynthParams,
  patch?: Partial<CustomTrackSynthParams>
): CustomTrackSynthParams {
  if (!patch) return { ...prev };
  const out: CustomTrackSynthParams = { ...prev };
  if (patch.wave1 !== undefined) out.wave1 = patch.wave1;
  if (patch.wave2 !== undefined) out.wave2 = patch.wave2;
  if (patch.osc2Mix !== undefined) out.osc2Mix = clamp(patch.osc2Mix, 0, 1);
  if (patch.subLevel !== undefined) out.subLevel = clamp(patch.subLevel, 0, 1);
  if (patch.noiseLevel !== undefined) out.noiseLevel = clamp(patch.noiseLevel, 0, 0.6);
  if (patch.cutoff !== undefined) out.cutoff = clamp(patch.cutoff, 60, 16000);
  if (patch.resonance !== undefined) out.resonance = clamp(patch.resonance, 0.5, 16);
  if (patch.envMod !== undefined) out.envMod = clamp(patch.envMod, 0, 1);
  if (patch.fmDepth !== undefined) out.fmDepth = clamp(patch.fmDepth, 0, 1);
  if (patch.attack !== undefined) out.attack = clamp(patch.attack, 0.002, 1.5);
  if (patch.decay !== undefined) out.decay = clamp(patch.decay, 0.04, 2.5);
  if (patch.sustain !== undefined) out.sustain = clamp(patch.sustain, 0, 1);
  if (patch.release !== undefined) out.release = clamp(patch.release, 0.02, 2.0);
  if (patch.detune !== undefined) out.detune = clamp(patch.detune, 0, 60);
  if (patch.glideMs !== undefined) out.glideMs = clamp(patch.glideMs, 0, 300);
  if (patch.drive !== undefined) out.drive = clamp(patch.drive, 0, 1);
  return out;
}

function sanitizeDrumParams(
  prev: CustomDrumParams,
  patch?: Partial<CustomDrumParams>
): CustomDrumParams {
  if (!patch) return { ...prev };
  const out: CustomDrumParams = { ...prev };
  if (patch.tune !== undefined) out.tune = clamp(patch.tune, -12, 12);
  if (patch.decay !== undefined) out.decay = clamp(patch.decay, 0.08, 1);
  if (patch.tone !== undefined) out.tone = clamp(patch.tone, 0, 1);
  if (patch.drive !== undefined) out.drive = clamp(patch.drive, 0, 1);
  if (patch.percVoice !== undefined) out.percVoice = patch.percVoice;
  return out;
}

export const DEFAULT_VOCAL_STATE: VocalTrackState = {
  phrase: 'Welcome to the cyber horizon',
  voice: 'Kore',
  steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  chopMode: 'sliced',
  pitchSemis: 0,
};

export const DEFAULT_ARP_STATE: ArpState = {
  enabled: false,
  target: 'chords',
  mode: 'upDown',
  rate: '16n',
  octaves: 2,
  gate: 0.6,
};

export const DEFAULT_FX_STATE: FxRackState = {
  filterType: 'lowpass',
  drive: 0,
  bitcrush: 0,
  phaserWet: 0,
  phaserRate: 0.7,
  flangerWet: 0,
  flangerRate: 0.35,
  delayMode: 'pingPong',
};

export const DEFAULT_ENGINES: TrackEngines = {
  drums: 'tr-909',
  bassline: 'sh-101',
  chords: 'yamaha-dx7',
  melody: 'juno-106',
};

/**
 * Ensures any v1.0 saved session or partial imported JSON has all v2.0 fields populated.
 */
export function migrateToV2SongState(
  raw: Partial<SongState> & Pick<SongState, 'transport' | 'tracks' | 'soundDesign' | 'visuals'>,
  fallback: SongState
): SongState {
  const base = cloneSongState(fallback);
  return {
    transport: {
      ...base.transport,
      ...raw.transport,
    },
    tracks: {
      chords: normalizeNoteEvents(raw.tracks?.chords ?? base.tracks.chords),
      bassline: normalizeNoteEvents(raw.tracks?.bassline ?? base.tracks.bassline),
      melody: normalizeNoteEvents(raw.tracks?.melody ?? base.tracks.melody),
      drums: {
        kick: normalizeStepArray(raw.tracks?.drums?.kick, base.tracks.drums.kick),
        snare: normalizeStepArray(raw.tracks?.drums?.snare, base.tracks.drums.snare),
        hihat: normalizeStepArray(raw.tracks?.drums?.hihat, base.tracks.drums.hihat),
        perc: normalizeStepArray(raw.tracks?.drums?.perc, base.tracks.drums.perc),
      },
      vocals: {
        ...DEFAULT_VOCAL_STATE,
        ...(raw.tracks?.vocals ?? {}),
        steps: normalizeStepArray(
          raw.tracks?.vocals?.steps,
          DEFAULT_VOCAL_STATE.steps
        ),
      },
      mutes: {
        ...base.tracks.mutes,
        ...(raw.tracks?.mutes ?? {}),
      },
      volumes: {
        ...base.tracks.volumes,
        ...(raw.tracks?.volumes ?? {}),
      },
    },
    engines: {
      ...DEFAULT_ENGINES,
      ...(raw.engines ?? {}),
    },
    synthParams: {
      drums: sanitizeDrumParams({}, raw.synthParams?.drums),
      bassline: sanitizeSynthParams({}, raw.synthParams?.bassline),
      chords: sanitizeSynthParams({}, raw.synthParams?.chords),
      melody: sanitizeSynthParams({}, raw.synthParams?.melody),
    },
    arp: {
      ...DEFAULT_ARP_STATE,
      ...(raw.arp ?? {}),
    },
    fx: {
      ...DEFAULT_FX_STATE,
      ...(raw.fx ?? {}),
    },
    soundDesign: {
      ...base.soundDesign,
      ...raw.soundDesign,
    },
    visuals: {
      ...base.visuals,
      ...raw.visuals,
    },
  };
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
      vocals: {
        ...state.tracks.vocals,
        steps: [...state.tracks.vocals.steps],
      },
      mutes: { ...state.tracks.mutes },
      volumes: { ...state.tracks.volumes },
    },
    engines: { ...state.engines },
    synthParams: {
      drums: { ...state.synthParams.drums },
      bassline: { ...state.synthParams.bassline },
      chords: { ...state.synthParams.chords },
      melody: { ...state.synthParams.melody },
    },
    arp: { ...state.arp },
    fx: { ...state.fx },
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

  if (patch.vocals) {
    if (patch.vocals.phrase !== undefined && patch.vocals.phrase.trim()) {
      next.tracks.vocals.phrase = patch.vocals.phrase.trim().slice(0, 120);
    }
    if (patch.vocals.voice !== undefined) {
      next.tracks.vocals.voice = patch.vocals.voice;
    }
    if (patch.vocals.steps !== undefined) {
      next.tracks.vocals.steps = normalizeStepArray(
        patch.vocals.steps,
        next.tracks.vocals.steps
      );
    }
    if (patch.vocals.chopMode !== undefined) {
      next.tracks.vocals.chopMode = patch.vocals.chopMode;
    }
    if (patch.vocals.pitchSemis !== undefined) {
      next.tracks.vocals.pitchSemis = clamp(patch.vocals.pitchSemis, -12, 12);
    }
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
      vocals:
        patch.volumes.vocals !== undefined
          ? clamp(patch.volumes.vocals, 0, 1)
          : next.tracks.volumes.vocals,
    };
  }

  if (patch.engines) {
    if (patch.engines.drums !== undefined) next.engines.drums = patch.engines.drums;
    if (patch.engines.bassline !== undefined) {
      next.engines.bassline = patch.engines.bassline;
    }
    if (patch.engines.chords !== undefined) next.engines.chords = patch.engines.chords;
    if (patch.engines.melody !== undefined) next.engines.melody = patch.engines.melody;
  }

  if (patch.synthParams) {
    next.synthParams = {
      drums: sanitizeDrumParams(next.synthParams.drums, patch.synthParams.drums),
      bassline: sanitizeSynthParams(
        next.synthParams.bassline,
        patch.synthParams.bassline
      ),
      chords: sanitizeSynthParams(next.synthParams.chords, patch.synthParams.chords),
      melody: sanitizeSynthParams(next.synthParams.melody, patch.synthParams.melody),
    };
  }

  if (patch.arp) {
    if (patch.arp.enabled !== undefined) next.arp.enabled = Boolean(patch.arp.enabled);
    if (patch.arp.target !== undefined) next.arp.target = patch.arp.target;
    if (patch.arp.mode !== undefined) next.arp.mode = patch.arp.mode;
    if (patch.arp.rate !== undefined) next.arp.rate = patch.arp.rate;
    if (
      patch.arp.octaves === 1 ||
      patch.arp.octaves === 2 ||
      patch.arp.octaves === 3
    ) {
      next.arp.octaves = patch.arp.octaves;
    }
    if (patch.arp.gate !== undefined) next.arp.gate = clamp(patch.arp.gate, 0.15, 1.0);
  }

  if (patch.fx) {
    if (patch.fx.filterType !== undefined) next.fx.filterType = patch.fx.filterType;
    if (patch.fx.drive !== undefined) next.fx.drive = clamp(patch.fx.drive, 0, 1);
    if (patch.fx.bitcrush !== undefined) {
      next.fx.bitcrush = clamp(patch.fx.bitcrush, 0, 1);
    }
    if (patch.fx.phaserWet !== undefined) {
      next.fx.phaserWet = clamp(patch.fx.phaserWet, 0, 0.85);
    }
    if (patch.fx.phaserRate !== undefined) {
      next.fx.phaserRate = clamp(patch.fx.phaserRate, 0.1, 6.0);
    }
    if (patch.fx.flangerWet !== undefined) {
      next.fx.flangerWet = clamp(patch.fx.flangerWet, 0, 0.85);
    }
    if (patch.fx.flangerRate !== undefined) {
      next.fx.flangerRate = clamp(patch.fx.flangerRate, 0.1, 5.0);
    }
    if (patch.fx.delayMode !== undefined) next.fx.delayMode = patch.fx.delayMode;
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
