/**
 * src/instruments/sample-groovebox/audio/transientSlicer.ts
 *
 * Non-destructive waveform peak pyramid computation, zero-crossing snapping,
 * equal-grid division, and spectral/energy-flux transient auto-slicer.
 */

import type { SampleSlice } from '../types';

export interface WaveformPeakData {
  mins: Float32Array;
  maxs: Float32Array;
  durationSec: number;
}

/**
 * Computes a cached min/max peak envelope for fast 60fps HTML `<canvas>` rendering.
 */
export function computeWaveformPeaks(
  buffer: AudioBuffer,
  numBuckets: number = 1024
): WaveformPeakData {
  const totalSamples = buffer.length;
  const buckets = Math.max(64, Math.min(numBuckets, totalSamples));
  const mins = new Float32Array(buckets);
  const maxs = new Float32Array(buckets);

  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const samplesPerBucket = totalSamples / buckets;

  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * samplesPerBucket);
    const end = Math.min(totalSamples, Math.floor((b + 1) * samplesPerBucket));
    let minVal = 1.0;
    let maxVal = -1.0;

    // Stride large buckets slightly to keep peak extraction <2ms on mobile tablets
    const stride = end - start > 512 ? Math.floor((end - start) / 256) : 1;
    for (let i = start; i < end; i += stride) {
      const v = ch1 ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }

    if (minVal > maxVal) {
      minVal = 0;
      maxVal = 0;
    }
    mins[b] = minVal;
    maxs[b] = maxVal;
  }

  return {
    mins,
    maxs,
    durationSec: buffer.duration,
  };
}

/**
 * Computes a compact 128-point normalized amplitude array (0..1) for library thumbnails.
 */
export function computeCompactPeaks(buffer: AudioBuffer, points: number = 96): number[] {
  const { mins, maxs } = computeWaveformPeaks(buffer, points);
  const out: number[] = [];
  for (let i = 0; i < mins.length; i++) {
    const amp = Math.max(Math.abs(mins[i]), Math.abs(maxs[i]));
    out.push(Number(Math.min(1, amp).toFixed(3)));
  }
  return out;
}

/**
 * Snaps a timestamp in seconds to the nearest rising/falling zero-crossing within `windowMs`
 * to eliminate clicks when slicing or trimming.
 */
