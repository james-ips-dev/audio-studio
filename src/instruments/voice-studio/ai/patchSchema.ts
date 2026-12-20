import { Type, type Schema } from '@google/genai';
import { z } from 'zod';
import type { SongPatch } from '../state/types';

const NOTE_REGEX = /^[A-Ga-g][#bB]?-?\d$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const stepNoteSchema = z.object({
  step: z.number().int().min(0).max(15),
  note: z.string().regex(NOTE_REGEX),
  lengthSteps: z.number().int().min(1).max(16),
  velocity: z.number().min(0.05).max(1.0),
});

const drumArraySchema = z.array(z.number().min(0).max(1)).length(16);

export const songPatchZodSchema = z.object({
  summary: z.string().max(140).optional(),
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
      kick: drumArraySchema.optional(),
      snare: drumArraySchema.optional(),
      hihat: drumArraySchema.optional(),
      perc: drumArraySchema.optional(),
    })
    .optional(),
  mutes: z
    .object({
      chords: z.boolean().optional(),
      bassline: z.boolean().optional(),
      melody: z.boolean().optional(),
      drums: z.boolean().optional(),
    })
    .optional(),
  soundDesign: z
    .object({
      chordPreset: z
        .enum(['warmPad', 'electricPiano', 'analogBrass', 'glassPluck'])
        .optional(),
      bassPreset: z
        .enum(['acidBass', 'subBass', 'fmDonk', 'reeseBass'])
        .optional(),
      leadPreset: z
        .enum(['pluck', 'syncLead', 'bellFm', 'softFlute'])
        .optional(),
      filterCutoff: z.number().min(180).max(14000).optional(),
      filterResonance: z.number().min(0.5).max(12).optional(),
      delaySend: z.number().min(0).max(0.75).optional(),
      reverbWet: z.number().min(0).max(0.8).optional(),
    })
    .optional(),
  visuals: z
    .object({
      geometry: z
        .enum(['neonGrid', 'cyberSphere', 'crystalRings', 'starTunnel'])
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
  },
  required: ['step', 'note', 'lengthSteps', 'velocity'],
};

export const geminiSongPatchResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Short 1-line summary of the musical/visual change (max 12 words)',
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
      },
    },
    soundDesign: {
      type: Type.OBJECT,
      properties: {
        chordPreset: {
          type: Type.STRING,
          enum: ['warmPad', 'electricPiano', 'analogBrass', 'glassPluck'],
        },
        bassPreset: {
          type: Type.STRING,
          enum: ['acidBass', 'subBass', 'fmDonk', 'reeseBass'],
        },
        leadPreset: {
          type: Type.STRING,
          enum: ['pluck', 'syncLead', 'bellFm', 'softFlute'],
        },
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
          enum: ['neonGrid', 'cyberSphere', 'crystalRings', 'starTunnel'],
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
