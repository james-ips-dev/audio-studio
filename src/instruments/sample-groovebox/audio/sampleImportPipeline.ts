/**
 * src/instruments/sample-groovebox/audio/sampleImportPipeline.ts
 *
 * Tablet-safe Sample Import & Normalization Pipeline:
 * 1. Decodes WAV / OGG / MP3 / FLAC / WebM via Web Audio API.
 * 2. Enforces 30-second max duration guardrail to prevent tablet tab OOM crashes.
 * 3. Resamples to 44,100 Hz via `OfflineAudioContext`.
 * 4. Auto-detects dual-mono sources and downmixes to 1 channel (halving RAM & storage).
 * 5. Peak-normalizes (optional, default -0.5 dBFS) and encodes canonical 16-bit PCM WAV Blob.
 * 6. Computes deterministic SHA-256 content hash (`sha256-...`) for deduplication.
 */

import type { StoredSampleBlobRecord } from '../../../core/sampleStorage';
import type { SampleCategoryTag } from '../types';
import { computeCompactPeaks } from './transientSlicer';

export const TARGET_SAMPLE_RATE = 44100;
export const MAX_SAMPLE_DURATION_SEC = 30;

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Encodes a 1-channel (mono) or 2-channel (stereo) `AudioBuffer` into a compact
 * 16-bit PCM RIFF/WAVE `ArrayBuffer` (and `Blob`).
 */
export function encodeAudioBufferToWav16(buffer: AudioBuffer): {
  wavBytes: ArrayBuffer;
  blob: Blob;
} {
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const frameCount = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = frameCount * blockAlign;

  const wavBytes = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wavBytes);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');

  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);

  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels === 2 ? buffer.getChannelData(1) : null;

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (ch1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i]));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }

  return {
    wavBytes,
    blob: new Blob([wavBytes], { type: 'audio/wav' }),
  };
}

/**
 * Computes SHA-256 hex digest (`sha256-<32hex>`) of binary audio bytes for content-addressed deduplication.
 */
