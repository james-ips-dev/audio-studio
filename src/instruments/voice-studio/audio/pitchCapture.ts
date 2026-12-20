import type { ScaleType, StepNoteEvent } from '../state/types';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const SCALE_INTERVALS: Record<ScaleType, ReadonlyArray<number>> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  pentatonicMinor: [0, 3, 5, 7, 10],
};

function rootNoteToSemitone(rootNote: string): number {
  const idx = NOTE_NAMES.indexOf(rootNote.toUpperCase());
  return idx >= 0 ? idx : 0;
}

function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

function midiToNoteName(midi: number): string {
  const clamped = Math.min(96, Math.max(24, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const name = NOTE_NAMES[clamped % 12];
  return `${name}${octave}`;
}

function quantizeMidiToScale(
  rawMidi: number,
  rootNote: string,
  scale: ScaleType
): number {
  const rootSemitone = rootNoteToSemitone(rootNote);
  const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.minor;
  const rounded = Math.round(rawMidi);
  const octaveBase = Math.floor((rounded - rootSemitone) / 12) * 12 + rootSemitone;

  let bestMidi = rounded;
  let bestDist = Infinity;
  for (let octShift = -1; octShift <= 1; octShift++) {
    for (const iv of intervals) {
      const candidate = octaveBase + octShift * 12 + iv;
      const dist = Math.abs(candidate - rawMidi);
      if (dist < bestDist) {
        bestDist = dist;
        bestMidi = candidate;
      }
    }
  }
  return bestMidi;
}

/**
 * Simple normalized autocorrelation pitch detector (80 Hz - 950 Hz vocal range).
 */
function detectPitchHz(
  buffer: Float32Array,
  sampleRate: number
): number | null {
  const size = buffer.length;
  let rms = 0;
  for (let i = 0; i < size; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / size);
  if (rms < 0.018) return null; // Too quiet / silence

  const minLag = Math.floor(sampleRate / 950);
  const maxLag = Math.min(Math.floor(sampleRate / 80), Math.floor(size / 2));

  let bestOffset = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < size - lag; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      sum += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const corr = denom > 0 ? sum / denom : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestOffset = lag;
    }
  }

  if (bestCorr < 0.72 || bestOffset <= 0) return null;
  return sampleRate / bestOffset;
}

interface RawPitchSample {
  timeMs: number;
  midi: number;
}

export class HumPitchRecorder {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private timerId: number | null = null;
  private samples: RawPitchSample[] = [];
  private startedAt: number = 0;
  private active: boolean = false;

  public isRecording(): boolean {
    return this.active;
  }

  public async start(): Promise<void> {
    this.stop();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtxCtor();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);

    this.stream = stream;
    this.audioCtx = ctx;
    this.analyser = analyser;
    this.samples = [];
    this.startedAt = performance.now();
    this.active = true;

    const timeData = new Float32Array(analyser.fftSize);
    this.timerId = window.setInterval(() => {
      if (!this.active || !this.analyser || !this.audioCtx) return;
      this.analyser.getFloatTimeDomainData(timeData);
      const hz = detectPitchHz(timeData, this.audioCtx.sampleRate);
      if (hz !== null) {
        this.samples.push({
          timeMs: performance.now() - this.startedAt,
          midi: freqToMidi(hz),
        });
      }
    }, 45);
  }

  public stopAndQuantize(
    bpm: number,
    rootNote: string,
    scale: ScaleType
  ): StepNoteEvent[] {
    const raw = [...this.samples];
    this.stop();

    if (raw.length === 0) return [];

    const stepMs = (60 / Math.max(60, Math.min(180, bpm)) / 4) * 1000;
    const buckets = new Map<number, number[]>();

    for (const s of raw) {
      const step = Math.floor(s.timeMs / stepMs) % 16;
      const list = buckets.get(step) ?? [];
      list.push(s.midi);
      buckets.set(step, list);
    }

    const events: StepNoteEvent[] = [];
    const sortedSteps = Array.from(buckets.keys()).sort((a, b) => a - b);

    for (const step of sortedSteps) {
      const values = buckets.get(step);
      if (!values || values.length === 0) continue;
      values.sort((a, b) => a - b);
      const medianMidi = values[Math.floor(values.length / 2)];
      const snappedMidi = quantizeMidiToScale(medianMidi, rootNote, scale);
      events.push({
        step,
        note: midiToNoteName(snappedMidi),
        lengthSteps: 2,
        velocity: 0.78,
      });
    }

    return events.slice(0, 16);
  }

  public stop(): void {
    this.active = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this.stream = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // Ignore
      }
      this.audioCtx = null;
    }
    this.analyser = null;
    this.samples = [];
  }
}
