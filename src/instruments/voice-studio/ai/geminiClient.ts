import { GoogleGenAI } from '@google/genai';
import type { SongPatch, SongState } from '../state/types';
import {
  FAST_GEMINI_MODEL,
  getSavedApiKey,
  getSavedModel,
  getThinkingLevelForModel,
  sanitizePastedKey,
} from './keyStorage';
import {
  geminiSongPatchResponseSchema,
  parseAndValidateSongPatch,
} from './patchSchema';

export type GeminiErrorKind =
  | 'missing-key'
  | 'auth'
  | 'rate-limit'
  | 'network'
  | 'parse';

export class GeminiStudioError extends Error {
  public readonly kind: GeminiErrorKind;
  public readonly status?: number;

  constructor(kind: GeminiErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'GeminiStudioError';
    this.kind = kind;
    this.status = status;
  }
}

const SYSTEM_INSTRUCTION = `You are an expert electronic music producer, hardware synthesizer sound designer, and live-coding 3D VJ inside a 16-step Web Audio groovebox.
The user will give a natural-language command to modify the currently playing music, synths, arpeggiator, effects, vocal chops, and/or 3D visuals.

CAPABILITIES YOU CAN CONTROL:
1. HARDWARE ENGINES ("engines"):
   - drums: "tr-909", "tr-808", "linndrum", "pro-synth" (plus synthParams.drums.percVoice: "cp" clap, "cb" 808 cowbell, "rs" rimshot, "tamb" tambourine, "lt"/"mt"/"ht" toms, "cr" crash, "rd" ride).
   - bassline / chords / melody: "pro-synth" (custom dual-osc/supersaw/FM), "tb-303" (acid), "sh-101", "minimoog-d", "bass-station-2", "juno-106", "jupiter-8", "prophet-5", "oberheim-obxa", "korg-ms20", "korg-ms2000", "arp-odyssey", "yamaha-dx7" (FM).
2. CUSTOM SOUND DESIGN ("synthParams"):
   - Sculpt custom sounds on bassline, chords, or melody using wave1/wave2 ("sine","triangle","sawtooth","square","pwm","supersaw"), osc2Mix, subLevel, noiseLevel, cutoff (60..16000), resonance (0.5..16), envMod (0..1), fmDepth (0..1), attack, decay, sustain, release, detune (0..60), glideMs, drive (0..1).
3. ARPEGGIATOR ("arp"):
   - enabled (boolean), target ("chords" or "melody"), mode ("up","down","upDown","random"), rate ("8n","16n","32n"), octaves (1..3), gate (0.15..1.0).
4. EFFECTS RACK ("fx" & "soundDesign"):
   - fx: filterType ("lowpass","highpass","bandpass"), drive (0..1), bitcrush (0..1), phaserWet (0..0.85), phaserRate, flangerWet (0..0.85), flangerRate, delayMode ("pingPong" or "tapeEcho").
   - soundDesign: filterCutoff (180..14000), filterResonance (0.5..12), delaySend (0..0.75), reverbWet (0..0.8).
5. GEMINI TTS VOCAL CHOPS ("vocals"):
   - Whenever the user asks for a voice, vocals, chant, spoken drop, or vocal chops, set vocals.phrase (short catchy phrase, 2-8 words), vocals.voice ("Kore","Puck","Charon","Fenrir","Aoede","Zephyr"), vocals.chopMode ("oneshot" for a clean phrase drop on step 0, or "sliced" to chop syllables across multiple steps), vocals.steps (16 numbers 0..1, e.g. [0.95,0,0,0, 0,0,0.8,0, 0.9,0,0,0, 0,0,0.75,0]), and mutes.vocals: false!

RULES:
- Return ONLY a partial JSON patch containing the sections you want to change, plus a concise "summary" (under 14 words).
- All step arrays (kick, snare, hihat, perc, vocals.steps) MUST have EXACTLY 16 numbers in 0.0..1.0.
- Note events use integer "step" (0..15), MIDI note names ("D2", "F#3", "C5"), integer "lengthSteps" (1..16), and "velocity" (0.05..1.0).
- Colors must be 6-digit hex strings like "#84CC16".`;

