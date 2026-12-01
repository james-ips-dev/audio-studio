/**
 * src/instruments/audio-arranger/types.ts
 *
 * Strictly isolated, non-destructive data model and timeline/automation math
 * helpers for AUDIO ARRANGER v1.0 (`audio-arranger`).
 */

export type SnapGridMode = 'off' | 'bar' | '1/2' | 'beat' | '1/8' | '1/16' | '0.1s';
export type TimeDisplayMode = 'bars' | 'seconds';
export type ArrangerToolMode = 'select' | 'range' | 'split' | 'automation';
export type ArrangerDeckTab = 'inspector' | 'mixer' | 'media' | 'export';
export type AudioExportFormat = 'wav' | 'mp3';
export type ExportScopeMode = 'arrangement' | 'loop' | 'selectedClip';

export interface TimeRangeSelection {
  trackIds: string[];
  startSec: number;
  endSec: number;
}

export interface ClipboardClipItem {
  relativeTrackOffset: number;
  offsetSec: number;
  template: ArrangerClip;
}

export interface ArrangerClipboard {
  spanSec: number;
  items: ClipboardClipItem[];
}

export interface VolumeAutomationPoint {
  id: string;
  timeSec: number; // >= 0 timeline position in seconds
  value: number;   // 0.0 (silence) .. 1.0 (0 dB unity) .. 1.25 (+1.94 dB boost)
}

export interface ArrangerClip {
  id: string;
  trackId: string;
  sampleId: string;
  name: string;
  color: string;
  startTimeSec: number; // Timeline start position (>= 0)
  durationSec: number;  // Visible timeline span (can exceed 1 cycle when loopEnabled)
  trimStartSec: number; // Start offset inside source AudioBuffer
  trimEndSec: number;   // End offset inside source AudioBuffer (1 cycle boundary)
  playbackRate: number; // 0.25 .. 4.0 (1.0 = original pitch & speed)
  gain: number;         // 0.0 .. 2.0 (1.0 = 0 dB unity)
  fadeInSec: number;    // Non-destructive fade-in duration in timeline seconds
  fadeOutSec: number;   // Non-destructive fade-out duration in timeline seconds
  loopEnabled: boolean; // Tiles [trimStartSec..trimEndSec] across durationSec
  reversed: boolean;    // Non-destructive reverse playback & waveform flip
  muted: boolean;
}

export interface TrackInsertFxConfig {
  eqEnabled: boolean;
  eqLowDb: number;       // -15 .. +15 dB (140 Hz lowshelf)
  eqMidDb: number;       // -15 .. +15 dB (1.1 kHz peaking)
  eqHighDb: number;      // -15 .. +15 dB (5.5 kHz highshelf)
  filterEnabled: boolean;
  filterType: 'lowpass' | 'highpass' | 'bandpass';
  filterCutoff: number;  // 40 .. 20000 Hz
  filterResonance: number; // 0.5 .. 12
  compEnabled: boolean;
  compThresholdDb: number; // -48 .. 0 dB
  compRatio: number;       // 1 .. 12
  driveEnabled: boolean;
  driveAmount: number;   // 0 .. 1
  chorusEnabled: boolean;
  chorusMix: number;     // 0 .. 1
  chorusRate: number;    // 0.1 .. 5 Hz
  delayEnabled: boolean;
  delayMix: number;      // 0 .. 1
  delayTimeSec: number;  // 0.05 .. 1.5 s
  delayFeedback: number; // 0 .. 0.85
}

export interface ArrangerTrack {
  id: string;
  name: string;
  color: string;
  volume: number;            // 0.0 .. 1.0 fader level
  pan: number;               // -1.0 (L) .. 0.0 (C) .. +1.0 (R)
  mute: boolean;
  solo: boolean;
  recordArmed: boolean;
  automationVisible: boolean;
  reverbSend: number;        // 0.0 .. 1.0
  delaySend: number;         // 0.0 .. 1.0
  fx: TrackInsertFxConfig;
  automationPoints: VolumeAutomationPoint[]; // Always kept sorted by timeSec ascending
}

