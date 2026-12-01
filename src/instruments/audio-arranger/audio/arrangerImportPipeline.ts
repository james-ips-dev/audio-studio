/**
 * src/instruments/audio-arranger/audio/arrangerImportPipeline.ts
 *
 * Full-Length Stem & Audio File Import Pipeline for AUDIO ARRANGER:
 * - Decodes WAV, MP3, OGG, FLAC, WebM, and M4A via OfflineAudioContext (zero hardware lock).
 * - Supports multi-minute songs & stems (up to 20 minutes per file, unlike Sampler Box's 30s pad cap).
 * - Auto-downmixes dual-mono files to 1-channel to halve RAM and IndexedDB footprint.
 * - Encodes canonical 16-bit PCM RIFF/WAVE Blobs and SHA-256 content hashes (`sha256-...`)
 *   compatible with `src/core/sampleStorage.ts`.
 */

import type { StoredSampleBlobRecord } from '../../../core/sampleStorage';
import { computeCompactThumbnailPeaks } from './waveformPeaks';

export const ARRANGER_SAMPLE_RATE = 44100;
export const MAX_STEM_DURATION_SEC = 1200; // Up to 20 minutes per audio file/stem

function writeRiffAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function encodeAudioBufferToWav16Blob(buffer: AudioBuffer): {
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

  writeRiffAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeRiffAscii(view, 8, 'WAVE');

  writeRiffAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);

  writeRiffAscii(view, 36, 'data');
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

export async function computeAudioContentHash(bytes: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const u8 = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < 16; i++) {
        hex += u8[i].toString(16).padStart(2, '0');
      }
      return `sha256-${hex}`;
    } catch {
      // Fall through to fast deterministic hash below
    }
  }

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

function isDualMonoBuffer(buffer: AudioBuffer): boolean {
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
  return Math.sqrt(diffSq / Math.max(1, count)) < 0.006;
}

export async function decodeBlobToAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  const bytes = await blob.arrayBuffer();
  const offline = new OfflineAudioContext(2, 128, ARRANGER_SAMPLE_RATE);
  return offline.decodeAudioData(bytes.slice(0));
}

export function inferArrangerTags(filename: string): string[] {
  const lower = filename.toLowerCase();
  const tags = new Set<string>(['Arranger']);
  if (/loop|break|amen|drumloop|bpm/.test(lower)) tags.add('Loop');
  if (/kick|snare|hat|clap|drum|perc/.test(lower)) tags.add('Drums');
  if (/bass|sub|808|reese/.test(lower)) tags.add('Bass');
  if (/chord|keys|rhodes|piano|pad|guitar/.test(lower)) tags.add('Chord');
  if (/vocal|vox|voice|acapella/.test(lower)) tags.add('Vocal');
  if (/synth|lead|arp/.test(lower)) tags.add('Synth');
  if (/fx|riser|sweep|impact|ambient/.test(lower)) tags.add('FX');
  if (tags.size === 1) tags.add('Stem');
  return Array.from(tags);
}

export interface ImportedArrangerAudio {
  record: StoredSampleBlobRecord;
  audioBuffer: AudioBuffer;
  wasTruncated: boolean;
}

export async function importAudioFileForArranger(
  fileOrBlob: Blob,
  displayName: string,
  extraTags: string[] = []
): Promise<ImportedArrangerAudio> {
  const decoded = await decodeBlobToAudioBuffer(fileOrBlob);
  const wasTruncated = decoded.duration > MAX_STEM_DURATION_SEC + 0.1;
  const targetDuration = Math.min(MAX_STEM_DURATION_SEC, decoded.duration);
  const targetChannels = isDualMonoBuffer(decoded) ? 1 : Math.min(2, decoded.numberOfChannels);
  const targetRate = decoded.sampleRate === 48000 ? 48000 : ARRANGER_SAMPLE_RATE;
  const targetFrames = Math.max(64, Math.ceil(targetDuration * targetRate));

  let finalBuffer = decoded;
  if (
    wasTruncated ||
    decoded.numberOfChannels !== targetChannels ||
    (decoded.sampleRate !== 44100 && decoded.sampleRate !== 48000)
  ) {
    const offline = new OfflineAudioContext(targetChannels, targetFrames, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0, 0, targetDuration);
    finalBuffer = await offline.startRendering();
  }

  const { wavBytes, blob } = encodeAudioBufferToWav16Blob(finalBuffer);
  const sampleId = await computeAudioContentHash(wavBytes);
  const cleanName =
    displayName.replace(/\.(wav|mp3|ogg|flac|webm|m4a|aac)$/i, '').trim() || 'Audio Clip';

  const mergedTags = Array.from(
    new Set([...inferArrangerTags(displayName), ...extraTags])
  );

  const record: StoredSampleBlobRecord = {
    sampleId,
    name: cleanName,
    mimeType: 'audio/wav',
    sampleRate: finalBuffer.sampleRate,
    channels: finalBuffer.numberOfChannels,
    durationSec: Number(finalBuffer.duration.toFixed(4)),
    sizeBytes: wavBytes.byteLength,
    tags: mergedTags,
    isFactory: false,
    peaks: computeCompactThumbnailPeaks(finalBuffer, 96),
    createdAt: Date.now(),
    blob,
  };

  return {
    record,
    audioBuffer: finalBuffer,
    wasTruncated,
  };
}
