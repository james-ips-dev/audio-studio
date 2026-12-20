export type DeckId = 'A' | 'B';
export type DjUiMode = 'beginner' | 'pro';
export type CrossfaderCurve = 'smooth' | 'cut';
export type PitchRangePercent = 8 | 16;
export type CrateFilter = 'all' | 'demo' | 'user';

export const DECK_ACCENT: Record<DeckId, string> = {
  A: '#22D3EE',
  B: '#FB923C',
};

export const HOT_CUE_COLORS: readonly string[] = [
  '#38BDF8',
  '#34D399',
  '#FBBF24',
  '#F43F5E',
];

export const BEAT_LOOP_OPTIONS: readonly number[] = [1, 2, 4, 8];

export interface BeatLoopState {
  active: boolean;
  beats: number;
  startSec: number;
  endSec: number;
}

export interface DjTrackRecord {
  id: string;
  title: string;
  artist: string;
  source: 'demo' | 'user';
  mimeType: string;
  durationSec: number;
  bpm: number;
  beatOffsetSec: number;
  overviewPeaks: number[];
  detailPeaks: number[];
  hotCues: (number | null)[];
  createdAt: number;
  sizeBytes: number;
  demoId?: string;
  isAnalyzed: boolean;
}

export interface DeckState {
  trackId: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  playbackRate: number;
  pitchRange: PitchRangePercent;
  keyLock: boolean;
  trimDb: number;
  eqLowDb: number;
  eqMidDb: number;
  eqHighDb: number;
  killLow: boolean;
  killMid: boolean;
  killHigh: boolean;
  filter: number; // -1 (LPF) .. 0 (bypass) .. +1 (HPF)
  volume: number; // 0..1
  cueEnabled: boolean;
  repeatTrack: boolean;
  mainCueSec: number;
  loop: BeatLoopState;
  syncLocked: boolean;
}

export interface MixerPrefs {
  mode: DjUiMode;
  crossfader: number; // -1 (A) .. 0 (Center) .. +1 (B)
  crossfaderCurve: CrossfaderCurve;
  masterVolume: number; // 0..1
  cueMix: number; // 0 (Master) .. 1 (Cue)
  splitMono: boolean;
}

export interface TrackMetaOverride {
  bpm?: number;
  beatOffsetSec?: number;
  hotCues?: (number | null)[];
}

export interface DjAutosavePayload {
  prefs: MixerPrefs;
  crateOrder: string[];
  trackMetaOverrides: Record<string, TrackMetaOverride>;
  loadedDeckA: string | null;
  loadedDeckB: string | null;
}

export interface DeckTelemetry {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  vuLevel: number;
}

export interface MixerTelemetry {
  A: DeckTelemetry;
  B: DeckTelemetry;
  masterVu: number;
}

export function createDefaultLoopState(): BeatLoopState {
  return {
    active: false,
    beats: 4,
    startSec: 0,
    endSec: 0,
  };
}

export function createDefaultDeckState(): DeckState {
  return {
    trackId: null,
    isPlaying: false,
    isLoading: false,
    playbackRate: 1,
    pitchRange: 8,
    keyLock: true,
    trimDb: 0,
    eqLowDb: 0,
    eqMidDb: 0,
    eqHighDb: 0,
    killLow: false,
    killMid: false,
    killHigh: false,
    filter: 0,
    volume: 0.88,
    cueEnabled: false,
    repeatTrack: true,
    mainCueSec: 0,
    loop: createDefaultLoopState(),
    syncLocked: false,
  };
}

export function createDefaultMixerPrefs(): MixerPrefs {
  return {
    mode: 'beginner',
    crossfader: 0,
    crossfaderCurve: 'smooth',
    masterVolume: 0.85,
    cueMix: 0.5,
    splitMono: false,
  };
}

export function formatTimeMMSS(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTimeWithTenths(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const secs = Math.floor(rem);
  const tenths = Math.floor((rem - secs) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function dbToLinear(db: number): number {
  if (db <= -48) return 0;
  return Math.pow(10, db / 20);
}