export interface ArrangerMasterConfig {
  volume: number;        // 0.0 .. 1.0
  reverbDecay: number;   // 0.3 .. 5.0 s
  reverbReturn: number;  // 0.0 .. 1.0
  delayTimeSec: number;  // 0.08 .. 1.2 s
  delayFeedback: number; // 0.0 .. 0.82
  delayReturn: number;   // 0.0 .. 1.0
  limiterEnabled: boolean;
}

export interface ArrangerProject {
  id: string;
  name: string;
  bpm: number;
  beatsPerBar: 3 | 4 | 6;
  snapMode: SnapGridMode;
  timeDisplay: TimeDisplayMode;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  tracks: ArrangerTrack[];
  clips: ArrangerClip[];
  master: ArrangerMasterConfig;
  ecoMode: boolean;
  safeLockEnabled: boolean;
  updatedAt: number;
}

export interface AudioExportOptions {
  format: AudioExportFormat;
  scope: ExportScopeMode;
  sampleRate: 44100 | 48000;
  selectedClipId?: string | null;
  includeTailSec?: number;
}

export const TRACK_COLOR_PALETTE: readonly string[] = [
  '#A855F7', // Violet
  '#38BDF8', // Sky
  '#10B981', // Emerald
  '#F43F5E', // Rose
  '#F59E0B', // Amber
  '#22D3EE', // Cyan
  '#EC4899', // Pink
  '#818CF8', // Indigo
];

export function createDefaultTrackFx(): TrackInsertFxConfig {
  return {
    eqEnabled: true,
    eqLowDb: 0,
    eqMidDb: 0,
    eqHighDb: 0,
    filterEnabled: false,
    filterType: 'lowpass',
    filterCutoff: 18000,
    filterResonance: 0.8,
    compEnabled: false,
    compThresholdDb: -18,
    compRatio: 3.5,
    driveEnabled: false,
    driveAmount: 0.25,
    chorusEnabled: false,
    chorusMix: 0.32,
    chorusRate: 0.8,
    delayEnabled: false,
    delayMix: 0.25,
    delayTimeSec: 0.375,
    delayFeedback: 0.35,
  };
}