export async function computeAudioHashId(bytes: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
      const arr = new Uint8Array(hashBuf);
      let hex = '';
      for (let i = 0; i < 16; i++) {
        hex += arr[i].toString(16).padStart(2, '0');
      }
      return `sha256-${hex}`;
    } catch {
      // Fallback below
    }
  }

  // FNV-1a 64-bit style fallback for non-HTTPS local LAN testing
  const u8 = new Uint8Array(bytes);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const stride = Math.max(1, Math.floor(u8.length / 16384));
  for (let i = 0; i < u8.length; i += stride) {
    h1 ^= u8[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= u8[u8.length - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `hash-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Checks if a stereo buffer has virtually identical Left & Right channels so it can
 * be safely stored as 1-channel mono to save 50% tablet RAM.
 */
function isEffectivelyMono(buffer: AudioBuffer): boolean {
  if (buffer.numberOfChannels === 1) return true;
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const len = left.length;
  const stride = Math.max(1, Math.floor(len / 4096));

  let diffSq = 0;
  let count = 0;
  for (let i = 0; i < len; i += stride) {
    const d = left[i] - right[i];
    diffSq += d * d;
    count++;
  }
  const rmsDiff = Math.sqrt(diffSq / Math.max(1, count));
  return rmsDiff < 0.008;
}

/**
 * Resamples, caps at 30s, downmixes mono sources, and optionally peak-normalizes an `AudioBuffer`
 * to 44,100 Hz.
 */
export async function normalizeAudioBufferForTablet(
  rawBuffer: AudioBuffer,
  normalizePeak: boolean = true
): Promise<AudioBuffer> {
  const cappedDuration = Math.min(MAX_SAMPLE_DURATION_SEC, rawBuffer.duration);
  const targetChannels = isEffectivelyMono(rawBuffer) ? 1 : 2;
  const targetLength = Math.max(
    64,
    Math.ceil(cappedDuration * TARGET_SAMPLE_RATE)
  );

  const offline = new OfflineAudioContext(
    targetChannels,
    targetLength,
    TARGET_SAMPLE_RATE
  );

  const src = offline.createBufferSource();
  src.buffer = rawBuffer;
  src.connect(offline.destination);
  src.start(0, 0, cappedDuration);

  const rendered = await offline.startRendering();

  if (normalizePeak) {
    let peak = 0;
    for (let c = 0; c < rendered.numberOfChannels; c++) {
      const ch = rendered.getChannelData(c);
      for (let i = 0; i < ch.length; i++) {
        const abs = Math.abs(ch[i]);
        if (abs > peak) peak = abs;
      }
    }
    const ceiling = Math.pow(10, -0.5 / 20); // -0.5 dBFS (~0.944)
    if (peak > 0.001 && (peak < ceiling * 0.85 || peak > ceiling)) {
      const scale = ceiling / peak;
      for (let c = 0; c < rendered.numberOfChannels; c++) {
        const ch = rendered.getChannelData(c);
        for (let i = 0; i < ch.length; i++) {
          ch[i] *= scale;
        }
      }
    }
  }

  return rendered;
}

/**
 * Decodes raw audio bytes into an `AudioBuffer` using a temporary offline context
 * (so importing files never requires opening a hardware playback `AudioContext`).
 */
export async function decodeAudioBytes(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const offline = new OfflineAudioContext(2, 128, TARGET_SAMPLE_RATE);
  // Copy slice because decodeAudioData detaches its input ArrayBuffer
  const copy = bytes.slice(0);
  return offline.decodeAudioData(copy);
}

export interface ImportedSampleResult {
  record: StoredSampleBlobRecord;
  audioBuffer: AudioBuffer;
  wasTruncatedTo30s: boolean;
}

/**
 * Full end-to-end user file/blob import pipeline returning both the IndexedDB `StoredSampleBlobRecord`
 * and the ready-to-play 44.1 kHz `AudioBuffer`.
 */
export async function processImportedAudioBlob(
  fileOrBlob: Blob,
  displayName: string,
  tags: SampleCategoryTag[] = ['User'],
  options?: {
    normalizePeak?: boolean;
    customSampleId?: string;
    isFactory?: boolean;
  }
): Promise<ImportedSampleResult> {
  const rawBytes = await fileOrBlob.arrayBuffer();
  const decoded = await decodeAudioBytes(rawBytes);
  const wasTruncatedTo30s = decoded.duration > MAX_SAMPLE_DURATION_SEC + 0.05;

  const normalizedBuffer = await normalizeAudioBufferForTablet(
    decoded,
    options?.normalizePeak ?? true
  );

  const { wavBytes, blob } = encodeAudioBufferToWav16(normalizedBuffer);
  const sampleId =
    options?.customSampleId ?? (await computeAudioHashId(wavBytes));
  const cleanName = displayName
    .replace(/\.(wav|mp3|ogg|flac|webm|m4a)$/i, '')
    .trim() || 'Sample';

  const record: StoredSampleBlobRecord = {
    sampleId,
    name: cleanName,
    mimeType: 'audio/wav',
    sampleRate: normalizedBuffer.sampleRate,
    channels: normalizedBuffer.numberOfChannels,
    durationSec: Number(normalizedBuffer.duration.toFixed(4)),
    sizeBytes: wavBytes.byteLength,
    tags,
    isFactory: Boolean(options?.isFactory),
    peaks: computeCompactPeaks(normalizedBuffer, 96),
    createdAt: Date.now(),
    blob,
  };

  return {
    record,
    audioBuffer: normalizedBuffer,
    wasTruncatedTo30s,
  };
}

/**
 * Infers helpful category tags from a filename when importing sample packs.
 */
export function inferSampleTagsFromFilename(filename: string): SampleCategoryTag[] {
  const lower = filename.toLowerCase();
  const tags: Set<SampleCategoryTag> = new Set(['User']);
  if (/kick|bd|snare|sd|hat|hh|clap|cp|cymbal|crash|ride|tom/.test(lower)) {
    tags.add('Drums');
  }
  if (/perc|shaker|rim|conga|bongo|snap|tamb|cowbell|foley/.test(lower)) {
    tags.add('Percussion');
  }
  if (/bass|808|sub|reese/.test(lower)) {
    tags.add('Bass');
  }
  if (/chord|stab|rhodes|keys|piano|pad/.test(lower)) {
    tags.add('Chord');
  }
  if (/synth|lead|arp|pluck/.test(lower)) {
    tags.add('Synth');
  }
  if (/loop|break|amen|drumloop|bpm/.test(lower)) {
    tags.add('Loop');
  }
  if (/fx|riser|sweep|siren|impact|zap|laser|vinyl/.test(lower)) {
    tags.add('FX');
  }
  return Array.from(tags);
}