function classifyError(err: unknown): GeminiStudioError {
  if (err instanceof GeminiStudioError) return err;

  const rawMsg = err instanceof Error ? err.message : String(err);
  const statusMatch = /\b(400|401|403|404|429|500|503)\b/.exec(rawMsg);
  const status = statusMatch ? parseInt(statusMatch[1], 10) : undefined;

  if (
    status === 401 ||
    status === 403 ||
    /api[_\s-]?key.*invalid|permission denied|unauthenticated/i.test(rawMsg)
  ) {
    return new GeminiStudioError(
      'auth',
      'Invalid or unauthorized Gemini API key. Please check your key in Settings.',
      status
    );
  }
  if (status === 429 || /rate limit|quota|resource[_\s-]?exhausted/i.test(rawMsg)) {
    return new GeminiStudioError(
      'rate-limit',
      'Gemini free-tier rate limit reached. Wait a few seconds and try again.',
      429
    );
  }
  return new GeminiStudioError('network', rawMsg || 'Request failed.', status);
}

export async function verifyGeminiApiKey(
  rawApiKey: string,
  _modelId: string = getSavedModel()
): Promise<{ ok: true } | { ok: false; error: GeminiStudioError }> {
  const apiKey = sanitizePastedKey(rawApiKey);
  if (!apiKey) {
    return {
      ok: false,
      error: new GeminiStudioError(
        'missing-key',
        'Please enter your Gemini API key.'
      ),
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const pager = await ai.models.list({ config: { pageSize: 1 } });
    for await (const _m of pager) {
      break;
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: classifyError(err) };
  }
}

export async function requestSongPatchFromGemini(
  userPrompt: string,
  currentState: SongState,
  signal?: AbortSignal
): Promise<{ patch: SongPatch; latencyMs: number }> {
  const apiKey = getSavedApiKey();
  if (!apiKey) {
    throw new GeminiStudioError(
      'missing-key',
      'No Gemini API key configured. Click "Setup Free AI Key" to connect.'
    );
  }

  const preferredModel = getSavedModel();
  const compactSnapshot = {
    transport: {
      bpm: currentState.transport.bpm,
      swing: currentState.transport.swing,
      rootNote: currentState.transport.rootNote,
      scale: currentState.transport.scale,
    },
    engines: currentState.engines,
    arp: currentState.arp,
    fx: currentState.fx,
    soundDesign: {
      filterCutoff: currentState.soundDesign.filterCutoff,
      filterResonance: currentState.soundDesign.filterResonance,
      delaySend: currentState.soundDesign.delaySend,
      reverbWet: currentState.soundDesign.reverbWet,
    },
    vocals: {
      phrase: currentState.tracks.vocals.phrase,
      voice: currentState.tracks.vocals.voice,
      chopMode: currentState.tracks.vocals.chopMode,
      activeHits: currentState.tracks.vocals.steps.map((v) => (v > 0 ? 1 : 0)),
    },
    visuals: currentState.visuals,
    mutes: currentState.tracks.mutes,
  };

  const ai = new GoogleGenAI({ apiKey });
  const promptPayload = `Current studio state:\n${JSON.stringify(compactSnapshot)}\n\nUser command: "${userPrompt.trim()}"`;

  // Automatic 503 high-demand resilience: try preferred model, then retry/fallback to low-latency Flash-Lite
  const attempts =
    preferredModel === FAST_GEMINI_MODEL
      ? [FAST_GEMINI_MODEL, FAST_GEMINI_MODEL]
      : [preferredModel, FAST_GEMINI_MODEL];

  const t0 = performance.now();
  let lastError: unknown = null;

  for (let i = 0; i < attempts.length; i++) {
    const modelId = attempts[i];
    try {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: promptPayload,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: geminiSongPatchResponseSchema,
          maxOutputTokens: 2048,
          abortSignal: signal,
          thinkingConfig: {
            thinkingLevel: getThinkingLevelForModel(modelId) as never,
          },
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new GeminiStudioError('parse', 'Gemini returned an empty response.');
      }

      let patch: SongPatch;
      try {
        patch = parseAndValidateSongPatch(text);
      } catch {
        throw new GeminiStudioError(
          'parse',
          'AI response did not match the valid music patch schema. Try rephrasing.'
        );
      }

      const latencyMs = Math.round(performance.now() - t0);
      return { patch, latencyMs };
    } catch (err) {
      lastError = err;
      if (signal?.aborted) break;
      const msg = err instanceof Error ? err.message : String(err);
      const isTemporary503 = /\b503\b|unavailable|high demand/i.test(msg);
      if (isTemporary503 && i < attempts.length - 1) {
        await new Promise<void>((r) => window.setTimeout(r, 320));
        continue;
      }
      break;
    }
  }

  console.error('[VOICE 3D STUDIO] Gemini request failed:', lastError);
  throw classifyError(lastError);
}