export function createArrangerTrack(
  index: number,
  overrides?: Partial<ArrangerTrack>
): ArrangerTrack {
  const color =
    overrides?.color ?? TRACK_COLOR_PALETTE[index % TRACK_COLOR_PALETTE.length];
  return {
    id: overrides?.id ?? `trk_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    name: overrides?.name ?? `AUDIO ${index + 1}`,
    color,
    volume: overrides?.volume ?? 0.85,
    pan: overrides?.pan ?? 0,
    mute: overrides?.mute ?? false,
    solo: overrides?.solo ?? false,
    recordArmed: overrides?.recordArmed ?? false,
    automationVisible: overrides?.automationVisible ?? false,
    reverbSend: overrides?.reverbSend ?? 0.12,
    delaySend: overrides?.delaySend ?? 0,
    fx: overrides?.fx ?? createDefaultTrackFx(),
    automationPoints: overrides?.automationPoints ?? [],
  };
}

export function getSecondsPerBeat(bpm: number): number {
  return 60 / Math.max(20, Math.min(300, bpm || 120));
}

export function getSecondsPerBar(bpm: number, beatsPerBar: number): number {
  return getSecondsPerBeat(bpm) * Math.max(1, beatsPerBar || 4);
}

export function getSnapIntervalSec(
  snapMode: SnapGridMode,
  bpm: number,
  beatsPerBar: number
): number {
  const spBeat = getSecondsPerBeat(bpm);
  const spBar = spBeat * Math.max(1, beatsPerBar);
  switch (snapMode) {
    case 'bar':
      return spBar;
    case '1/2':
      return spBar / 2;
    case 'beat':
      return spBeat;
    case '1/8':
      return spBeat / 2;
    case '1/16':
      return spBeat / 4;
    case '0.1s':
      return 0.1;
    case 'off':
      return 0;
  }
}

export function snapTimelineSec(
  rawSec: number,
  snapMode: SnapGridMode,
  bpm: number,
  beatsPerBar: number,
  bypassSnap: boolean = false
): number {
  const bounded = Math.max(0, rawSec);
  if (bypassSnap || snapMode === 'off') {
    return Number(bounded.toFixed(4));
  }
  const step = getSnapIntervalSec(snapMode, bpm, beatsPerBar);
  if (step <= 0) return Number(bounded.toFixed(4));
  return Number((Math.round(bounded / step) * step).toFixed(4));
}

export function formatBarsBeatsSixteenths(
  timeSec: number,
  bpm: number,
  beatsPerBar: number
): string {
  const safeSec = Math.max(0, timeSec);
  const spBeat = getSecondsPerBeat(bpm);
  const totalBeats = safeSec / spBeat;
  const barIndex = Math.floor(totalBeats / beatsPerBar);
  const beatInBar = Math.floor(totalBeats % beatsPerBar);
  const sixteenth = Math.floor(((totalBeats % 1) * 4) + 1e-6);
  return `${String(barIndex + 1).padStart(3, '0')}.${beatInBar + 1}.${sixteenth + 1}`;
}

export function formatMinutesSecondsMs(timeSec: number): string {
  const safe = Math.max(0, timeSec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100 + 1e-6);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/**
 * Duration in timeline seconds of a single unlooped pass of `clip`.
 */
export function getClipSingleCycleSec(clip: ArrangerClip): number {
  const rawBufSpan = Math.max(0.01, clip.trimEndSec - clip.trimStartSec);
  const rate = Math.max(0.25, Math.min(4.0, clip.playbackRate || 1));
  return rawBufSpan / rate;
}

/**
 * Evaluates a track's piecewise-linear volume automation curve at `timeSec`.
 * Returns `1.0` (0 dB unity) when no automation points exist.
 */
export function evaluateAutomationAt(
  points: readonly VolumeAutomationPoint[],
  timeSec: number
): number {
  if (!points || points.length === 0) return 1.0;
  if (points.length === 1 || timeSec <= points[0].timeSec) {
    return Math.max(0, Math.min(1.25, points[0].value));
  }
  const last = points[points.length - 1];
  if (timeSec >= last.timeSec) {
    return Math.max(0, Math.min(1.25, last.value));
  }
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (timeSec >= p0.timeSec && timeSec <= p1.timeSec) {
      const span = Math.max(1e-6, p1.timeSec - p0.timeSec);
      const t = (timeSec - p0.timeSec) / span;
      const v = p0.value + t * (p1.value - p0.value);
      return Math.max(0, Math.min(1.25, v));
    }
  }
  return 1.0;
}

export function sortAutomationPoints(
  points: readonly VolumeAutomationPoint[]
): VolumeAutomationPoint[] {
  return [...points].sort((a, b) => a.timeSec - b.timeSec);
}

export function getArrangementEndSec(project: ArrangerProject): number {
  let maxEnd = 0;
  for (const clip of project.clips) {
    if (!clip.muted) {
      const end = clip.startTimeSec + clip.durationSec;
      if (end > maxEnd) maxEnd = end;
    }
  }
  if (maxEnd <= 0.05) {
    return Math.max(4, project.loopEndSec || getSecondsPerBar(project.bpm, project.beatsPerBar) * 4);
  }
  return maxEnd;
}

export function extractArrangerSampleIds(project: ArrangerProject): string[] {
  const set = new Set<string>();
  for (const clip of project.clips) {
    if (clip.sampleId) set.add(clip.sampleId);
  }
  return Array.from(set);
}

export function gainToDbString(gain: number): string {
  if (gain <= 0.0005) return '-∞ dB';
  const db = 20 * Math.log10(gain);
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

/**
 * Splits a single `ArrangerClip` non-destructively at `splitTimeSec` (handling both
 * normal, reversed, and tiled-loop clips). Returns `[clip]` unchanged if `splitTimeSec`
 * does not strictly intersect `(clip.startTimeSec, clip.startTimeSec + clip.durationSec)`.
 */
export function splitSingleClipAtTime(
  target: ArrangerClip,
  splitTimeSec: number
): ArrangerClip[] {
  const clipEnd = target.startTimeSec + target.durationSec;
  if (
    splitTimeSec <= target.startTimeSec + 0.015 ||
    splitTimeSec >= clipEnd - 0.015
  ) {
    return [target];
  }

  const uid = () =>
    `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const leftDur = Number((splitTimeSec - target.startTimeSec).toFixed(4));
  const rightDur = Number((clipEnd - splitTimeSec).toFixed(4));
  const rate = Math.max(0.25, Math.min(4.0, target.playbackRate || 1));
  const singleCycle = getClipSingleCycleSec(target);

  const leftClip: ArrangerClip = {
    ...target,
    id: uid(),
    durationSec: leftDur,
    loopEnabled: target.loopEnabled && leftDur > singleCycle + 0.01,
    fadeInSec: Math.min(target.fadeInSec, leftDur * 0.8),
    fadeOutSec: 0.006,
  };

  const out: ArrangerClip[] = [leftClip];

  if (!target.loopEnabled) {
    out.push({
      ...target,
      id: uid(),
      startTimeSec: Number(splitTimeSec.toFixed(4)),
      durationSec: rightDur,
      trimStartSec: target.reversed
        ? target.trimStartSec
        : Number((target.trimStartSec + leftDur * rate).toFixed(4)),
      trimEndSec: target.reversed
        ? Number((target.trimEndSec - leftDur * rate).toFixed(4))
        : target.trimEndSec,
      fadeInSec: 0.006,
      fadeOutSec: Math.min(target.fadeOutSec, rightDur * 0.8),
    });
  } else {
    const offsetInCycleTl = leftDur % singleCycle;
    const onSeam =
      offsetInCycleTl < 0.012 || singleCycle - offsetInCycleTl < 0.012;

    if (onSeam) {
      out.push({
        ...target,
        id: uid(),
        startTimeSec: Number(splitTimeSec.toFixed(4)),
        durationSec: rightDur,
        loopEnabled: rightDur > singleCycle + 0.01,
        fadeInSec: 0.006,
        fadeOutSec: Math.min(target.fadeOutSec, rightDur * 0.8),
      });
    } else {
      const remInCycleTl = Math.min(rightDur, singleCycle - offsetInCycleTl);
      out.push({
        ...target,
        id: uid(),
        startTimeSec: Number(splitTimeSec.toFixed(4)),
        durationSec: Number(remInCycleTl.toFixed(4)),
        trimStartSec: Number(
          (target.trimStartSec + offsetInCycleTl * rate).toFixed(4)
        ),
        loopEnabled: false,
        fadeInSec: 0.006,
        fadeOutSec: 0.006,
      });
      const afterRemTl = rightDur - remInCycleTl;
      if (afterRemTl > 0.02) {
        out.push({
          ...target,
          id: uid(),
          startTimeSec: Number((splitTimeSec + remInCycleTl).toFixed(4)),
          durationSec: Number(afterRemTl.toFixed(4)),
          loopEnabled: afterRemTl > singleCycle + 0.01,
          fadeInSec: 0.006,
          fadeOutSec: Math.min(target.fadeOutSec, afterRemTl * 0.8),
        });
      }
    }
  }

  return out;
}

/**
 * Non-destructively slices `project.clips` across `range` (`[startSec, endSec]` on `range.trackIds`),
 * returning both the extracted clipboard items inside the highlighted range and the remaining
 * clips outside the range (for Cut / Delete).
 */
export function sliceProjectByRange(
  project: ArrangerProject,
  range: TimeRangeSelection
): {
  clipboard: ArrangerClipboard;
  remainingClips: ArrangerClip[];
} {
  const startSec = Math.min(range.startSec, range.endSec);
  const endSec = Math.max(range.startSec, range.endSec);
  const spanSec = Math.max(0.02, Number((endSec - startSec).toFixed(4)));
  const selectedTrackSet = new Set(range.trackIds);

  const trackIndexById = new Map<string, number>();
  project.tracks.forEach((t, i) => trackIndexById.set(t.id, i));

  let minTrackIdx = Infinity;
  for (const tid of range.trackIds) {
    const idx = trackIndexById.get(tid);
    if (idx !== undefined && idx < minTrackIdx) minTrackIdx = idx;
  }
  if (!Number.isFinite(minTrackIdx)) minTrackIdx = 0;

  const remainingClips: ArrangerClip[] = [];
  const items: ClipboardClipItem[] = [];

  for (const clip of project.clips) {
    if (!selectedTrackSet.has(clip.trackId)) {
      remainingClips.push(clip);
      continue;
    }
    const clipEnd = clip.startTimeSec + clip.durationSec;
    if (clipEnd <= startSec + 0.008 || clip.startTimeSec >= endSec - 0.008) {
      remainingClips.push(clip);
      continue;
    }

    const afterLeftCut = splitSingleClipAtTime(clip, startSec);
    const pieces = afterLeftCut.flatMap((p) => splitSingleClipAtTime(p, endSec));

    for (const piece of pieces) {
      const mid = piece.startTimeSec + piece.durationSec * 0.5;
      if (mid >= startSec && mid <= endSec) {
        const tIdx = trackIndexById.get(piece.trackId) ?? minTrackIdx;
        items.push({
          relativeTrackOffset: Math.max(0, tIdx - minTrackIdx),
          offsetSec: Math.max(0, Number((piece.startTimeSec - startSec).toFixed(4))),
          template: { ...piece },
        });
      } else {
        remainingClips.push(piece);
      }
    }
  }

  return {
    clipboard: { spanSec, items },
    remainingClips,
  };
}

/**
 * Pastes `clipboard` items starting at `pasteStartSec` anchored at `anchorTrackId`,
 * cleanly punching space on overlapping clips so pasted audio never double-stacks.
 */
export function pasteClipboardAtTime(
  project: ArrangerProject,
  clipboard: ArrangerClipboard,
  anchorTrackId: string,
  pasteStartSec: number
): { nextProject: ArrangerProject; pastedClipIds: string[] } {
  if (clipboard.items.length === 0) {
    return { nextProject: project, pastedClipIds: [] };
  }

  const nextTracks = [...project.tracks];
  let anchorIdx = nextTracks.findIndex((t) => t.id === anchorTrackId);
  if (anchorIdx < 0) anchorIdx = 0;

  const maxOffset = Math.max(
    0,
    ...clipboard.items.map((it) => it.relativeTrackOffset)
  );
  while (nextTracks.length <= anchorIdx + maxOffset) {
    nextTracks.push(createArrangerTrack(nextTracks.length));
  }

  let workingClips = [...project.clips];
  const pastedClips: ArrangerClip[] = [];
  const pastedClipIds: string[] = [];

  for (const item of clipboard.items) {
    const destTrack = nextTracks[anchorIdx + item.relativeTrackOffset];
    const itemStart = Math.max(
      0,
      Number((pasteStartSec + item.offsetSec).toFixed(4))
    );
    const itemEnd = Number((itemStart + item.template.durationSec).toFixed(4));

    // Punch clean non-destructive hole on destTrack across [itemStart, itemEnd]
    workingClips = workingClips.flatMap((existing) => {
      if (existing.trackId !== destTrack.id) return [existing];
      const exEnd = existing.startTimeSec + existing.durationSec;
      if (exEnd <= itemStart + 0.008 || existing.startTimeSec >= itemEnd - 0.008) {
        return [existing];
      }
      const p1 = splitSingleClipAtTime(existing, itemStart);
      const p2 = p1.flatMap((p) => splitSingleClipAtTime(p, itemEnd));
      return p2.filter((p) => {
        const mid = p.startTimeSec + p.durationSec * 0.5;
        return mid < itemStart || mid > itemEnd;
      });
    });

    const newId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    pastedClipIds.push(newId);
    pastedClips.push({
      ...item.template,
      id: newId,
      trackId: destTrack.id,
      color: destTrack.color,
      startTimeSec: itemStart,
    });
  }

  return {
    nextProject: {
      ...project,
      tracks: nextTracks,
      clips: [...workingClips, ...pastedClips],
    },
    pastedClipIds,
  };
}
