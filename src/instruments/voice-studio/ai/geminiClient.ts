import { GoogleGenAI } from '@google/genai';
import type { SongPatch, SongState } from '../state/types';
import {
  getSavedApiKey,
  getSavedModel,
  getThinkingLevelForModel,
  sanitizePastedKey,
} from './keyStorage';
import {
  geminiSongPatchResponseSchema,
  parseAndValidateSongPatch,
} from './patchSchema';

export type GeminiErrorKind = 'missing-key' | 'auth' | 'rate-limit' | 'network' | 'parse';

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

const SYSTEM_INSTRUCTION = `You are an expert electronic music producer and live-coding 3D VJ inside a browser-based 16-step groovebox.
The user will give a natural-language command to modify the currently playing music and/or 3D visuals.

RULES:
1. Return ONLY a partial JSON patch matching the schema—include ONLY the sections/fields you actually want to change.
2. Always include a short 1-line "summary" (under 12 words).
3. Drum arrays (kick, snare, hihat, perc) MUST have EXACTLY 16 numbers between 0.0 and 1.0 (0 = off).
4. Note events use integer "step" (0..15), standard MIDI note names (e.g., "D2", "F#3", "C5"), integer "lengthSteps" (1..16), and "velocity" (0.05..1.0).
5. Keep musical parts harmonious with transport.rootNote and transport.scale unless the user asks to change key.
6. Colors must be 6-digit hex strings like "#84CC16".`;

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
      error: new GeminiStudioError('missing-key', 'Please enter your Gemini API key.'),
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    // Verify the key using models.list() so verification doesn't fail due to
    // model-specific config flags (like thinkingConfig) or maxOutputTokens.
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

  const modelId = getSavedModel();
  const compactSnapshot = {
    transport: {
      bpm: currentState.transport.bpm,
      swing: currentState.transport.swing,
      rootNote: currentState.transport.rootNote,
      scale: currentState.transport.scale,
    },
    soundDesign: currentState.soundDesign,
    visuals: currentState.visuals,
    mutes: currentState.tracks.mutes,
    drumSummary: {
      kickHits: currentState.tracks.drums.kick.map((v) => (v > 0 ? 1 : 0)),
      snareHits: currentState.tracks.drums.snare.map((v) => (v > 0 ? 1 : 0)),
      hihatHits: currentState.tracks.drums.hihat.map((v) => (v > 0 ? 1 : 0)),
      percHits: currentState.tracks.drums.perc.map((v) => (v > 0 ? 1 : 0)),
    },
  };

  const t0 = performance.now();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: modelId,
      contents: `Current song state:\n${JSON.stringify(compactSnapshot)}\n\nUser command: "${userPrompt.trim()}"`,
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
    console.error('[VOICE 3D STUDIO] Gemini request failed:', err);
    throw classifyError(err);
  }
}
