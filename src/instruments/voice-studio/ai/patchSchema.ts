import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import type { SongPatch } from '../state/types';

const NOTE_REGEX = /^[A-Ga-g][#bB]?-?\d$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const DRUM_ENGINE_VALUES = ['tr-909', 'tr-808', 'linndrum', 'pro-synth'] as const;

const MELODIC_ENGINE_VALUES = [
  'pro-synth',
  'tb-303',
  'sh-101',
  'minimoog-d',
  'bass-station-2',
  'juno-106',
  'jupiter-8',
  'prophet-5',
  'oberheim-obxa',
  'korg-ms20',
  'korg-ms2000',
  'arp-odyssey',
  'yamaha-dx7',
] as const;

const OSC_WAVE_VALUES = [
  'sine',
  'triangle',
  'sawtooth',
  'square',
  'pwm',
  'supersaw',
] as const;

const TTS_VOICE_VALUES = [
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Aoede',
  'Zephyr',
] as const;

const PERC_VOICE_VALUES = [
  'cp',
  'rs',
  'cb',
  'tamb',
  'cabasa',
  'lt',
  'mt',
  'ht',
  'cr',
  'rd',
] as const;

const stepNoteSchema = z.object({
  step: z.number().int().min(0).max(15),
  note: z.string().regex(NOTE_REGEX),
  lengthSteps: z.number().int().min(1).max(16),
  velocity: z.number().min(0.05).max(1.0),
  glide: z.boolean().optional(),
});

// Resilient 16-step array normalizer (pads/truncates if the model emits != 16 items)
const step16ArraySchema = z
  .array(z.number())
  .min(1)
  .max(32)
  .transform((arr) => {
    const out = new Array<number>(16).fill(0);
    for (let i = 0; i < 16; i++) {
      const v = arr[i % arr.length] ?? 0;
      out[i] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
    }
    return out;
  });

const customTrackSynthSchema = z.object({
  wave1: z.enum(OSC_WAVE_VALUES).optional(),
  wave2: z.enum(OSC_WAVE_VALUES).optional(),
  osc2Mix: z.number().min(0).max(1).optional(),
  subLevel: z.number().min(0).max(1).optional(),
  noiseLevel: z.number().min(0).max(0.6).optional(),
  cutoff: z.number().min(60).max(16000).optional(),
  resonance: z.number().min(0.5).max(16).optional(),
  envMod: z.number().min(0).max(1).optional(),
  fmDepth: z.number().min(0).max(1).optional(),
  attack: z.number().min(0.002).max(1.5).optional(),
  decay: z.number().min(0.04).max(2.5).optional(),
  sustain: z.number().min(0).max(1).optional(),
  release: z.number().min(0.02).max(2.0).optional(),
  detune: z.number().min(0).max(60).optional(),
  glideMs: z.number().min(0).max(300).optional(),
  drive: z.number().min(0).max(1).optional(),
});

export const songPatchZodSchema = z.object({
  summary: z.string().max(160).optional(),
  transport: z
    .object({
      bpm: z.number().min(60).max(180).optional(),
      swing: z.number().min(0).max(0.5).optional(),
      rootNote: z
        .enum(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])
        .optional(),
      scale: z
        .enum(['minor', 'major', 'dorian', 'phrygian', 'pentatonicMinor'])
        .optional(),
    })
    .optional(),
  chords: z.array(stepNoteSchema).max(48).optional(),
  bassline: z.array(stepNoteSchema).max(32).optional(),
  melody: z.array(stepNoteSchema).max(32).optional(),
  drums: z
    .object({
      kick: step16ArraySchema.optional(),
      snare: step16ArraySchema.optional(),
      hihat: step16ArraySchema.optional(),
      perc: step16ArraySchema.optional(),
    })
    .optional(),
  vocals: z
    .object({
      phrase: z.string().min(1).max(120).optional(),
      voice: z.enum(TTS_VOICE_VALUES).optional(),
      steps: step16ArraySchema.optional(),
      chopMode: z.enum(['oneshot', 'sliced']).optional(),
      pitchSemis: z.number().min(-12).max(12).optional(),
    })
    .optional(),
  mutes: z
    .object({
      chords: z.boolean().optional(),
      bassline: z.boolean().optional(),
      melody: z.boolean().optional(),
      drums: z.boolean().optional(),
      vocals: z.boolean().optional(),
    })
    .optional(),
  engines: z
    .object({
      drums: z.enum(DRUM_ENGINE_VALUES).optional(),
      bassline: z.enum(MELODIC_ENGINE_VALUES).optional(),
      chords: z.enum(MELODIC_ENGINE_VALUES).optional(),
      melody: z.enum(MELODIC_ENGINE_VALUES).optional(),
    })
    .optional(),
  synthParams: z
    .object({
      drums: z
        .object({
          tune: z.number().min(-12).max(12).optional(),
          decay: z.number().min(0.08).max(1).optional(),
          tone: z.number().min(0).max(1).optional(),
          drive: z.number().min(0).max(1).optional(),
          percVoice: z.enum(PERC_VOICE_VALUES).optional(),
        })
        .optional(),
      bassline: customTrackSynthSchema.optional(),
      chords: customTrackSynthSchema.optional(),
      melody: customTrackSynthSchema.optional(),
    })
    .optional(),
  arp: z
    .object({
      enabled: z.boolean().optional(),
      target: z.enum(['melody', 'chords']).optional(),
      mode: z.enum(['up', 'down', 'upDown', 'random']).optional(),
      rate: z.enum(['8n', '16n', '32n']).optional(),
      octaves: z
        .number()
        .int()
        .min(1)
        .max(3)
        .transform((v) => (v === 1 ? 1 : v === 3 ? 3 : 2) as 1 | 2 | 3)
        .optional(),
      gate: z.number().min(0.15).max(1.0).optional(),
    })
    .optional(),
  fx: z
    .object({
      filterType: z.enum(['lowpass', 'highpass', 'bandpass']).optional(),
      drive: z.number().min(0).max(1).optional(),
      bitcrush: z.number().min(0).max(1).optional(),
      phaserWet: z.number().min(0).max(0.85).optional(),
      phaserRate: z.number().min(0.1).max(6.0).optional(),
      flangerWet: z.number().min(0).max(0.85).optional(),
      flangerRate: z.number().min(0.1).max(5.0).optional(),
      delayMode: z.enum(['pingPong', 'tapeEcho']).optional(),
    })
    .optional(),
  soundDesign: z
    .object({
      filterCutoff: z.number().min(180).max(14000).optional(),
      filterResonance: z.number().min(0.5).max(12).optional(),
      delaySend: z.number().min(0).max(0.75).optional(),
      reverbWet: z.number().min(0).max(0.8).optional(),
    })
    .optional(),
  visuals: z
    .object({
      geometry: z
        .enum(['neonGrid', 'cyberSphere', 'crystalRings', 'starTunnel', 'gradientTunnel'])
        .optional(),
      primaryColor: z.string().regex(HEX_COLOR_REGEX).optional(),
      secondaryColor: z.string().regex(HEX_COLOR_REGEX).optional(),
      cameraMode: z
        .enum(['orbit', 'pulse', 'flythrough', 'kaleidoscope'])
        .optional(),
      reactivity: z.number().min(0.1).max(2.0).optional(),
      bloomIntensity: z.number().min(0).max(1.5).optional(),
    })
    .optional(),
});

const noteEventGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    step: { type: Type.INTEGER, description: 'Integer 0..15 (16th-note step in bar)' },
    note: { type: Type.STRING, description: 'MIDI note name, e.g., D3, F#4, C5' },
    lengthSteps: { type: Type.INTEGER, description: 'Duration in 16th steps (1..16)' },
    velocity: { type: Type.NUMBER, description: 'Velocity 0.05..1.0' },
    glide: { type: Type.BOOLEAN, description: 'Optional portamento/acid slide' },
  },
  required: ['step', 'note', 'lengthSteps', 'velocity'],
};

const customTrackSynthGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    wave1: { type: Type.STRING, enum: [...OSC_WAVE_VALUES] },
    wave2: { type: Type.STRING, enum: [...OSC_WAVE_VALUES] },
    osc2Mix: { type: Type.NUMBER },
    subLevel: { type: Type.NUMBER },
    noiseLevel: { type: Type.NUMBER },
    cutoff: { type: Type.NUMBER },
    resonance: { type: Type.NUMBER },
    envMod: { type: Type.NUMBER },
    fmDepth: { type: Type.NUMBER },
    attack: { type: Type.NUMBER },
    decay: { type: Type.NUMBER },
    sustain: { type: Type.NUMBER },
    release: { type: Type.NUMBER },
    detune: { type: Type.NUMBER },
    glideMs: { type: Type.NUMBER },
    drive: { type: Type.NUMBER },
  },
};

