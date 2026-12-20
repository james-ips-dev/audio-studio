import { GoogleGenAI, Modality } from '@google/genai';
import {
  DEFAULT_TTS_MODEL,
  FALLBACK_TTS_MODEL,
  getSavedApiKey,
} from '../ai/keyStorage';
import type { TtsVoiceName, VocalChopMode } from '../state/types';
import type { ActiveVoiceHandle } from './synthVoices';

interface CachedPcmClip {
  pcm: Float32Array<ArrayBuffer>;
  sampleRate: number;
  isAiGenerated: boolean;
}

const MAX_CACHED_PHRASES = 16;

function makeCacheKey(phrase: string, voice: TtsVoiceName): string {
  return `${voice}::${phrase.trim().toLowerCase()}`;
}

function base64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const binary = window.atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(new ArrayBuffer(len));
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function hasEncodedContainerHeader(
  bytes: Uint8Array,
  mimeType: string
): boolean {
  const lower = mimeType.toLowerCase();
  if (
    lower.includes('wav') ||
    lower.includes('mpeg') ||
    lower.includes('mp3') ||
    lower.includes('ogg') ||
    lower.includes('flac')
  ) {
    return true;
  }
  if (bytes.length < 4) return false;
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  return (
    tag === 'RIFF' ||
    tag === 'OggS' ||
    tag === 'fLaC' ||
    tag.startsWith('ID3') ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  );
}

function trimAndNormalizePcm(
  raw: Float32Array,
  sampleRate: number
): Float32Array<ArrayBuffer> {
  const threshold = 0.014;
  let start = 0;
  while (start < raw.length - 1 && Math.abs(raw[start]) < threshold) {
    start++;
  }
  start = Math.max(0, start - Math.floor(sampleRate * 0.006));

  let end = raw.length - 1;
  while (end > start + 1 && Math.abs(raw[end]) < threshold * 0.7) {
    end--;
  }
  end = Math.min(raw.length, end + Math.floor(sampleRate * 0.02));

  const trimmedLen = Math.max(1, end - start);
  const out = new Float32Array(new ArrayBuffer(trimmedLen * 4));

  let peak = 0;
  for (let i = 0; i < trimmedLen; i++) {
    const v = raw[start + i];
    out[i] = v;
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
  }

  const normGain = peak > 0.02 ? Math.min(2.6, 0.86 / peak) : 1.0;
  const fadeInSamples = Math.min(Math.floor(sampleRate * 0.004), trimmedLen);
  const fadeOutSamples = Math.min(Math.floor(sampleRate * 0.01), trimmedLen);

  for (let i = 0; i < trimmedLen; i++) {
    let g = normGain;
    if (i < fadeInSamples) {
      g *= i / Math.max(1, fadeInSamples);
    }
    if (i >= trimmedLen - fadeOutSamples) {
      g *= (trimmedLen - 1 - i) / Math.max(1, fadeOutSamples);
    }
    out[i] *= g;
  }

  return out;
}

async function decodeGeminiAudioBytes(
  bytes: Uint8Array<ArrayBuffer>,
  mimeType: string
): Promise<{ pcm: Float32Array<ArrayBuffer>; sampleRate: number }> {
  if (hasEncodedContainerHeader(bytes, mimeType)) {
    const offline = new OfflineAudioContext(1, 24000, 24000);
    const copy = bytes.buffer.slice(0);
    const decoded = await offline.decodeAudioData(copy);
    const ch0 = decoded.getChannelData(0);
    return {
      pcm: trimAndNormalizePcm(ch0, decoded.sampleRate),
      sampleRate: decoded.sampleRate,
    };
  }

  // Raw 16-bit signed little-endian linear PCM (default 24000 Hz)
  const rateMatch = /rate=(\d+)/i.exec(mimeType);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const floatData = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    floatData[i] = view.getInt16(i * 2, true) / 32768;
  }

  return {
    pcm: trimAndNormalizePcm(floatData, sampleRate),
    sampleRate,
  };
}

/**
 * Generates an instant offline robotic vocoder formant phrase so the VOCALS track
 * produces rhythmic chops even before an API key is connected or while TTS is fetching.
 */
