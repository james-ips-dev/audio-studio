/**
 * Async client-side BPM & beat-offset detector.
 * Computes an onset-energy flux envelope at ~100 Hz with cooperative event-loop
 * yields so long MP3 files never freeze the main thread or audio playback.
 */

const ENVELOPE_HZ = 100;
const CHUNK_FRAMES = 220_000;
const MIN_BPM = 70;
const MAX_BPM = 175;
const FALLBACK_BPM = 120;

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

function foldIntoDjRange(bpm: number): number {
  let folded = bpm;
  while (folded < 85 && folded > 0) folded *= 2;
  while (folded > 165) folded /= 2;
  return folded;
}

export async function detectBpmAsync(
  audioBuffer: AudioBuffer
): Promise<{ bpm: number; beatOffsetSec: number }> {
  const sampleRate = audioBuffer.sampleRate;
  const totalFrames = audioBuffer.length;
  const channels = audioBuffer.numberOfChannels;

  if (totalFrames < sampleRate * 2 || channels === 0) {
    return { bpm: FALLBACK_BPM, beatOffsetSec: 0 };
  }

  const hopSize = Math.max(1, Math.round(sampleRate / ENVELOPE_HZ));
  const envLength = Math.floor(totalFrames / hopSize);
  if (envLength < 200) {
    return { bpm: FALLBACK_BPM, beatOffsetSec: 0 };
  }

  // Analyze at most the first 90 seconds to stay snappy & low-memory on long mixes
  const maxFrames = Math.min(totalFrames, Math.floor(sampleRate * 90));
  const usableEnvLen = Math.floor(maxFrames / hopSize);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : null;

  // Simple 1-pole low-pass (~220 Hz) to emphasize kick/bass transients
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * 220) / sampleRate);
  let lpState = 0;

  const energies = new Float32Array(usableEnvLen);
  let nextYield = CHUNK_FRAMES;

  for (let frameIdx = 0; frameIdx < usableEnvLen; frameIdx++) {
    const start = frameIdx * hopSize;
    const end = Math.min(maxFrames, start + hopSize);
    let sumSq = 0;
    let lowSumSq = 0;

    for (let i = start; i < end; i++) {
      const mono = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      lpState += lpAlpha * (mono - lpState);
      sumSq += mono * mono;
      lowSumSq += lpState * lpState;
    }

    const invCount = 1 / Math.max(1, end - start);
    // Weight low-end slightly higher for kick-driven electronic/breakbeat tracks
    energies[frameIdx] = Math.sqrt(sumSq * invCount) * 0.45 + Math.sqrt(lowSumSq * invCount) * 0.55;

    if (end >= nextYield) {
      nextYield += CHUNK_FRAMES;
      await yieldToEventLoop();
    }
  }

  // Half-wave rectified onset flux
  const onset = new Float32Array(usableEnvLen);
  let maxOnset = 0;
  for (let i = 1; i < usableEnvLen; i++) {
    const diff = energies[i] - energies[i - 1];
    if (diff > 0) {
      onset[i] = diff;
      if (diff > maxOnset) maxOnset = diff;
    }
  }

  if (maxOnset < 1e-5) {
    return { bpm: FALLBACK_BPM, beatOffsetSec: 0 };
  }

  // Normalize onset envelope
  const invMax = 1 / maxOnset;
  for (let i = 0; i < usableEnvLen; i++) {
    onset[i] *= invMax;
  }

  // Evaluate autocorrelation over candidate BPM lags
  const actualEnvHz = sampleRate / hopSize;
  const minLag = Math.floor((60 * actualEnvHz) / MAX_BPM);
  const maxLag = Math.ceil((60 * actualEnvHz) / MIN_BPM);

  let bestScore = -1;
  let bestLag = Math.round((60 * actualEnvHz) / 124);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = usableEnvLen - lag * 2;
    if (limit <= 10) continue;

    // Combine lag and double-lag (2 beats) to stabilize syncopated breakbeats
    for (let i = 0; i < limit; i++) {
      const a = onset[i];
      if (a < 0.04) continue;
      corr += a * (onset[i + lag] + 0.5 * onset[i + lag * 2]);
    }

    const candidateBpm = (60 * actualEnvHz) / lag;
    // Gentle Gaussian prior centered around 124 BPM
    const dist = Math.log2(candidateBpm / 124);
    const prior = Math.exp(-((dist * dist) / (2 * 0.42 * 0.42)));
    const score = (corr / limit) * (0.65 + 0.35 * prior);

    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  // Sub-sample parabolic refinement around bestLag
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const scoreAt = (lagVal: number) => {
      let c = 0;
      const lim = usableEnvLen - lagVal;
      for (let i = 0; i < lim; i++) c += onset[i] * onset[i + lagVal];
      return c / Math.max(1, lim);
    };
    const sPrev = scoreAt(bestLag - 1);
    const sCurr = scoreAt(bestLag);
    const sNext = scoreAt(bestLag + 1);
    const denom = sPrev - 2 * sCurr + sNext;
    if (Math.abs(denom) > 1e-9) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (sPrev - sNext)) / denom));
      refinedLag = bestLag + delta;
    }
  }

  const rawBpm = (60 * actualEnvHz) / refinedLag;
  const bpm = Math.round(foldIntoDjRange(rawBpm) * 10) / 10;

  // Estimate beat phase offset by folding onset energy onto one beat period
  const beatPeriodFrames = (60 * actualEnvHz) / bpm;
  const phaseBins = Math.max(16, Math.round(beatPeriodFrames));
  const phaseAccum = new Float32Array(phaseBins);

  for (let i = 0; i < usableEnvLen; i++) {
    const bin = Math.floor(((i % beatPeriodFrames) / beatPeriodFrames) * phaseBins) % phaseBins;
    phaseAccum[bin] += onset[i];
  }

  let bestPhaseBin = 0;
  let bestPhaseVal = -1;
  for (let b = 0; b < phaseBins; b++) {
    if (phaseAccum[b] > bestPhaseVal) {
      bestPhaseVal = phaseAccum[b];
      bestPhaseBin = b;
    }
  }

  const beatOffsetSec = (bestPhaseBin / phaseBins) * (60 / bpm);

  return {
    bpm: Number.isFinite(bpm) && bpm >= 60 && bpm <= 200 ? bpm : FALLBACK_BPM,
    beatOffsetSec: Number.isFinite(beatOffsetSec) ? beatOffsetSec : 0,
  };
}