export function snapTimeToZeroCrossing(
  buffer: AudioBuffer,
  timeSec: number,
  windowMs: number = 6
): number {
  const sr = buffer.sampleRate;
  const targetIdx = Math.max(0, Math.min(buffer.length - 1, Math.round(timeSec * sr)));
  const radius = Math.max(4, Math.round((windowMs / 1000) * sr));
  const lo = Math.max(1, targetIdx - radius);
  const hi = Math.min(buffer.length - 1, targetIdx + radius);
  const ch0 = buffer.getChannelData(0);

  let bestIdx = targetIdx;
  let bestDist = radius + 1;

  for (let i = lo; i <= hi; i++) {
    const prev = ch0[i - 1];
    const cur = ch0[i];
    if ((prev <= 0 && cur >= 0) || (prev >= 0 && cur <= 0)) {
      const dist = Math.abs(i - targetIdx);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
  }

  return bestIdx / sr;
}

/**
 * Slices `[regionStartSec, regionEndSec]` along exact BPM beat-grid divisions (`1/8` or `1/16`),
 * up to 32 slices, with optional zero-crossing snapping.
 */
export function createBeatGridSlices(
  buffer: AudioBuffer | null,
  regionStartSec: number,
  regionEndSec: number,
  bpm: number,
  division: '1/8' | '1/16' = '1/8',
  zeroCrossSnap: boolean = true
): SampleSlice[] {
  const maxDur = buffer ? buffer.duration : Math.max(0.1, regionEndSec);
  const start = Math.max(0, Math.min(maxDur - 0.01, regionStartSec));
  const end = Math.max(start + 0.01, Math.min(maxDur, regionEndSec || maxDur));
  const stepSec = 60 / Math.max(40, bpm) / (division === '1/16' ? 4 : 2);
  const slices: SampleSlice[] = [];

  let cursor = start;
  let idx = 0;
  while (cursor < end - 0.01 && idx < 32) {
    const rawNext = Math.min(end, cursor + stepSec);
    const snappedEnd =
      rawNext < end && buffer && zeroCrossSnap
        ? snapTimeToZeroCrossing(buffer, rawNext, 4)
        : rawNext;
    const finalEnd = Math.max(cursor + 0.008, Math.min(end, snappedEnd));
    slices.push({
      id: idx,
      startSec: Number(cursor.toFixed(4)),
      endSec: Number(finalEnd.toFixed(4)),
      gain: 1,
      attackMs: 0,
      decayMs: 0,
    });
    cursor = finalEnd;
    idx++;
  }
  return slices;
}

/**
 * Divides `[regionStartSec, regionEndSec]` into `count` equal non-destructive slices.
 */
export function createEqualSlices(
  buffer: AudioBuffer | null,
  regionStartSec: number,
  regionEndSec: number,
  count: number,
  zeroCrossSnap: boolean = true
): SampleSlice[] {
  const safeCount = Math.max(1, Math.min(32, Math.round(count)));
  const maxDur = buffer ? buffer.duration : Math.max(0.1, regionEndSec);
  const start = Math.max(0, Math.min(maxDur - 0.01, regionStartSec));
  const end =
    regionEndSec > start + 0.01 ? Math.min(maxDur, regionEndSec) : maxDur;
  const span = Math.max(0.01, end - start);
  const stepSec = span / safeCount;

  const boundaries: number[] = [start];
  for (let i = 1; i < safeCount; i++) {
    let t = start + i * stepSec;
    if (buffer && zeroCrossSnap) {
      t = snapTimeToZeroCrossing(buffer, t, 5);
    }
    boundaries.push(t);
  }
  boundaries.push(end);

  const slices: SampleSlice[] = [];
  for (let i = 0; i < safeCount; i++) {
    const s = Math.min(boundaries[i], boundaries[i + 1] - 0.002);
    const e = Math.max(s + 0.002, boundaries[i + 1]);
    slices.push({
      id: i,
      name: `Slice ${i + 1}`,
      startSec: Number(s.toFixed(5)),
      endSec: Number(e.toFixed(5)),
    });
  }
  return slices;
}

/**
 * Energy-flux transient detector that locates percussive onsets within `[regionStartSec, regionEndSec]`.
 *
 * @param sensitivity 0.0 (only hardest peaks) .. 1.0 (fine ghost notes), default 0.55
 * @param maxSlices   Maximum slices to emit (default 16, max 32)
 */
export function detectTransientSlices(
  buffer: AudioBuffer,
  regionStartSec: number = 0,
  regionEndSec: number = 0,
  sensitivity: number = 0.55,
  maxSlices: number = 16,
  zeroCrossSnap: boolean = true
): SampleSlice[] {
  const sr = buffer.sampleRate;
  const start = Math.max(0, Math.min(buffer.duration - 0.02, regionStartSec));
  const end =
    regionEndSec > start + 0.02
      ? Math.min(buffer.duration, regionEndSec)
      : buffer.duration;

  const startSample = Math.floor(start * sr);
  const endSample = Math.min(buffer.length, Math.floor(end * sr));
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;

  // 5ms hop window (~220 samples @ 44.1kHz)
  const hop = Math.max(64, Math.round(sr * 0.005));
  const frameCount = Math.floor((endSample - startSample) / hop);
  if (frameCount < 4) {
    return createEqualSlices(buffer, start, end, 4, zeroCrossSnap);
  }

  const rms = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const base = startSample + f * hop;
    let sumSq = 0;
    for (let i = 0; i < hop; i++) {
      const idx = base + i;
      const sample = ch1 ? 0.5 * (ch0[idx] + ch1[idx]) : ch0[idx];
      sumSq += sample * sample;
    }
    rms[f] = Math.sqrt(sumSq / hop);
  }

  // Positive first-order energy flux (half-wave rectified derivative)
  const flux = new Float32Array(frameCount);
  let maxFlux = 1e-6;
  for (let f = 1; f < frameCount; f++) {
    const diff = rms[f] - rms[f - 1];
    const pos = diff > 0 ? diff : 0;
    flux[f] = pos;
    if (pos > maxFlux) maxFlux = pos;
  }

  // Sensitivity maps threshold between 0.42 * maxFlux (low sens) and 0.06 * maxFlux (high sens)
  const clampedSens = Math.max(0.05, Math.min(0.98, sensitivity));
  const threshold = maxFlux * (0.44 - clampedSens * 0.38);

  // Minimum inter-slice gap: ~65ms (13 frames)
  const minGapFrames = Math.max(8, Math.round(0.065 / 0.005));

  interface Candidate {
    frame: number;
    strength: number;
  }
  const candidates: Candidate[] = [];

  for (let f = 2; f < frameCount - 2; f++) {
    const val = flux[f];
    if (
      val >= threshold &&
      val >= flux[f - 1] &&
      val >= flux[f + 1]
    ) {
      // Local adaptive mean check so sustained pads don't false-trigger
      let localMean = 0;
      const winLo = Math.max(0, f - 8);
      const winHi = Math.min(frameCount - 1, f + 4);
      for (let w = winLo; w <= winHi; w++) localMean += flux[w];
      localMean /= winHi - winLo + 1;

      if (val > localMean * 1.55) {
        candidates.push({ frame: f, strength: val });
      }
    }
  }

  // Enforce minimum frame spacing, keeping stronger onset when two collide
  const filteredFrames: number[] = [0]; // Always include region start
  for (const cand of candidates) {
    const last = filteredFrames[filteredFrames.length - 1];
    if (cand.frame - last >= minGapFrames) {
      filteredFrames.push(cand.frame);
    }
  }

  // If more than maxSlices, keep start + top (maxSlices - 1) strongest peaks sorted chronologically
  let finalFrames = filteredFrames;
  const cap = Math.max(2, Math.min(32, maxSlices));
  if (finalFrames.length > cap) {
    const ranked = finalFrames
      .slice(1)
      .map((f) => ({ f, s: flux[f] }))
      .sort((a, b) => b.s - a.s)
      .slice(0, cap - 1)
      .map((x) => x.f)
      .sort((a, b) => a - b);
    finalFrames = [0, ...ranked];
  }

  if (finalFrames.length < 2) {
    return createEqualSlices(buffer, start, end, 4, zeroCrossSnap);
  }

  const timePoints: number[] = finalFrames.map((f, idx) => {
    if (idx === 0) return start;
    // Back up slightly (~2ms) before flux peak so transient attack click is preserved
    const rawTime = Math.max(start, start + (f * hop) / sr - 0.002);
    return zeroCrossSnap ? snapTimeToZeroCrossing(buffer, rawTime, 5) : rawTime;
  });
  timePoints.push(end);

  const slices: SampleSlice[] = [];
  for (let i = 0; i < timePoints.length - 1; i++) {
    const s = timePoints[i];
    const e = Math.max(s + 0.005, timePoints[i + 1]);
    slices.push({
      id: i,
      name: `Hit ${i + 1}`,
      startSec: Number(s.toFixed(5)),
      endSec: Number(e.toFixed(5)),
    });
  }

  return slices;
}
