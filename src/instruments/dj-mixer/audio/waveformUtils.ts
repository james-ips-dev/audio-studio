import { detectBpmAsync } from './bpmDetector';

export interface AnalyzedTrackMetrics {
  durationSec: number;
  bpm: number;
  beatOffsetSec: number;
  overviewPeaks: number[];
  detailPeaks: number[];
}

export async function computeBlobHash(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buf);
      const bytes = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return `sha256-${hex.slice(0, 32)}`;
    }
  } catch {
    // Fallback below if Web Crypto is unavailable
  }

  // Deterministic FNV-1a style fallback hash over sampled bytes + size
  const view = new Uint8Array(buf);
  let h1 = 2166136261 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  const stride = Math.max(1, Math.floor(view.length / 4096));
  for (let i = 0; i < view.length; i += stride) {
    h1 ^= view[i];
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 ^= view[i] + i;
    h2 = Math.imul(h2, 2246822507) >>> 0;
  }
  return `hash-${view.length.toString(16)}-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function extractPeaksFromAudioBuffer(
  buffer: AudioBuffer,
  overviewBins: number = 240,
  detailBins: number = 1600
): { overviewPeaks: number[]; detailPeaks: number[] } {
  const totalFrames = buffer.length;
  const channels = buffer.numberOfChannels;

  if (totalFrames === 0 || channels === 0) {
    return {
      overviewPeaks: new Array(overviewBins).fill(0),
      detailPeaks: new Array(detailBins).fill(0),
    };
  }

  const ch0 = buffer.getChannelData(0);
  const ch1 = channels > 1 ? buffer.getChannelData(1) : null;

  const computeBins = (binCount: number): number[] => {
    const out = new Array<number>(binCount);
    const framesPerBin = totalFrames / binCount;
    let maxPeak = 0;

    for (let b = 0; b < binCount; b++) {
      const start = Math.floor(b * framesPerBin);
      const end = Math.min(totalFrames, Math.max(start + 1, Math.floor((b + 1) * framesPerBin)));
      // Sample up to 256 points per bin so extraction on long MP3s stays instant
      const stride = Math.max(1, Math.floor((end - start) / 256));
      let peak = 0;

      for (let i = start; i < end; i += stride) {
        const s0 = Math.abs(ch0[i]);
        const s1 = ch1 ? Math.abs(ch1[i]) : s0;
        const val = s0 > s1 ? s0 : s1;
        if (val > peak) peak = val;
      }

      out[b] = peak;
      if (peak > maxPeak) maxPeak = peak;
    }

    const norm = maxPeak > 1e-5 ? 1 / maxPeak : 1;
    for (let b = 0; b < binCount; b++) {
      out[b] = Math.min(1, Math.round(out[b] * norm * 1000) / 1000);
    }
    return out;
  };

  return {
    overviewPeaks: computeBins(overviewBins),
    detailPeaks: computeBins(detailBins),
  };
}

/**
 * Decodes a Blob temporarily using an OfflineAudioContext (zero hardware AudioContext
 * allocated), extracts overview & detail peak arrays + BPM, and allows the huge
 * PCM AudioBuffer to be garbage-collected immediately.
 */
export async function analyzeAudioBlob(
  blob: Blob,
  knownBpm?: number
): Promise<AnalyzedTrackMetrics> {
  const arrayBuffer = await blob.arrayBuffer();
  const tempCtx = new OfflineAudioContext(1, 1, 44100);
  const decoded = await tempCtx.decodeAudioData(arrayBuffer);

  const durationSec = decoded.duration;
  const { overviewPeaks, detailPeaks } = extractPeaksFromAudioBuffer(decoded);

  let bpm = knownBpm ?? 120;
  let beatOffsetSec = 0;

  if (knownBpm === undefined) {
    const detected = await detectBpmAsync(decoded);
    bpm = detected.bpm;
    beatOffsetSec = detected.beatOffsetSec;
  }

  return {
    durationSec,
    bpm,
    beatOffsetSec,
    overviewPeaks,
    detailPeaks,
  };
}