function buildOfflineVocoderFallback(phrase: string): CachedPcmClip {
  const sampleRate = 24000;
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  const syllableCount = Math.min(8, Math.max(2, words.length));
  const sylDur = 0.21;
  const totalSamples = Math.floor(sampleRate * syllableCount * sylDur);
  const pcm = new Float32Array(new ArrayBuffer(totalSamples * 4));

  const vowelFormants = [
    [520, 1190],
    [320, 2250],
    [660, 1720],
    [430, 880],
  ];
  const carrierNotes = [146.83, 174.61, 220.0, 261.63]; // Dm7 vocoder chord

  for (let s = 0; s < syllableCount; s++) {
    const startIdx = Math.floor(s * sylDur * sampleRate);
    const endIdx = Math.min(totalSamples, Math.floor((s + 1) * sylDur * sampleRate));
    const [f1, f2] = vowelFormants[(s + phrase.length) % vowelFormants.length];

    for (let i = startIdx; i < endIdx; i++) {
      const localNorm = (i - startIdx) / Math.max(1, endIdx - startIdx);
      const env =
        Math.min(1, localNorm * 14) * Math.pow(1 - localNorm, 0.65);
      const t = i / sampleRate;

      let carrier = 0;
      for (const hz of carrierNotes) {
        // Pulse-saw robotic carrier modulated by vowel formant resonances
        const saw = 2 * ((t * hz) % 1) - 1;
        carrier += saw * 0.25;
      }
      const formantRing =
        Math.sin(2 * Math.PI * f1 * t) * 0.55 +
        Math.sin(2 * Math.PI * f2 * t) * 0.35;

      pcm[i] = (carrier * 0.65 + carrier * formantRing * 0.85) * env * 0.72;
    }
  }

  return { pcm, sampleRate, isAiGenerated: false };
}

export class TtsVocalEngine {
  private pcmCache = new Map<string, CachedPcmClip>();
  private audioBufferCache = new WeakMap<AudioContext, Map<string, AudioBuffer>>();
  private inflight = new Map<string, Promise<boolean>>();

  public hasAiCachedPhrase(phrase: string, voice: TtsVoiceName): boolean {
    const entry = this.pcmCache.get(makeCacheKey(phrase, voice));
    return Boolean(entry?.isAiGenerated);
  }

  public isSynthesizing(phrase: string, voice: TtsVoiceName): boolean {
    return this.inflight.has(makeCacheKey(phrase, voice));
  }