export const geminiSongPatchResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Short 1-line summary of the musical/visual change (max 14 words)',
    },
    transport: {
      type: Type.OBJECT,
      properties: {
        bpm: { type: Type.NUMBER },
        swing: { type: Type.NUMBER },
        rootNote: { type: Type.STRING },
        scale: {
          type: Type.STRING,
          enum: ['minor', 'major', 'dorian', 'phrygian', 'pentatonicMinor'],
        },
      },
    },
    engines: {
      type: Type.OBJECT,
      properties: {
        drums: { type: Type.STRING, enum: [...DRUM_ENGINE_VALUES] },
        bassline: { type: Type.STRING, enum: [...MELODIC_ENGINE_VALUES] },
        chords: { type: Type.STRING, enum: [...MELODIC_ENGINE_VALUES] },
        melody: { type: Type.STRING, enum: [...MELODIC_ENGINE_VALUES] },
      },
    },
    synthParams: {
      type: Type.OBJECT,
      properties: {
        drums: {
          type: Type.OBJECT,
          properties: {
            tune: { type: Type.NUMBER },
            decay: { type: Type.NUMBER },
            tone: { type: Type.NUMBER },
            drive: { type: Type.NUMBER },
            percVoice: { type: Type.STRING, enum: [...PERC_VOICE_VALUES] },
          },
        },
        bassline: customTrackSynthGeminiSchema,
        chords: customTrackSynthGeminiSchema,
        melody: customTrackSynthGeminiSchema,
      },
    },
    arp: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN },
        target: { type: Type.STRING, enum: ['melody', 'chords'] },
        mode: { type: Type.STRING, enum: ['up', 'down', 'upDown', 'random'] },
        rate: { type: Type.STRING, enum: ['8n', '16n', '32n'] },
        octaves: { type: Type.INTEGER },
        gate: { type: Type.NUMBER },
      },
    },
    fx: {
      type: Type.OBJECT,
      properties: {
        filterType: { type: Type.STRING, enum: ['lowpass', 'highpass', 'bandpass'] },
        drive: { type: Type.NUMBER },
        bitcrush: { type: Type.NUMBER },
        phaserWet: { type: Type.NUMBER },
        phaserRate: { type: Type.NUMBER },
        flangerWet: { type: Type.NUMBER },
        flangerRate: { type: Type.NUMBER },
        delayMode: { type: Type.STRING, enum: ['pingPong', 'tapeEcho'] },
      },
    },
    vocals: {
      type: Type.OBJECT,
      properties: {
        phrase: {
          type: Type.STRING,
          description: 'Spoken/vocal phrase to synthesize with Gemini TTS (2-10 words)',
        },
        voice: { type: Type.STRING, enum: [...TTS_VOICE_VALUES] },
        steps: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
          description: '16-step trigger velocities (0 = off, 0.4..1.0 = trigger chop)',
        },
        chopMode: { type: Type.STRING, enum: ['oneshot', 'sliced'] },
        pitchSemis: { type: Type.NUMBER },
      },
    },
    chords: { type: Type.ARRAY, items: noteEventGeminiSchema },
    bassline: { type: Type.ARRAY, items: noteEventGeminiSchema },
    melody: { type: Type.ARRAY, items: noteEventGeminiSchema },
    drums: {
      type: Type.OBJECT,
      properties: {
        kick: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        snare: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        hihat: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        perc: { type: Type.ARRAY, items: { type: Type.NUMBER } },
      },
    },
    mutes: {
      type: Type.OBJECT,
      properties: {
        chords: { type: Type.BOOLEAN },
        bassline: { type: Type.BOOLEAN },
        melody: { type: Type.BOOLEAN },
        drums: { type: Type.BOOLEAN },
        vocals: { type: Type.BOOLEAN },
      },
    },
    soundDesign: {
      type: Type.OBJECT,
      properties: {
        filterCutoff: { type: Type.NUMBER },
        filterResonance: { type: Type.NUMBER },
        delaySend: { type: Type.NUMBER },
        reverbWet: { type: Type.NUMBER },
      },
    },
    visuals: {
      type: Type.OBJECT,
      properties: {
        geometry: {
          type: Type.STRING,
          enum: ['neonGrid', 'cyberSphere', 'crystalRings', 'starTunnel', 'gradientTunnel'],
        },
        primaryColor: { type: Type.STRING },
        secondaryColor: { type: Type.STRING },
        cameraMode: {
          type: Type.STRING,
          enum: ['orbit', 'pulse', 'flythrough', 'kaleidoscope'],
        },
        reactivity: { type: Type.NUMBER },
        bloomIntensity: { type: Type.NUMBER },
      },
    },
  },
};

export function parseAndValidateSongPatch(rawJsonText: string): SongPatch {
  const parsed = JSON.parse(rawJsonText);
  const validated = songPatchZodSchema.parse(parsed);
  return validated as SongPatch;
}
