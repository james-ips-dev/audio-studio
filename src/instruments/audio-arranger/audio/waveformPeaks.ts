/**
 * src/instruments/audio-arranger/audio/waveformPeaks.ts
 *
 * Multi-Resolution Peak Mipmap Pyramid Cache for 60fps `<canvas>` waveform rendering,
 * plus cached non-destructive reversed `AudioBuffer` generation and normalization.
 */

export const MIPMAP_BLOCK_SIZES = [64, 256, 1024, 4096] as const;

export interface WaveformMipmapLevel {
  blockSize: number;
  bucketCount: number;
  minPeaks: Float32Array;
  maxPeaks: Float32Array;
}

export interface WaveformMipmapSet {
  sampleRate: number;
  durationSec: number;
  frameCount: number;
  levels: WaveformMipmapLevel[];
}

const mipmapCache = new WeakMap<AudioBuffer, WaveformMipmapSet>();
const reversedBufferCache = new WeakMap<AudioBuffer, AudioBuffer>();

/**
 * Builds or retrieves a 4-level min/max mipmap pyramid (`64`, `256`, `1024`, `4096` frames/bucket)
 * so zooming from 15-minute stems down to millisecond slices stays O(widthPx) at 60fps.
 */
export function getWaveformMipmaps(buffer: AudioBuffer): WaveformMipmapSet {
  const existing = mipmapCache.get(buffer);
  if (existing) return existing;

  const frameCount = buffer.length;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;

  // Level 0 (64 samples per bucket) computed directly from PCM
  const baseBlock = MIPMAP_BLOCK_SIZES[0];
  const baseCount = Math.max(1, Math.ceil(frameCount / baseBlock));
  const baseMin = new Float32Array(baseCount);
  const baseMax = new Float32Array(baseCount);

  for (let b = 0; b < baseCount; b++) {
    const start = b * baseBlock;
    const end = Math.min(frameCount, start + baseBlock);
    let mn = 1;
    let mx = -1;
    if (start >= end) {
      mn = 0;
      mx = 0;
    } else if (ch1) {
      for (let i = start; i < end; i++) {
        const s = (ch0[i] + ch1[i]) * 0.5;
        if (s < mn) mn = s;
        if (s > mx) mx = s;
      }
    } else {
      for (let i = start; i < end; i++) {
        const s = ch0[i];
        if (s < mn) mn = s;
        if (s > mx) mx = s;
      }
    }
    baseMin[b] = mn;
    baseMax[b] = mx;
  }

  const levels: WaveformMipmapLevel[] = [
    {
      blockSize: baseBlock,
      bucketCount: baseCount,
      minPeaks: baseMin,
      maxPeaks: baseMax,
    },
  ];

  // Coarser levels reduced 4x at a time from the previous level (ultra-fast!)
  for (let lvlIdx = 1; lvlIdx < MIPMAP_BLOCK_SIZES.length; lvlIdx++) {
    const prev = levels[lvlIdx - 1];
    const blockSize = MIPMAP_BLOCK_SIZES[lvlIdx];
    const ratio = Math.max(1, Math.round(blockSize / prev.blockSize));
    const bucketCount = Math.max(1, Math.ceil(prev.bucketCount / ratio));
    const minPeaks = new Float32Array(bucketCount);
    const maxPeaks = new Float32Array(bucketCount);

    for (let b = 0; b < bucketCount; b++) {
      const start = b * ratio;
      const end = Math.min(prev.bucketCount, start + ratio);
      let mn = 1;
      let mx = -1;
      for (let k = start; k < end; k++) {
        if (prev.minPeaks[k] < mn) mn = prev.minPeaks[k];
        if (prev.maxPeaks[k] > mx) mx = prev.maxPeaks[k];
      }
      if (start >= end) {
        mn = 0;
        mx = 0;
      }
      minPeaks[b] = mn;
      maxPeaks[b] = mx;
    }

    levels.push({
      blockSize,
      bucketCount,
      minPeaks,
      maxPeaks,
    });
  }

  const result: WaveformMipmapSet = {
    sampleRate: buffer.sampleRate,
    durationSec: buffer.duration,
    frameCount,
    levels,
  };
  mipmapCache.set(buffer, result);
  return result;
}

/**
 * Picks the coarsest mipmap level whose `blockSize <= framesPerPixel`,
 * avoiding aliasing while keeping per-pixel iteration tiny.
 */
export function selectBestMipmapLevel(
  mipmaps: WaveformMipmapSet,
  framesPerPixel: number
): WaveformMipmapLevel {
  let chosen = mipmaps.levels[0];
  for (let i = 1; i < mipmaps.levels.length; i++) {
    if (mipmaps.levels[i].blockSize <= framesPerPixel * 0.95) {
      chosen = mipmaps.levels[i];
    } else {
      break;
    }
  }
  return chosen;
}

/**
 * Compact normalized peak array (`0..1`) for media browser & library drawer thumbnails.
 */
export function computeCompactThumbnailPeaks(
  buffer: AudioBuffer,
  numPoints: number = 96
): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const total = buffer.length;
  const block = Math.max(1, Math.floor(total / numPoints));
  const out: number[] = [];

  for (let i = 0; i < numPoints; i++) {
    const start = i * block;
    const end = Math.min(total, start + block);
    let pk = 0;
    const stride = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += stride) {
      const s = ch1 ? Math.abs((ch0[j] + ch1[j]) * 0.5) : Math.abs(ch0[j]);
      if (s > pk) pk = s;
    }
    out.push(Number(Math.min(1, pk).toFixed(3)));
  }
  return out;
}

/**
 * Returns a reversed copy of `buffer`, cached in a `WeakMap` so reversed clips
 * play and render without duplicating memory on every schedule tick.
 */
export function getReversedAudioBuffer(buffer: AudioBuffer): AudioBuffer {
  const cached = reversedBufferCache.get(buffer);
  if (cached) return cached;

  const numCh = buffer.numberOfChannels;
  const len = buffer.length;
  const rev = new AudioBuffer({
    numberOfChannels: numCh,
    length: len,
    sampleRate: buffer.sampleRate,
  });

  for (let c = 0; c < numCh; c++) {
    const src = buffer.getChannelData(c);
    const dst = rev.getChannelData(c);
    for (let i = 0; i < len; i++) {
      dst[i] = src[len - 1 - i];
    }
  }

  reversedBufferCache.set(buffer, rev);
  return rev;
}

/**
 * Computes the peak amplitude (`0..1+`) within `[trimStartSec, trimEndSec]` of `buffer`
 * so "Normalize Clip" can set non-destructive `clip.gain` cleanly without mutating shared PCM!
 */
export function measureRegionPeakAmplitude(
  buffer: AudioBuffer,
  trimStartSec: number,
  trimEndSec: number
): number {
  const startFrame = Math.max(0, Math.floor(trimStartSec * buffer.sampleRate));
  const endFrame = Math.min(
    buffer.length,
    Math.ceil(Math.max(trimStartSec + 0.005, trimEndSec) * buffer.sampleRate)
  );
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = startFrame; i < endFrame; i++) {
      const abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
  }
  return peak;
}