  /**
   * Fetches expressive vocal speech from Gemini TTS using the user's BYOK key,
   * decodes 24kHz PCM/WAV, trims silence, and caches it for instant 16-step chopping.
   */
  public async synthesizePhrase(
    phrase: string,
    voice: TtsVoiceName,
    signal?: AbortSignal
  ): Promise<boolean> {
    const cleanPhrase = phrase.trim();
    if (!cleanPhrase) return false;

    const key = makeCacheKey(cleanPhrase, voice);
    const existing = this.pcmCache.get(key);
    if (existing?.isAiGenerated) return true;

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const apiKey = getSavedApiKey();
    if (!apiKey) {
      // Populate offline robotic vocoder fallback if no key is set
      if (!existing) {
        this.storeClip(key, buildOfflineVocoderFallback(cleanPhrase));
      }
      return false;
    }

    const promise = (async (): Promise<boolean> => {
      const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
      const candidateModels = [
        DEFAULT_TTS_MODEL,
        FALLBACK_TTS_MODEL,
        'gemini-2.5-flash-preview-tts',
      ];

      let lastErr: unknown = null;
      for (const model of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: [
              {
                parts: [
                  {
                    text: cleanPhrase,
                  },
                ],
              },
            ],
            config: {
              responseModalities: [Modality.AUDIO],
              abortSignal: signal,
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: voice,
                  },
                },
              },
            },
          });

          const parts = response.candidates?.[0]?.content?.parts ?? [];
          let b64: string | undefined;
          let mime = 'audio/L16;codec=pcm;rate=24000';

          for (const p of parts) {
            if (p.inlineData?.data) {
              b64 = p.inlineData.data;
              if (p.inlineData.mimeType) mime = p.inlineData.mimeType;
              break;
            }
          }

          if (!b64) {
            throw new Error('TTS model returned no inline audio data.');
          }

          const bytes = base64ToUint8Array(b64);
          const decoded = await decodeGeminiAudioBytes(bytes, mime);
          this.storeClip(key, {
            pcm: decoded.pcm,
            sampleRate: decoded.sampleRate,
            isAiGenerated: true,
          });
          return true;
        } catch (err) {
          lastErr = err;
          if (signal?.aborted) break;
          const msg = err instanceof Error ? err.message : String(err);
          // Only try fallback model on 404/503/not-found/unavailable
          if (!/\b(404|503|400)\b|not found|unavailable|unsupported/i.test(msg)) {
            break;
          }
        }
      }

      console.warn('[VOICE 3D STUDIO] TTS synthesis fallback to vocoder:', lastErr);
      if (!this.pcmCache.has(key)) {
        this.storeClip(key, buildOfflineVocoderFallback(cleanPhrase));
      }
      return false;
    })();

    this.inflight.set(key, promise);
    try {
      return await promise;
    } finally {
      this.inflight.delete(key);
    }
  }

  private storeClip(key: string, clip: CachedPcmClip): void {
    if (this.pcmCache.has(key)) {
      this.pcmCache.delete(key);
    }
    this.pcmCache.set(key, clip);
    while (this.pcmCache.size > MAX_CACHED_PHRASES) {
      const oldestKey = this.pcmCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.pcmCache.delete(oldestKey);
      } else {
        break;
      }
    }
  }

  private getOrBuildAudioBuffer(
    ctx: AudioContext,
    phrase: string,
    voice: TtsVoiceName
  ): AudioBuffer {
    const key = makeCacheKey(phrase, voice);
    let clip = this.pcmCache.get(key);
    if (!clip) {
      clip = buildOfflineVocoderFallback(phrase);
      this.storeClip(key, clip);
    }

    const bufferKey = `${key}::${clip.isAiGenerated ? 'ai' : 'voc'}`;
    let ctxMap = this.audioBufferCache.get(ctx);
    if (!ctxMap) {
      ctxMap = new Map<string, AudioBuffer>();
      this.audioBufferCache.set(ctx, ctxMap);
    }

    const existing = ctxMap.get(bufferKey);
    if (existing) return existing;

    const audioBuf = ctx.createBuffer(1, clip.pcm.length, clip.sampleRate);
    audioBuf.copyToChannel(clip.pcm, 0);
    ctxMap.set(bufferKey, audioBuf);
    return audioBuf;
  }

  public triggerChop(
    ctx: AudioContext,
    destination: AudioNode,
    phrase: string,
    voice: TtsVoiceName,
    chopMode: VocalChopMode,
    pitchSemis: number,
    sliceIndex: number,
    totalActiveSlices: number,
    startTime: number,
    maxGateSec: number,
    velocity: number
  ): ActiveVoiceHandle {
    const buffer = this.getOrBuildAudioBuffer(ctx, phrase, voice);
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const rate = Math.pow(2, Math.min(12, Math.max(-12, pitchSemis)) / 12);
    source.playbackRate.setValueAtTime(rate, startTime);

    let offsetSec = 0;
    let playDurSec = buffer.duration / rate;

    if (chopMode === 'sliced' && totalActiveSlices > 1) {
      const sliceCount = Math.min(8, totalActiveSlices);
      const sliceDur = buffer.duration / sliceCount;
      offsetSec = (sliceIndex % sliceCount) * sliceDur;
      playDurSec = Math.min(maxGateSec * 1.85, (sliceDur * 1.15) / rate);
    } else {
      playDurSec = Math.min(buffer.duration / rate, Math.max(maxGateSec * 2.5, 1.4));
    }

    playDurSec = Math.max(0.05, playDurSec);

    const env = ctx.createGain();
    const peak = 0.85 * Math.min(1, Math.max(0.1, velocity));
    const stopAt = startTime + playDurSec + 0.02;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.005);
    env.gain.setValueAtTime(peak, startTime + Math.max(0.01, playDurSec - 0.018));
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.004);

    source.connect(env);
    env.connect(destination);

    source.start(startTime, offsetSec, Math.min(buffer.duration - offsetSec, playDurSec * rate + 0.03));
    source.stop(stopAt);

    let stolen = false;
    return {
      stopAt,
      steal(now: number) {
        if (stolen) return;
        stolen = true;
        try {
          env.gain.cancelScheduledValues(now);
          env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), now);
          env.gain.exponentialRampToValueAtTime(0.0001, now + 0.006);
          source.stop(now + 0.008);
        } catch {
          // Already stopped
        }
      },
    };
  }

  public clearCache(): void {
    this.pcmCache.clear();
    this.inflight.clear();
  }
}
