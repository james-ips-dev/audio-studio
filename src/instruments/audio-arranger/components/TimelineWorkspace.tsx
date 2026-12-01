/**
 * src/instruments/audio-arranger/components/TimelineWorkspace.tsx
 *
 * Multi-Track DAW Arranger Timeline (GarageBand / Audacity / Sony Vegas style):
 * - Synced Left Track Header Rack (Name, Mute, Solo, Auto Line, Arm, Vol, BipolarPanSlider, Peak LED)
 * - Sticky Top Ruler Canvas (Bars/Beats + Seconds, Playhead Scrubbing, Draggable Loop Region Bar)
 * - Non-Destructive Clip Interactions:
 *   - Body drag across time & tracks (Snap-to-grid; hold Alt to slip freely)
 *   - Left `[` edge trim (time-locked start trim)
 *   - Upper-Right `🔁` loop handle (GarageBand-style drag-to-repeat instances)
 *   - Lower-Right `]` edge trim
 *   - Top inset `◆` Fade-In / Fade-Out curve handles
 *   - Razor / Split tool (`✂️`) with live slice cursor guide
 * - OS File Drag-and-Drop & Media Browser Sample Drop directly onto tracks or `+ ADD TRACK` zone!
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BipolarPanSlider } from '../../../shared-ui/BipolarPanSlider';
import {
  formatMinutesSecondsMs,
  getArrangementEndSec,
  getClipSingleCycleSec,
  getSecondsPerBar,
  getSecondsPerBeat,
  snapTimelineSec,
  type ArrangerClip,
  type ArrangerProject,
  type ArrangerToolMode,
  type ArrangerTrack,
  type TimeRangeSelection,
  type VolumeAutomationPoint,
} from '../types';
import { ClipWaveformCanvas } from './ClipWaveformCanvas';
import { TrackAutomationOverlay } from './TrackAutomationOverlay';

export const SAMPLE_DRAG_MIME = 'application/x-studio-sample-id';

export interface TimelineWorkspaceProps {
  project: ArrangerProject;
  isPlaying: boolean;
  toolMode: ArrangerToolMode;
  pixelsPerSecond: number;
  focusedTrackId: string;
  selectedClipId: string | null;
  rangeSelection: TimeRangeSelection | null;
  bufferMap: Map<string, AudioBuffer>;
  getPlayheadSec: () => number;
  getTrackPeakLevel: (trackId: string) => number;
  onSetPixelsPerSecond: (nextPps: number) => void;
  onSelectTrack: (trackId: string) => void;
  onSelectClip: (clipId: string | null, openInspector?: boolean) => void;
  onChangeRangeSelection: (next: TimeRangeSelection | null) => void;
  onCutRange: () => void;
  onCopyRange: () => void;
  onDeleteRange: () => void;
  onSeek: (timelineSec: number) => void;
  onBeginGesture: () => void;
  onUpdateProjectLive: (updater: (prev: ArrangerProject) => ArrangerProject) => void;
  onCommitProjectChange: (updater: (prev: ArrangerProject) => ArrangerProject) => void;
  onAddTrack: () => void;
  onDeleteTrack: (trackId: string) => void;
  onDuplicateClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onSplitClipAtTime: (clipId: string, splitTimeSec: number) => void;
  onDropExternalFiles: (
    files: File[],
    targetTrackId: string | null,
    dropTimeSec: number
  ) => void;
  onDropSampleId: (
    sampleId: string,
    targetTrackId: string | null,
    dropTimeSec: number
  ) => void;
}

const RULER_HEIGHT_PX = 34;

export const TimelineWorkspace: React.FC<TimelineWorkspaceProps> = ({
  project,
  isPlaying,
  toolMode,
  pixelsPerSecond,
  focusedTrackId,
  selectedClipId,
  rangeSelection,
  bufferMap,
  getPlayheadSec,
  getTrackPeakLevel,
  onSetPixelsPerSecond,
  onSelectTrack,
  onSelectClip,
  onChangeRangeSelection,
  onCutRange,
  onCopyRange,
  onDeleteRange,
  onSeek,
  onBeginGesture,
  onUpdateProjectLive,
  onCommitProjectChange,
  onAddTrack,
  onDeleteTrack,
  onDuplicateClip,
  onDeleteClip,
  onSplitClipAtTime,
  onDropExternalFiles,
  onDropSampleId,
}) => {
  const headersScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const rulerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const rulerPlayheadRef = useRef<HTMLDivElement | null>(null);
  const trackLedRefs = useRef<Map<string, HTMLSpanElement>>(new Map());

  const [scrollLeftPx, setScrollLeftPx] = useState<number>(0);
  const [viewportWidthPx, setViewportWidthPx] = useState<number>(960);
  const [viewportHeightPx, setViewportHeightPx] = useState<number>(360);
  const [dragOverTrackId, setDragOverTrackId] = useState<string | '__new__' | null>(
    null
  );
  const [razorHover, setRazorHover] = useState<{
    clipId: string;
    timeSec: number;
  } | null>(null);

  // Taller lane height automatically when editing 1–2 tracks (Audacity single-clip feel!)
  const laneHeightPx =
    project.tracks.length === 1
      ? Math.max(148, Math.min(240, viewportHeightPx - RULER_HEIGHT_PX - 46))
      : project.tracks.length === 2
        ? 104
        : 82;

  const totalTimelineSec = Math.max(
    45,
    getArrangementEndSec(project) + getSecondsPerBar(project.bpm, project.beatsPerBar) * 8,
    project.loopEndSec + 16
  );
  const totalCanvasWidthPx = Math.ceil(totalTimelineSec * pixelsPerSecond);

  // Observe viewport size for virtualized canvas rendering
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const sync = () => {
      setViewportWidthPx(Math.max(240, el.clientWidth));
      setViewportHeightPx(Math.max(140, el.clientHeight));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ctrl + Wheel cursor-anchored horizontal zoom
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const cursorOffsetX = e.clientX - rect.left;
        const anchorSec =
          (el.scrollLeft + cursorOffsetX) / Math.max(1, pixelsPerSecond);
        const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        const nextPps = Math.max(
          8,
          Math.min(800, Number((pixelsPerSecond * factor).toFixed(2)))
        );
        onSetPixelsPerSecond(nextPps);
        requestAnimationFrame(() => {
          if (timelineScrollRef.current) {
            const nextScroll = Math.max(
              0,
              anchorSec * nextPps - cursorOffsetX
            );
            timelineScrollRef.current.scrollLeft = nextScroll;
            setScrollLeftPx(nextScroll);
          }
        });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pixelsPerSecond, onSetPixelsPerSecond]);

  // 60fps Playhead & Track Peak LED animation without React re-renders
  const animRefs = useRef({
    pixelsPerSecond,
    isPlaying,
    tracks: project.tracks,
    getPlayheadSec,
    getTrackPeakLevel,
  });
  useEffect(() => {
    animRefs.current = {
      pixelsPerSecond,
      isPlaying,
      tracks: project.tracks,
      getPlayheadSec,
      getTrackPeakLevel,
    };
  }, [
    pixelsPerSecond,
    isPlaying,
    project.tracks,
    getPlayheadSec,
    getTrackPeakLevel,
  ]);

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const {
        pixelsPerSecond: pps,
        isPlaying: playing,
        tracks,
        getPlayheadSec: readSec,
        getTrackPeakLevel: readPeak,
      } = animRefs.current;
      const x = readSec() * pps;
      if (playheadRef.current) {
        playheadRef.current.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
      }
      if (rulerPlayheadRef.current) {
        rulerPlayheadRef.current.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
      }

      for (const t of tracks) {
        const led = trackLedRefs.current.get(t.id);
        if (!led) continue;
        if (!playing) {
          led.style.backgroundColor = 'rgba(255,255,255,0.16)';
          continue;
        }
        const pk = readPeak(t.id);
        if (pk > 0.9) led.style.backgroundColor = '#F43F5E';
        else if (pk > 0.65) led.style.backgroundColor = '#FBBF24';
        else if (pk > 0.03) led.style.backgroundColor = '#34D399';
        else led.style.backgroundColor = 'rgba(255,255,255,0.16)';
      }

      // Gentle auto-scroll during playback when playhead exits right edge
      const scroller = timelineScrollRef.current;
      if (playing && scroller) {
        const rightEdge = scroller.scrollLeft + scroller.clientWidth - 48;
        if (x > rightEdge && x < rightEdge + 120) {
          const next = Math.max(0, x - scroller.clientWidth * 0.25);
          scroller.scrollLeft = next;
          setScrollLeftPx(next);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Draw Sticky Ruler & Background Bar/Beat Grid on Viewport-Pinned Canvases
  useEffect(() => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const safeW = Math.max(120, Math.ceil(viewportWidthPx));
    const spBeat = getSecondsPerBeat(project.bpm);
    const spBar = getSecondsPerBar(project.bpm, project.beatsPerBar);
    const barPx = spBar * pixelsPerSecond;
    const beatPx = spBeat * pixelsPerSecond;

    // Choose readable major bar stride so labels never overlap when zoomed out
    let barStride = 1;
    while (barPx * barStride < 54) {
      barStride *= 2;
    }

    // 1. Ruler Canvas
    const rCanvas = rulerCanvasRef.current;
    if (rCanvas) {
      rCanvas.width = Math.floor(safeW * dpr);
      rCanvas.height = Math.floor(RULER_HEIGHT_PX * dpr);
      const ctx = rCanvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#11141D';
        ctx.fillRect(0, 0, safeW, RULER_HEIGHT_PX);

        // Top loop strip track
        ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
        ctx.fillRect(0, 0, safeW, 13);

        const viewStartSec = scrollLeftPx / pixelsPerSecond;
        const viewEndSec = (scrollLeftPx + safeW) / pixelsPerSecond;
        const firstBar = Math.max(0, Math.floor(viewStartSec / spBar));
        const lastBar = Math.ceil(viewEndSec / spBar);

        ctx.font = 'bold 9.5px ui-monospace, monospace';
        ctx.textBaseline = 'middle';

        for (let b = firstBar; b <= lastBar; b++) {
          const barSec = b * spBar;
          const x = barSec * pixelsPerSecond - scrollLeftPx;

          if (b % barStride === 0) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.beginPath();
            ctx.moveTo(x, 14);
            ctx.lineTo(x, RULER_HEIGHT_PX);
            ctx.stroke();

            const primaryLabel =
              project.timeDisplay === 'bars'
                ? `${b + 1}`
                : formatMinutesSecondsMs(barSec).slice(0, 5);
            const secondaryLabel =
              project.timeDisplay === 'bars'
                ? `${Math.floor(barSec / 60)}:${String(Math.floor(barSec % 60)).padStart(2, '0')}`
                : `B${b + 1}`;

            ctx.fillStyle = '#E5E7EB';
            ctx.fillText(primaryLabel, x + 4, 23);
            if (barPx * barStride >= 92) {
              ctx.fillStyle = 'rgba(156, 163, 175, 0.72)';
              ctx.font = '8.5px ui-monospace, monospace';
              ctx.fillText(secondaryLabel, x + 32, 23);
              ctx.font = 'bold 9.5px ui-monospace, monospace';
            }
          } else if (barPx >= 18) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.beginPath();
            ctx.moveTo(x, 22);
            ctx.lineTo(x, RULER_HEIGHT_PX);
            ctx.stroke();
          }

          if (beatPx >= 16) {
            for (let beat = 1; beat < project.beatsPerBar; beat++) {
              const bx = (barSec + beat * spBeat) * pixelsPerSecond - scrollLeftPx;
              if (bx < 0 || bx > safeW) continue;
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
              ctx.beginPath();
              ctx.moveTo(bx, 26);
              ctx.lineTo(bx, RULER_HEIGHT_PX);
              ctx.stroke();
            }
          }
        }
      }
    }

    // 2. Background Grid Canvas
    const gCanvas = gridCanvasRef.current;
    const totalLanesH = Math.max(
      viewportHeightPx - RULER_HEIGHT_PX,
      project.tracks.length * laneHeightPx + 44
    );
    if (gCanvas) {
      gCanvas.width = Math.floor(safeW * dpr);
      gCanvas.height = Math.floor(totalLanesH * dpr);
      const ctx = gCanvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, safeW, totalLanesH);

        const viewStartSec = scrollLeftPx / pixelsPerSecond;
        const viewEndSec = (scrollLeftPx + safeW) / pixelsPerSecond;
        const firstBar = Math.max(0, Math.floor(viewStartSec / spBar));
        const lastBar = Math.ceil(viewEndSec / spBar);

        for (let b = firstBar; b <= lastBar; b++) {
          const barSec = b * spBar;
          const x = barSec * pixelsPerSecond - scrollLeftPx;

          // Subtle alternating 4-bar studio shading
          if (Math.floor(b / 4) % 2 === 1 && b === Math.floor(b / 4) * 4) {
            const w4 = spBar * 4 * pixelsPerSecond;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.016)';
            ctx.fillRect(x, 0, w4, totalLanesH);
          }

          ctx.strokeStyle =
            b % 4 === 0
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(255, 255, 255, 0.075)';
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, totalLanesH);
          ctx.stroke();

          if (beatPx >= 18) {
            for (let beat = 1; beat < project.beatsPerBar; beat++) {
              const bx = (barSec + beat * spBeat) * pixelsPerSecond - scrollLeftPx;
              if (bx < 0 || bx > safeW) continue;
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
              ctx.beginPath();
              ctx.moveTo(bx, 0);
              ctx.lineTo(bx, totalLanesH);
              ctx.stroke();
            }
          }
        }
      }
    }
  }, [
    viewportWidthPx,
    viewportHeightPx,
    scrollLeftPx,
    pixelsPerSecond,
    project.bpm,
    project.beatsPerBar,
    project.timeDisplay,
    project.tracks.length,
    laneHeightPx,
  ]);

  const clientXToTimelineSec = useCallback(
    (clientX: number): number => {
      const scroller = timelineScrollRef.current;
      if (!scroller) return 0;
      const rect = scroller.getBoundingClientRect();
      const totalX = scroller.scrollLeft + (clientX - rect.left);
      return Math.max(0, totalX / Math.max(1, pixelsPerSecond));
    },
    [pixelsPerSecond]
  );

  // Ruler Playhead Scrubbing
  const handleRulerScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);

    const scrubAt = (clientX: number, altKey: boolean) => {
      const raw = clientXToTimelineSec(clientX);
      const snapped = altKey
        ? raw
        : snapTimelineSec(
            raw,
            project.snapMode === 'bar' ? 'beat' : project.snapMode,
            project.bpm,
            project.beatsPerBar,
            false
          );
      onSeek(snapped);
    };
    scrubAt(e.clientX, e.altKey);

    const onMove = (ev: PointerEvent) => scrubAt(ev.clientX, ev.altKey);
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      try {
        if (el.hasPointerCapture(ev.pointerId)) {
          el.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // Ignore
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Loop Region Dragging (Start / End / Body)
  const handleLoopBarDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'start' | 'end' | 'body'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    onBeginGesture();
    const originX = e.clientX;
    const origStart = project.loopStartSec;
    const origEnd = project.loopEndSec;
    const span = Math.max(0.25, origEnd - origStart);

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - originX) / Math.max(1, pixelsPerSecond);
      if (mode === 'body') {
        const nextStart = snapTimelineSec(
          Math.max(0, origStart + deltaSec),
          project.snapMode,
          project.bpm,
          project.beatsPerBar,
          ev.altKey
        );
        onUpdateProjectLive((prev) => ({
          ...prev,
          loopEnabled: true,
          loopStartSec: nextStart,
          loopEndSec: Number((nextStart + span).toFixed(4)),
        }));
      } else if (mode === 'start') {
        const nextStart = Math.min(
          origEnd - 0.25,
          snapTimelineSec(
            Math.max(0, origStart + deltaSec),
            project.snapMode,
            project.bpm,
            project.beatsPerBar,
            ev.altKey
          )
        );
        onUpdateProjectLive((prev) => ({
          ...prev,
          loopEnabled: true,
          loopStartSec: nextStart,
        }));
      } else {
        const nextEnd = Math.max(
          origStart + 0.25,
          snapTimelineSec(
            origEnd + deltaSec,
            project.snapMode,
            project.bpm,
            project.beatsPerBar,
            ev.altKey
          )
        );
        onUpdateProjectLive((prev) => ({
          ...prev,
          loopEnabled: true,
          loopEndSec: nextEnd,
        }));
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Non-Destructive Clip Gesture Handler
  const startClipGesture = (
    e: React.PointerEvent<HTMLElement>,
    clip: ArrangerClip,
    kind: 'move' | 'trimStart' | 'trimEnd' | 'loopExtend' | 'fadeIn' | 'fadeOut'
  ) => {
    if (project.safeLockEnabled) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    onSelectClip(clip.id, false);
    onSelectTrack(clip.trackId);
    onBeginGesture();

    const originX = e.clientX;
    const originClip = { ...clip };
    const sourceBuffer = bufferMap.get(clip.sampleId);
    const maxBufferDuration = sourceBuffer
      ? sourceBuffer.duration
      : Math.max(clip.trimEndSec, clip.durationSec);
    const singleCycleSec = getClipSingleCycleSec(originClip);
    const rate = Math.max(0.25, Math.min(4.0, originClip.playbackRate || 1));

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - originX) / Math.max(1, pixelsPerSecond);
      const bypassSnap = ev.altKey || ev.shiftKey;

      if (kind === 'move') {
        const nextStart = snapTimelineSec(
          Math.max(0, originClip.startTimeSec + deltaSec),
          project.snapMode,
          project.bpm,
          project.beatsPerBar,
          bypassSnap
        );

        // Compute vertical track lane target
        let nextTrackId = originClip.trackId;
        const scroller = timelineScrollRef.current;
        if (scroller) {
          const rect = scroller.getBoundingClientRect();
          const relY =
            ev.clientY - rect.top + scroller.scrollTop - RULER_HEIGHT_PX;
          const trkIdx = Math.max(
            0,
            Math.min(
              project.tracks.length - 1,
              Math.floor(relY / Math.max(24, laneHeightPx))
            )
          );
          const candidate = project.tracks[trkIdx];
          if (candidate) nextTrackId = candidate.id;
        }

        onUpdateProjectLive((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === originClip.id
              ? {
                  ...c,
                  trackId: nextTrackId,
                  startTimeSec: nextStart,
                  color:
                    nextTrackId !== originClip.trackId
                      ? (prev.tracks.find((t) => t.id === nextTrackId)?.color ??
                        c.color)
                      : c.color,
                }
              : c
          ),
        }));
      } else if (kind === 'trimStart') {
        const rightEdgeSec = originClip.startTimeSec + originClip.durationSec;
        const minTimelineStart = Math.max(
          0,
          originClip.startTimeSec - originClip.trimStartSec / rate
        );
        const maxTimelineStart = rightEdgeSec - 0.05;
        const rawStart = Math.max(
          minTimelineStart,
          Math.min(maxTimelineStart, originClip.startTimeSec + deltaSec)
        );
        const snappedStart = Math.max(
          minTimelineStart,
          Math.min(
            maxTimelineStart,
            snapTimelineSec(
              rawStart,
              project.snapMode,
              project.bpm,
              project.beatsPerBar,
              bypassSnap
            )
          )
        );
        const appliedDeltaTl = snappedStart - originClip.startTimeSec;
        const nextTrimStart = Math.max(
          0,
          Math.min(
            originClip.trimEndSec - 0.04,
            originClip.trimStartSec + appliedDeltaTl * rate
          )
        );
        const nextDuration = Math.max(0.05, rightEdgeSec - snappedStart);

        onUpdateProjectLive((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === originClip.id
              ? {
                  ...c,
                  startTimeSec: Number(snappedStart.toFixed(4)),
                  trimStartSec: Number(nextTrimStart.toFixed(4)),
                  durationSec: Number(nextDuration.toFixed(4)),
                  fadeInSec: Math.min(c.fadeInSec, nextDuration * 0.8),
                }
              : c
          ),
        }));
      } else if (kind === 'trimEnd') {
        const maxUnloopedDur =
          (maxBufferDuration - originClip.trimStartSec) / rate;
        const maxDur = originClip.loopEnabled ? 900 : maxUnloopedDur;
        const rawEnd = originClip.startTimeSec + originClip.durationSec + deltaSec;
        const snappedEnd = snapTimelineSec(
          rawEnd,
          project.snapMode,
          project.bpm,
          project.beatsPerBar,
          bypassSnap
        );
        const nextDur = Math.max(
          0.05,
          Math.min(maxDur, snappedEnd - originClip.startTimeSec)
        );
        const nextTrimEnd = originClip.loopEnabled
          ? originClip.trimEndSec
          : Math.min(
              maxBufferDuration,
              originClip.trimStartSec + nextDur * rate
            );

        onUpdateProjectLive((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === originClip.id
              ? {
                  ...c,
                  durationSec: Number(nextDur.toFixed(4)),
                  trimEndSec: Number(nextTrimEnd.toFixed(4)),
                  fadeOutSec: Math.min(c.fadeOutSec, nextDur * 0.8),
                }
              : c
          ),
        }));
      } else if (kind === 'loopExtend') {
        // GarageBand-style right-edge loop repeat drag!
        const rawEnd = originClip.startTimeSec + originClip.durationSec + deltaSec;
        const snappedEnd = snapTimelineSec(
          rawEnd,
          project.snapMode,
          project.bpm,
          project.beatsPerBar,
          bypassSnap
        );
        const nextDur = Math.max(
          Math.min(0.1, singleCycleSec),
          snappedEnd - originClip.startTimeSec
        );
        const shouldLoop = nextDur > singleCycleSec + 0.015;

        onUpdateProjectLive((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === originClip.id
              ? {
                  ...c,
                  loopEnabled: shouldLoop,
                  durationSec: Number(nextDur.toFixed(4)),
                }
              : c
          ),
        }));
      } else if (kind === 'fadeIn') {
        const nextFadeIn = Math.max(
          0,
          Math.min(
            originClip.durationSec - originClip.fadeOutSec - 0.01,
            originClip.fadeInSec + deltaSec
          )
        );
        onUpdateProjectLive((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === originClip.id
              ? { ...c, fadeInSec: Number(nextFadeIn.toFixed(3)) }
              : c
          ),
        }));
      } else if (kind === 'fadeOut') {
        const nextFadeOut = Math.max(
          0,
          Math.min(
            originClip.durationSec - originClip.fadeInSec - 0.01,
            originClip.fadeOutSec - deltaSec
          )
        );
        onUpdateProjectLive((prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === originClip.id
              ? { ...c, fadeOutSec: Number(nextFadeOut.toFixed(3)) }
              : c
          ),
        }));
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Audacity / Vegas-style Waveform Marquee Range Selection (`toolMode === 'range'`)
  const startRangeSelectionDrag = (
    e: React.PointerEvent<HTMLElement>,
    originTrackIdx: number
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    const originTrack = project.tracks[originTrackIdx];
    if (originTrack) {
      onSelectTrack(originTrack.id);
    }
    onSelectClip(null, false);

    const originClientX = e.clientX;
    const rawOriginSec = clientXToTimelineSec(e.clientX);
    const snappedOriginSec = snapTimelineSec(
      rawOriginSec,
      project.snapMode,
      project.bpm,
      project.beatsPerBar,
      e.altKey || e.shiftKey
    );

    let dragged = false;
    let latestStartSec = snappedOriginSec;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - originClientX) >= 4) {
        dragged = true;
      }
      if (!dragged) return;

      const rawCurSec = clientXToTimelineSec(ev.clientX);
      const bypassSnap = ev.altKey || ev.shiftKey;
      let s0 = snapTimelineSec(
        Math.min(rawOriginSec, rawCurSec),
        project.snapMode,
        project.bpm,
        project.beatsPerBar,
        bypassSnap
      );
      let s1 = snapTimelineSec(
        Math.max(rawOriginSec, rawCurSec),
        project.snapMode,
        project.bpm,
        project.beatsPerBar,
        bypassSnap
      );

      // Smooth sub-beat fallback when highlighting fine waveform phrases
      if (s1 - s0 < 0.015 && Math.abs(rawCurSec - rawOriginSec) >= 0.02) {
        s0 = Number(Math.min(rawOriginSec, rawCurSec).toFixed(4));
        s1 = Number(Math.max(rawOriginSec, rawCurSec).toFixed(4));
      }

      // Compute multi-track vertical span
      let curTrackIdx = originTrackIdx;
      const scroller = timelineScrollRef.current;
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        const relY =
          ev.clientY - rect.top + scroller.scrollTop - RULER_HEIGHT_PX;
        curTrackIdx = Math.max(
          0,
          Math.min(
            project.tracks.length - 1,
            Math.floor(relY / Math.max(24, laneHeightPx))
          )
        );
      }

      const minIdx = Math.min(originTrackIdx, curTrackIdx);
      const maxIdx = Math.max(originTrackIdx, curTrackIdx);
      const trackIds = project.tracks
        .slice(minIdx, maxIdx + 1)
        .map((t) => t.id);

      if (s1 - s0 >= 0.015 && trackIds.length > 0) {
        latestStartSec = s0;
        onChangeRangeSelection({
          trackIds,
          startSec: s0,
          endSec: s1,
        });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!dragged) {
        // Single I-beam click places playhead cursor & clears range (ready for Ctrl+V!)
        onChangeRangeSelection(null);
        onSeek(snappedOriginSec);
      } else {
        onSeek(latestStartSec);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Resize Left or Right Edge of an Existing Range Highlight
  const startRangeEdgeResize = (
    e: React.PointerEvent<HTMLElement>,
    edge: 'start' | 'end'
  ) => {
    if (!rangeSelection) return;
    e.preventDefault();
    e.stopPropagation();
    const initial = { ...rangeSelection };

    const onMove = (ev: PointerEvent) => {
      const raw = clientXToTimelineSec(ev.clientX);
      const snapped = snapTimelineSec(
        raw,
        project.snapMode,
        project.bpm,
        project.beatsPerBar,
        ev.altKey || ev.shiftKey
      );
      if (edge === 'start') {
        const nextStart = Math.min(initial.endSec - 0.02, Math.max(0, snapped));
        onChangeRangeSelection({ ...initial, startSec: nextStart });
      } else {
        const nextEnd = Math.max(initial.startSec + 0.02, snapped);
        onChangeRangeSelection({ ...initial, endSec: nextEnd });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleLaneDrop = (
    e: React.DragEvent<HTMLElement>,
    targetTrackId: string | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTrackId(null);

    const rawSec = clientXToTimelineSec(e.clientX);
    const dropTimeSec = snapTimelineSec(
      rawSec,
      project.snapMode,
      project.bpm,
      project.beatsPerBar,
      e.altKey
    );

    const sampleId = e.dataTransfer.getData(SAMPLE_DRAG_MIME);
    if (sampleId) {
      onDropSampleId(sampleId, targetTrackId, dropTimeSec);
      return;
    }

    const files = Array.from(e.dataTransfer.files).filter((f) =>
      /\.(wav|mp3|ogg|flac|webm|m4a|aac)$/i.test(f.name) ||
      f.type.startsWith('audio/')
    );
    if (files.length > 0) {
      onDropExternalFiles(files, targetTrackId, dropTimeSec);
    }
  };

  const updateTrack = (
    trackId: string,
    updater: (t: ArrangerTrack) => ArrangerTrack,
    commitHistory: boolean = false
  ) => {
    const fn = (prev: ArrangerProject): ArrangerProject => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? updater(t) : t)),
    });
    if (commitHistory) onCommitProjectChange(fn);
    else onUpdateProjectLive(fn);
  };

  const loopLeftPx = project.loopStartSec * pixelsPerSecond;
  const loopWidthPx = Math.max(
    8,
    (project.loopEndSec - project.loopStartSec) * pixelsPerSecond
  );

  return (
    <div className="w-full h-full flex bg-[#0C0E14] overflow-hidden select-none">
      {/* ====================================================================
          LEFT COLUMN: SYNCED STUDIO TRACK HEADERS (212px)
          ==================================================================== */}
      <div className="w-[212px] shrink-0 flex flex-col border-r border-white/10 bg-[#12151E] z-20">
        {/* Top-Left Corner Bar matching Ruler Height (34px) */}
        <div
          style={{ height: `${RULER_HEIGHT_PX}px` }}
          className="shrink-0 border-b border-white/10 px-2 flex items-center justify-between bg-[#10131C] font-studio-mono text-[9.5px]"
        >
          <span className="text-gray-400 font-bold tracking-wider">
            TRACKS ({project.tracks.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const allVisible = project.tracks.every(
                  (t) => t.automationVisible
                );
                onCommitProjectChange((prev) => ({
                  ...prev,
                  tracks: prev.tracks.map((t) => ({
                    ...t,
                    automationVisible: !allVisible,
                  })),
                }));
              }}
              title="Toggle Volume Automation Line on All Tracks"
              className="h-5 px-1.5 rounded bg-white/5 hover:bg-amber-400/20 border border-white/10 text-amber-300 font-bold cursor-pointer"
            >
              📈 ALL
            </button>
            <button
              type="button"
              onClick={onAddTrack}
              title="Add New Audio Track"
              className="h-5 px-2 rounded bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/45 text-purple-200 font-bold cursor-pointer"
            >
              + TRK
            </button>
          </div>
        </div>

        {/* Vertically Synced Track Header Cards */}
        <div
          ref={headersScrollRef}
          className="flex-1 min-h-0 overflow-hidden"
        >
          {project.tracks.map((trk, idx) => {
            const isFocused = trk.id === focusedTrackId;
            return (
              <div
                key={trk.id}
                onClick={() => onSelectTrack(trk.id)}
                style={{
                  height: `${laneHeightPx}px`,
                  borderLeftColor: trk.color,
                }}
                className={`border-b border-white/10 border-l-[3px] px-2 py-1.5 flex flex-col justify-between transition-colors cursor-pointer ${
                  isFocused ? 'bg-[#1A1F2E]' : 'bg-[#12151E] hover:bg-[#161A25]'
                }`}
              >
                {/* Row 1: Track Number, Editable Name, Peak LED & Delete */}
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    <span
                      className="px-1 py-0.2 rounded text-[8.5px] font-studio-mono font-bold text-black shrink-0"
                      style={{ backgroundColor: trk.color }}
                    >
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={trk.name}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateTrack(trk.id, (t) => ({
                          ...t,
                          name: e.target.value,
                        }))
                      }
                      className="w-full min-w-0 bg-transparent font-studio-mono text-[10px] font-bold text-white truncate focus:outline-none focus:bg-black/40 rounded px-0.5"
                    />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      ref={(el) => {
                        if (el) trackLedRefs.current.set(trk.id, el);
                        else trackLedRefs.current.delete(trk.id);
                      }}
                      title="Track Peak Meter"
                      className="w-2 h-2 rounded-full bg-white/15 shrink-0"
                    />
                    {project.tracks.length > 1 && !project.safeLockEnabled && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTrack(trk.id);
                        }}
                        title="Delete Track"
                        className="text-[9px] text-gray-500 hover:text-rose-400 px-0.5 cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {/* Row 2: M / S / AUTO LINE / REC ARM Buttons */}
                <div className="flex items-center gap-1 font-studio-mono text-[8.5px]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrack(trk.id, (t) => ({ ...t, mute: !t.mute }), true);
                    }}
                    title="Mute Track"
                    className={`h-5 px-1.5 rounded font-bold border cursor-pointer ${
                      trk.mute
                        ? 'bg-rose-500 text-black border-rose-300'
                        : 'bg-black/45 text-gray-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrack(trk.id, (t) => ({ ...t, solo: !t.solo }), true);
                    }}
                    title="Solo Track"
                    className={`h-5 px-1.5 rounded font-bold border cursor-pointer ${
                      trk.solo
                        ? 'bg-amber-400 text-black border-amber-200'
                        : 'bg-black/45 text-gray-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrack(
                        trk.id,
                        (t) => ({
                          ...t,
                          automationVisible: !t.automationVisible,
                        }),
                        true
                      );
                    }}
                    title="Show / Hide Volume Automation Line on this Track"
                    className={`h-5 px-1.5 rounded font-bold border cursor-pointer ${
                      trk.automationVisible
                        ? 'bg-yellow-400/90 text-black border-yellow-200'
                        : 'bg-black/45 text-gray-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    📈 LINE
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCommitProjectChange((prev) => ({
                        ...prev,
                        tracks: prev.tracks.map((t) => ({
                          ...t,
                          recordArmed:
                            t.id === trk.id ? !t.recordArmed : false,
                        })),
                      }));
                    }}
                    title="Arm Track for Microphone Recording"
                    className={`h-5 px-1.5 rounded font-bold border cursor-pointer ${
                      trk.recordArmed
                        ? 'bg-rose-600 text-white border-rose-300'
                        : 'bg-black/45 text-gray-400 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    ●
                  </button>
                </div>

                {/* Row 3: Compact Track Fader + BipolarPanSlider */}
                <div
                  className="grid grid-cols-2 gap-1.5 items-center"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1">
                    <span className="font-studio-mono text-[7.5px] text-gray-400">
                      VOL
                    </span>
                    <input
                      type="range"
                      aria-label={`${trk.name} Volume`}
                      min={0}
                      max={1}
                      step={0.01}
                      value={trk.volume}
                      onPointerDown={() => onBeginGesture()}
                      onChange={(e) =>
                        updateTrack(trk.id, (t) => ({
                          ...t,
                          volume: Number(e.target.value),
                        }))
                      }
                      style={{ accentColor: trk.color }}
                      className="w-full h-2.5 cursor-pointer"
                    />
                  </div>
                  <BipolarPanSlider
                    value={trk.pan}
                    accentColor={trk.color}
                    compact
                    showHeader={false}
                    title={`${trk.name} Stereo Pan`}
                    onChange={(nextPan) =>
                      updateTrack(trk.id, (t) => ({ ...t, pan: nextPan }))
                    }
                  />
                </div>
              </div>
            );
          })}

          {/* Add Track / Drop Footer Button */}
          <button
            type="button"
            onClick={onAddTrack}
            className="w-full h-10 border-b border-white/5 px-2 font-studio-mono text-[9.5px] font-bold text-gray-400 hover:text-purple-300 hover:bg-white/5 flex items-center justify-center gap-1 cursor-pointer"
          >
            + ADD AUDIO TRACK
          </button>
        </div>
      </div>

      {/* ====================================================================
          RIGHT VIEWPORT: SCROLLABLE & ZOOMABLE RULER + MULTI-TRACK TIMELINE
          ==================================================================== */}
      <div
        ref={timelineScrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          setScrollLeftPx(el.scrollLeft);
          if (headersScrollRef.current) {
            headersScrollRef.current.scrollTop = el.scrollTop;
          }
        }}
        className="flex-1 min-w-0 h-full overflow-auto relative bg-[#0B0D13]"
      >
        <div
          style={{
            width: `${totalCanvasWidthPx}px`,
            minHeight: '100%',
          }}
          className="relative"
        >
          {/* Sticky Top Time Ruler + Loop Region Bar */}
          <div
            style={{ height: `${RULER_HEIGHT_PX}px` }}
            onPointerDown={handleRulerScrubPointerDown}
            title="Click or drag to scrub Playhead • Drag purple top bar to adjust Loop Region • Ctrl+Scroll to Zoom"
            className="sticky top-0 z-30 w-full border-b border-white/15 cursor-ew-resize overflow-hidden"
          >
            {/* Viewport-pinned Ruler Canvas */}
            <canvas
              ref={rulerCanvasRef}
              className="aa-dark-canvas pointer-events-none absolute top-0"
              style={{
                left: `${scrollLeftPx}px`,
                width: `${viewportWidthPx}px`,
                height: `${RULER_HEIGHT_PX}px`,
              }}
            />

            {/* Draggable Loop Region Bar */}
            <div
              onPointerDown={(e) => handleLoopBarDrag(e, 'body')}
              style={{
                left: `${loopLeftPx}px`,
                width: `${loopWidthPx}px`,
              }}
              title="Loop Region (Drag bar to move • Drag left/right edges to resize)"
              className={`absolute top-0 h-[13px] rounded-xs border flex items-center justify-between cursor-grab active:cursor-grabbing ${
                project.loopEnabled
                  ? 'bg-purple-500/45 border-purple-300'
                  : 'bg-white/10 border-white/25 opacity-60'
              }`}
            >
              <span
                onPointerDown={(e) => handleLoopBarDrag(e, 'start')}
                className="w-2 h-full bg-purple-200/80 cursor-ew-resize shrink-0"
              />
              <span className="font-studio-mono text-[8px] font-bold text-white truncate px-1 pointer-events-none">
                LOOP
              </span>
              <span
                onPointerDown={(e) => handleLoopBarDrag(e, 'end')}
                className="w-2 h-full bg-purple-200/80 cursor-ew-resize shrink-0"
              />
            </div>

            {/* Playhead Cap Triangle on Ruler */}
            <div
              ref={rulerPlayheadRef}
              className="absolute top-3.5 bottom-0 left-0 w-0 pointer-events-none z-40"
            >
              <div className="w-3 h-3 -ml-1.5 bg-amber-400 rotate-45 rounded-[1px] shadow-[0_0_8px_#FBBF24]" />
            </div>
          </div>

          {/* Background Viewport-Pinned Grid Canvas */}
          <canvas
            ref={gridCanvasRef}
            className="aa-dark-canvas pointer-events-none absolute"
            style={{
              top: `${RULER_HEIGHT_PX}px`,
              left: `${scrollLeftPx}px`,
              width: `${viewportWidthPx}px`,
            }}
          />

          {/* Loop Region Shaded Column Overlay */}
          {project.loopEnabled && (
            <div
              style={{
                top: `${RULER_HEIGHT_PX}px`,
                left: `${loopLeftPx}px`,
                width: `${loopWidthPx}px`,
                bottom: 0,
              }}
              className="absolute bg-purple-500/[0.04] border-x border-purple-400/25 pointer-events-none z-0"
            />
          )}

          {/* Track Lanes */}
          <div className="relative z-10">
            {project.tracks.map((trk, trkIdx) => {
              const trackClips = project.clips.filter(
                (c) => c.trackId === trk.id
              );
              const isDropTarget = dragOverTrackId === trk.id;
              const showAuto =
                trk.automationVisible || toolMode === 'automation';
              const isTrackInRange = Boolean(
                rangeSelection && rangeSelection.trackIds.includes(trk.id)
              );
              const isTopRangeTrack =
                isTrackInRange &&
                project.tracks.findIndex((t) =>
                  rangeSelection?.trackIds.includes(t.id)
                ) === trkIdx;

              return (
                <div
                  key={trk.id}
                  style={{ height: `${laneHeightPx}px` }}
                  onPointerDown={
                    toolMode === 'range'
                      ? (e) => startRangeSelectionDrag(e, trkIdx)
                      : undefined
                  }
                  onClick={(e) => {
                    if (toolMode === 'range') return;
                    if (e.target === e.currentTarget) {
                      onSelectTrack(trk.id);
                      onSelectClip(null, false);
                      onChangeRangeSelection(null);
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverTrackId !== trk.id) setDragOverTrackId(trk.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverTrackId === trk.id) setDragOverTrackId(null);
                  }}
                  onDrop={(e) => handleLaneDrop(e, trk.id)}
                  className={`relative border-b border-white/[0.08] transition-colors ${
                    toolMode === 'range' ? 'cursor-text' : ''
                  } ${
                    isDropTarget
                      ? 'bg-purple-500/15 ring-1 ring-inset ring-purple-400'
                      : focusedTrackId === trk.id
                        ? 'bg-white/[0.018]'
                        : ''
                  }`}
                >
                  {/* Empty Single-Clip Hint Banner when project has 0 clips */}
                  {project.clips.length === 0 &&
                    trk.id === project.tracks[0]?.id && (
                      <div
                        style={{ left: `${scrollLeftPx + 24}px` }}
                        className="absolute top-1/2 -translate-y-1/2 pointer-events-none px-3 py-1.5 rounded-lg border border-dashed border-purple-400/40 bg-black/50 font-studio-mono text-[10px] text-purple-200"
                      >
                        Drop WAV / MP3 / OGG audio file here, record ● REC MIC, or insert a loop from 🎵 MEDIA & SAMPLE BANK
                      </div>
                    )}

                  {/* Clip Regions on this Track */}
                  {trackClips.map((clip) => {
                    const clipLeftPx = clip.startTimeSec * pixelsPerSecond;
                    const clipWidthPx = Math.max(
                      6,
                      clip.durationSec * pixelsPerSecond
                    );
                    const clipRightPx = clipLeftPx + clipWidthPx;

                    // Cull completely off-screen clips
                    if (
                      clipRightPx < scrollLeftPx - 120 ||
                      clipLeftPx > scrollLeftPx + viewportWidthPx + 120
                    ) {
                      return null;
                    }

                    const visibleStartPx = Math.max(clipLeftPx, scrollLeftPx);
                    const visibleEndPx = Math.min(
                      clipRightPx,
                      scrollLeftPx + viewportWidthPx
                    );
                    const visibleOffsetLeftPx = Math.max(
                      0,
                      visibleStartPx - clipLeftPx
                    );
                    const visibleWidthPx = Math.max(
                      1,
                      visibleEndPx - visibleStartPx
                    );

                    const isSelected = clip.id === selectedClipId;
                    const fadeInHandleLeft = Math.min(
                      clipWidthPx - 8,
                      Math.max(2, clip.fadeInSec * pixelsPerSecond)
                    );
                    const fadeOutHandleRight = Math.min(
                      clipWidthPx - 8,
                      Math.max(2, clip.fadeOutSec * pixelsPerSecond)
                    );

                    return (
                      <div
                        key={clip.id}
                        style={{
                          left: `${clipLeftPx}px`,
                          width: `${clipWidthPx}px`,
                          top: '3px',
                          height: `${laneHeightPx - 6}px`,
                          borderColor: isSelected
                            ? '#FFFFFF'
                            : `${clip.color}AA`,
                          backgroundColor: '#131722',
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id, true);
                        }}
                        onPointerMove={
                          toolMode === 'split'
                            ? (e) => {
                                const raw = clientXToTimelineSec(e.clientX);
                                const snapped = snapTimelineSec(
                                  raw,
                                  project.snapMode,
                                  project.bpm,
                                  project.beatsPerBar,
                                  e.altKey
                                );
                                setRazorHover({
                                  clipId: clip.id,
                                  timeSec: snapped,
                                });
                              }
                            : undefined
                        }
                        onPointerLeave={
                          toolMode === 'split'
                            ? () => setRazorHover(null)
                            : undefined
                        }
                        onPointerDown={(e) => {
                          if (toolMode === 'range') {
                            startRangeSelectionDrag(e, trkIdx);
                            return;
                          }
                          if (toolMode === 'split') {
                            e.preventDefault();
                            e.stopPropagation();
                            const raw = clientXToTimelineSec(e.clientX);
                            const splitSec = snapTimelineSec(
                              raw,
                              project.snapMode,
                              project.bpm,
                              project.beatsPerBar,
                              e.altKey
                            );
                            onSplitClipAtTime(clip.id, splitSec);
                            return;
                          }
                          onChangeRangeSelection(null);
                          startClipGesture(e, clip, 'move');
                        }}
                        className={`group absolute rounded-md border overflow-hidden shadow-md ${
                          toolMode === 'range'
                            ? 'cursor-text'
                            : toolMode === 'split'
                              ? 'cursor-col-resize'
                              : 'cursor-grab active:cursor-grabbing'
                        } ${
                          isSelected
                            ? 'ring-1 ring-white shadow-[0_0_12px_rgba(168,85,247,0.45)] z-10'
                            : ''
                        } ${clip.muted ? 'opacity-50' : ''}`}
                      >
                        {/* Top Clip Label Strip */}
                        <div
                          style={{ backgroundColor: `${clip.color}38` }}
                          className="h-4 px-1.5 flex items-center justify-between font-studio-mono text-[8.5px] border-b border-white/10 pointer-events-none relative z-10"
                        >
                          <span className="font-bold text-white truncate">
                            {clip.reversed ? '⇄ ' : ''}
                            {clip.loopEnabled ? '🔁 ' : ''}
                            {clip.name}
                          </span>
                          {clipWidthPx >= 88 && (
                            <span className="text-[7.5px] text-gray-200 shrink-0 ml-1">
                              {clip.playbackRate !== 1
                                ? `${clip.playbackRate.toFixed(2)}× `
                                : ''}
                              {clip.gain !== 1
                                ? `${Math.round(clip.gain * 100)}%`
                                : ''}
                            </span>
                          )}
                        </div>

                        {/* HiDPI Peak Mipmap Waveform Canvas */}
                        <div
                          style={{ height: `${laneHeightPx - 22}px` }}
                          className="relative w-full"
                        >
                          <ClipWaveformCanvas
                            clip={clip}
                            audioBuffer={bufferMap.get(clip.sampleId)}
                            pixelsPerSecond={pixelsPerSecond}
                            visibleOffsetLeftPx={visibleOffsetLeftPx}
                            visibleWidthPx={visibleWidthPx}
                            heightPx={laneHeightPx - 22}
                          />
                        </div>

                        {/* Non-Destructive Edge & Fade Handles (in Move/Select tool) */}
                        {toolMode === 'select' && (
                          <>
                            {/* Left Edge `[` Start Trim Handle */}
                            <div
                              onPointerDown={(e) =>
                                startClipGesture(e, clip, 'trimStart')
                              }
                              title="Drag to Trim Clip Start"
                              className="absolute left-0 top-4 bottom-0 w-2 hover:bg-white/30 cursor-ew-resize z-20 flex items-center justify-center"
                            >
                              <span className="w-0.5 h-4 bg-white/50 rounded opacity-0 group-hover:opacity-100" />
                            </div>

                            {/* Upper-Right `🔁` GarageBand Loop/Repeat Handle */}
                            <div
                              onPointerDown={(e) =>
                                startClipGesture(e, clip, 'loopExtend')
                              }
                              title="Drag Right Edge (Top Half) to Loop / Repeat Clip Instances"
                              className="absolute right-0 top-4 h-1/2 w-3 hover:bg-purple-400/50 cursor-e-resize z-20 flex items-center justify-center rounded-bl"
                            >
                              <span className="text-[8px] leading-none opacity-65 group-hover:opacity-100">
                                🔁
                              </span>
                            </div>

                            {/* Lower-Right `]` End Trim Handle */}
                            <div
                              onPointerDown={(e) =>
                                startClipGesture(e, clip, 'trimEnd')
                              }
                              title="Drag Right Edge (Bottom Half) to Trim Clip End"
                              className="absolute right-0 bottom-0 h-[calc(50%-8px)] w-2.5 hover:bg-white/30 cursor-ew-resize z-20 flex items-center justify-center"
                            >
                              <span className="w-0.5 h-3.5 bg-white/50 rounded opacity-0 group-hover:opacity-100" />
                            </div>

                            {/* Top-Left Fade-In Diamond `◆` */}
                            <div
                              onPointerDown={(e) =>
                                startClipGesture(e, clip, 'fadeIn')
                              }
                              style={{ left: `${fadeInHandleLeft}px` }}
                              title={`Drag to Adjust Fade-In (${clip.fadeInSec.toFixed(2)}s)`}
                              className="absolute top-0.5 w-3 h-3 -ml-1.5 flex items-center justify-center cursor-ew-resize z-30 opacity-80 hover:opacity-100"
                            >
                              <span className="w-2 h-2 rotate-45 bg-white border border-black shadow" />
                            </div>

                            {/* Top-Right Fade-Out Diamond `◆` */}
                            <div
                              onPointerDown={(e) =>
                                startClipGesture(e, clip, 'fadeOut')
                              }
                              style={{ right: `${fadeOutHandleRight}px` }}
                              title={`Drag to Adjust Fade-Out (${clip.fadeOutSec.toFixed(2)}s)`}
                              className="absolute top-0.5 w-3 h-3 -mr-1.5 flex items-center justify-center cursor-ew-resize z-30 opacity-80 hover:opacity-100"
                            >
                              <span className="w-2 h-2 rotate-45 bg-white border border-black shadow" />
                            </div>
                          </>
                        )}

                        {/* Quick Action Pills on Selected Clip */}
                        {isSelected && clipWidthPx >= 96 && toolMode === 'select' && (
                          <div
                            onPointerDown={(e) => e.stopPropagation()}
                            className="absolute bottom-1 right-3 z-20 flex items-center gap-0.5 bg-black/75 border border-white/15 rounded px-1 py-0.5 font-studio-mono text-[8px]"
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDuplicateClip(clip.id);
                              }}
                              title="Duplicate Clip (Ctrl+D)"
                              className="px-1 text-sky-300 hover:bg-white/15 rounded cursor-pointer font-bold"
                            >
                              ⧉ DUP
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteClip(clip.id);
                              }}
                              title="Delete Clip (Del)"
                              className="px-1 text-rose-300 hover:bg-white/15 rounded cursor-pointer font-bold"
                            >
                              ✕
                            </button>
                          </div>
                        )}

                        {/* Live Razor Split Guide Line */}
                        {toolMode === 'split' &&
                          razorHover &&
                          razorHover.clipId === clip.id &&
                          razorHover.timeSec > clip.startTimeSec + 0.02 &&
                          razorHover.timeSec <
                            clip.startTimeSec + clip.durationSec - 0.02 && (
                            <div
                              style={{
                                left: `${(razorHover.timeSec - clip.startTimeSec) * pixelsPerSecond}px`,
                              }}
                              className="absolute top-0 bottom-0 w-0.5 bg-amber-300 shadow-[0_0_6px_#FCD34D] pointer-events-none z-30"
                            />
                          )}
                      </div>
                    );
                  })}

                  {/* Highlighted Waveform Range Selection Overlay (`⌶ SELECT`) */}
                  {isTrackInRange && rangeSelection && (
                    <div
                      style={{
                        left: `${rangeSelection.startSec * pixelsPerSecond}px`,
                        width: `${Math.max(3, (rangeSelection.endSec - rangeSelection.startSec) * pixelsPerSecond)}px`,
                      }}
                      className="absolute top-0 bottom-0 z-25 bg-cyan-400/22 border-x-2 border-cyan-300 shadow-[inset_0_0_16px_rgba(34,211,238,0.28)] pointer-events-none"
                    >
                      {/* Draggable Left Range Boundary */}
                      <div
                        onPointerDown={(e) => startRangeEdgeResize(e, 'start')}
                        title="Drag to adjust selection start"
                        className="absolute -left-1.5 top-0 bottom-0 w-3 cursor-ew-resize pointer-events-auto"
                      />
                      {/* Draggable Right Range Boundary */}
                      <div
                        onPointerDown={(e) => startRangeEdgeResize(e, 'end')}
                        title="Drag to adjust selection end"
                        className="absolute -right-1.5 top-0 bottom-0 w-3 cursor-ew-resize pointer-events-auto"
                      />

                      {/* Floating Quick Cut / Copy / Del Action Pill on Top Selected Track */}
                      {isTopRangeTrack && (
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          className="absolute top-1 left-1.5 z-30 flex items-center gap-1 bg-[#0B0E15]/95 border border-cyan-300/60 rounded px-1.5 py-0.5 font-studio-mono text-[8px] shadow-lg pointer-events-auto whitespace-nowrap"
                        >
                          <span className="text-cyan-200 font-bold">
                            {(
                              rangeSelection.endSec - rangeSelection.startSec
                            ).toFixed(2)}
                            s
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCutRange();
                            }}
                            title="Cut Selection (Ctrl+X)"
                            className="px-1 py-0.2 rounded bg-cyan-500/25 hover:bg-cyan-400 hover:text-black text-cyan-200 font-bold cursor-pointer"
                          >
                            CUT
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCopyRange();
                            }}
                            title="Copy Selection (Ctrl+C)"
                            className="px-1 py-0.2 rounded bg-sky-500/25 hover:bg-sky-400 hover:text-black text-sky-200 font-bold cursor-pointer"
                          >
                            COPY
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteRange();
                            }}
                            title="Delete Highlighted Section (Del)"
                            className="px-1 py-0.2 rounded bg-rose-500/25 hover:bg-rose-500 hover:text-black text-rose-200 font-bold cursor-pointer"
                          >
                            DEL
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChangeRangeSelection(null);
                            }}
                            title="Clear Selection (Esc)"
                            className="px-1 text-gray-400 hover:text-white cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Breakpoint Volume Automation "Line" Overlay */}
                  {showAuto && (
                    <TrackAutomationOverlay
                      track={trk}
                      fullLaneCapture={toolMode === 'automation'}
                      pixelsPerSecond={pixelsPerSecond}
                      scrollLeftPx={scrollLeftPx}
                      viewportWidthPx={viewportWidthPx}
                      laneHeightPx={laneHeightPx}
                      snapMode={project.snapMode}
                      bpm={project.bpm}
                      beatsPerBar={project.beatsPerBar}
                      onBeginGesture={onBeginGesture}
                      onUpdatePointsLive={(nextPoints: VolumeAutomationPoint[]) =>
                        updateTrack(trk.id, (t) => ({
                          ...t,
                          automationPoints: nextPoints,
                        }))
                      }
                    />
                  )}
                </div>
              );
            })}

            {/* Bottom Dropzone to Auto-Create Track on Drop */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverTrackId !== '__new__') setDragOverTrackId('__new__');
              }}
              onDragLeave={() => {
                if (dragOverTrackId === '__new__') setDragOverTrackId(null);
              }}
              onDrop={(e) => handleLaneDrop(e, null)}
              className={`h-10 border-b border-dashed border-white/10 flex items-center px-4 font-studio-mono text-[9.5px] text-gray-500 transition-colors ${
                dragOverTrackId === '__new__'
                  ? 'bg-purple-500/20 text-purple-200 border-purple-400'
                  : ''
              }`}
            >
              <span
                style={{ transform: `translateX(${scrollLeftPx}px)` }}
                className="pointer-events-none"
              >
                + Drop audio file or loop here to create a new track automatically
              </span>
            </div>
          </div>

          {/* Full-Height 60fps Playhead Line */}
          <div
            ref={playheadRef}
            style={{ top: `${RULER_HEIGHT_PX}px`, bottom: 0 }}
            className="absolute left-0 w-[1.5px] bg-amber-400 shadow-[0_0_8px_#FBBF24] pointer-events-none z-30"
          />
        </div>
      </div>
    </div>
  );
};
