/**
 * src/instruments/sample-groovebox/components/WaveformSlicerCanvas.tsx
 *
 * Prop-driven, 60fps touch-ready HTML `<canvas>` Waveform & Non-Destructive Slicer.
 * - Pre-computes peak data once per `AudioBuffer` change.
 * - Animates playhead, trim Start/End flags, Loop flags, and draggable Slice markers.
 * - Tap inside a slice (or waveform) to audition that slice/region immediately.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeWaveformPeaks,
  snapTimeToZeroCrossing,
} from '../audio/transientSlicer';
import type { SampleEngineConfig, SampleSlice } from '../types';

export interface WaveformSlicerCanvasProps {
  audioBuffer: AudioBuffer | null;
  config: SampleEngineConfig;
  accentColor: string;
  compact?: boolean;
  selectedSliceIndex: number | null;
  onSelectSlice?: (sliceIndex: number | null) => void;
  getPlayheadNormalized?: () => number | null;
  onUpdateTrim: (trimStartSec: number, trimEndSec: number) => void;
  onUpdateLoop?: (loopStartSec: number, loopEndSec: number) => void;
  onUpdateSlices?: (slices: SampleSlice[]) => void;
  onAuditionRegion?: (startSec: number, endSec: number) => void;
}

type DragTarget =
  | { kind: 'trimStart' }
  | { kind: 'trimEnd' }
  | { kind: 'loopStart' }
  | { kind: 'loopEnd' }
  | { kind: 'sliceBoundary'; boundarySliceIdx: number };

export const WaveformSlicerCanvas: React.FC<WaveformSlicerCanvasProps> = ({
  audioBuffer,
  config,
  accentColor,
  compact = false,
  selectedSliceIndex,
  onSelectSlice,
  getPlayheadNormalized,
  onUpdateTrim,
  onUpdateLoop,
  onUpdateSlices,
  onAuditionRegion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ target: DragTarget; moved: boolean } | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [scrollNorm, setScrollNorm] = useState<number>(0); // 0 .. (1 - 1/zoom)

  const peaks = useMemo(
    () => (audioBuffer ? computeWaveformPeaks(audioBuffer, 1200) : null),
    [audioBuffer]
  );

  const duration = audioBuffer?.duration ?? Math.max(0.25, config.trimEndSec || 1);
  const viewSpanNorm = 1 / Math.max(1, zoom);
  const clampedScroll = Math.max(0, Math.min(1 - viewSpanNorm, scrollNorm));
  const viewStartSec = clampedScroll * duration;
  const viewEndSec = (clampedScroll + viewSpanNorm) * duration;

  const latestDrawState = useRef({
    peaks,
    duration,
    config,
    accentColor,
    selectedSliceIndex,
    viewStartSec,
    viewEndSec,
    getPlayheadNormalized,
  });

  useEffect(() => {
    latestDrawState.current = {
      peaks,
      duration,
      config,
      accentColor,
      selectedSliceIndex,
      viewStartSec,
      viewEndSec,
      getPlayheadNormalized,
    };
  }, [
    peaks,
    duration,
    config,
    accentColor,
    selectedSliceIndex,
    viewStartSec,
    viewEndSec,
    getPlayheadNormalized,
  ]);

  // ResizeObserver keeps canvas backing resolution crisp on Retina/HiDPI & split-deck resizes
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(160, Math.floor(rect.width * dpr));
      const targetH = Math.max(64, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // 60fps Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const render = () => {
      rafId = requestAnimationFrame(render);
      const st = latestDrawState.current;
      const w = canvas.width;
      const h = canvas.height;
      const midY = h * 0.5;

      ctx.fillStyle = '#0A0C12';
      ctx.fillRect(0, 0, w, h);

      // Subtle beat/time grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      for (let g = 1; g < 8; g++) {
        const gx = (g / 8) * w;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      const vSpan = Math.max(0.001, st.viewEndSec - st.viewStartSec);
      const secToX = (sec: number) => ((sec - st.viewStartSec) / vSpan) * w;

      const trimStart = Math.max(0, st.config.trimStartSec);
      const trimEnd =
        st.config.trimEndSec > trimStart + 0.004
          ? Math.min(st.duration, st.config.trimEndSec)
          : st.duration;

      // Highlight selected slice background
      if (
        st.selectedSliceIndex !== null &&
        st.config.slices[st.selectedSliceIndex]
      ) {
        const sel = st.config.slices[st.selectedSliceIndex];
        const sx = Math.max(0, secToX(sel.startSec));
        const ex = Math.min(w, secToX(sel.endSec));
        if (ex > sx) {
          ctx.fillStyle = `${st.accentColor}26`;
          ctx.fillRect(sx, 0, ex - sx, h);
        }
      }

      // Draw Peak Waveform
      if (st.peaks && st.peaks.mins.length > 0) {
        const numB = st.peaks.mins.length;
        const rev = st.config.reverse;
        ctx.strokeStyle = st.accentColor;
        ctx.lineWidth = Math.max(1.2, w / 650);
        ctx.beginPath();

        for (let px = 0; px < w; px++) {
          const tSec = st.viewStartSec + (px / w) * vSpan;
          const norm = Math.max(0, Math.min(0.9999, tSec / st.duration));
          const bIdx = Math.floor((rev ? 1 - norm : norm) * numB);
          const minV = st.peaks.mins[bIdx] ?? 0;
          const maxV = st.peaks.maxs[bIdx] ?? 0;

          const yTop = midY - maxV * (h * 0.43);
          const yBot = midY - minV * (h * 0.43);
          ctx.moveTo(px + 0.5, yTop);
          ctx.lineTo(px + 0.5, Math.max(yTop + 1, yBot));
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('LOADING SAMPLE BUFFER…', w / 2, midY + 4);
      }

      // Dim trimmed-out regions
      const trimStartX = secToX(trimStart);
      const trimEndX = secToX(trimEnd);
      ctx.fillStyle = 'rgba(5, 7, 11, 0.72)';
      if (trimStartX > 0) {
        ctx.fillRect(0, 0, Math.min(w, trimStartX), h);
      }
      if (trimEndX < w) {
        const rx = Math.max(0, trimEndX);
        ctx.fillRect(rx, 0, w - rx, h);
      }

      // Loop Region Overlay (when playbackMode === 'loop')
      if (st.config.playbackMode === 'loop') {
        const lStart = Math.max(trimStart, st.config.loopStartSec);
        const lEnd =
          st.config.loopEndSec > lStart + 0.005
            ? Math.min(trimEnd, st.config.loopEndSec)
            : trimEnd;
        const lx1 = secToX(lStart);
        const lx2 = secToX(lEnd);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
        ctx.fillRect(lx1, 0, Math.max(2, lx2 - lx1), h);
        ctx.strokeStyle = '#38BDF8';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(lx1, 0);
        ctx.lineTo(lx1, h);
        ctx.moveTo(lx2, 0);
        ctx.lineTo(lx2, h);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Slice Markers & Number Badges
      if (st.config.slices.length > 0) {
        ctx.font = `bold ${Math.max(10, Math.round(h * 0.095))}px monospace`;
        ctx.textAlign = 'left';

        st.config.slices.forEach((sl, idx) => {
          const sx = secToX(sl.startSec);
          if (sx < -20 || sx > w + 20) return;

          const isSelected = st.selectedSliceIndex === idx;
          ctx.strokeStyle = isSelected ? '#FFFFFF' : '#FACC15';
          ctx.lineWidth = isSelected ? 2 : 1.25;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, h);
          ctx.stroke();

          // Top slice flag pill
          const label = `${idx + 1}`;
          const pillW = label.length * 8 + 8;
          ctx.fillStyle = isSelected ? '#FFFFFF' : '#FACC15';
          ctx.fillRect(sx, 0, pillW, 15);
          ctx.fillStyle = '#000000';
          ctx.fillText(label, sx + 4, 11.5);

          // Selected Slice A/D/G Envelope Curve Overlay
          if (isSelected) {
            const sx2 = secToX(sl.endSec);
            const sliceW = Math.max(4, sx2 - sx);
            const sliceDurMs = Math.max(10, (sl.endSec - sl.startSec) * 1000);
            const atkRatio = Math.min(0.45, Math.max(0, (sl.attackMs ?? 0) / sliceDurMs));
            const decRatio =
              sl.decayMs && sl.decayMs > 0
                ? Math.min(1 - atkRatio, Math.max(0.05, sl.decayMs / sliceDurMs))
                : 1 - atkRatio;
            const gainNorm = Math.max(0.05, Math.min(1.5, sl.gain ?? 1));
            const topY = Math.max(16, h - h * 0.72 * Math.min(1, gainNorm));
            const atkX = sx + sliceW * atkRatio;
            const decEndX = sx + sliceW * Math.min(1, atkRatio + decRatio);

            ctx.save();
            ctx.beginPath();
            ctx.moveTo(sx, h);
            ctx.lineTo(atkX, topY);
            if (decEndX > atkX) {
              ctx.lineTo(decEndX, h);
            }
            ctx.lineTo(sx2, h);
            ctx.closePath();
            ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(sx, h);
            ctx.lineTo(atkX, topY);
            ctx.lineTo(decEndX, h);
            ctx.strokeStyle = '#34D399';
            ctx.lineWidth = 1.75;
            ctx.stroke();
            ctx.restore();
          }
        });
      }

      // Start & End Trim Handles (High-Contrast Emerald / Rose Flags)
      const drawTrimFlag = (x: number, color: string, label: string, alignLeft: boolean) => {
        if (x < -15 || x > w + 15) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();

        ctx.fillStyle = color;
        const bw = 24;
        const bx = alignLeft ? x : x - bw;
        ctx.fillRect(bx, h - 18, bw, 18);
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, bx + bw / 2, h - 5.5);
      };

      drawTrimFlag(trimStartX, '#10B981', 'IN', true);
      drawTrimFlag(trimEndX, '#F43F5E', 'OUT', false);

      // Live Moving Voice Playhead
      const playNorm = st.getPlayheadNormalized ? st.getPlayheadNormalized() : null;
      if (playNorm !== null) {
        const playSec = playNorm * st.duration;
        const px = secToX(playSec);
        if (px >= 0 && px <= w) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(px, 0);
          ctx.lineTo(px, h);
          ctx.stroke();
        }
      }
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const clientXToSeconds = (clientX: number): number => {
    const el = canvasRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const norm = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const rawSec = viewStartSec + norm * (viewEndSec - viewStartSec);
    if (audioBuffer && config.zeroCrossSnap) {
      return snapTimeToZeroCrossing(audioBuffer, rawSec, 4);
    }
    return rawSec;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const vSpan = Math.max(0.001, viewEndSec - viewStartSec);
    const secToCssX = (sec: number) => ((sec - viewStartSec) / vSpan) * rect.width;

    const trimStart = Math.max(0, config.trimStartSec);
    const trimEnd =
      config.trimEndSec > trimStart + 0.004
        ? Math.min(duration, config.trimEndSec)
        : duration;

    const hitRadiusPx = 16; // Generous 32px touch grab zone around flags

    // 1. Check Trim Start / Trim End handles first (especially near bottom or close to line)
    if (Math.abs(clickX - secToCssX(trimStart)) <= hitRadiusPx) {
      el.setPointerCapture(e.pointerId);
      dragRef.current = { target: { kind: 'trimStart' }, moved: false };
      return;
    }
    if (Math.abs(clickX - secToCssX(trimEnd)) <= hitRadiusPx) {
      el.setPointerCapture(e.pointerId);
      dragRef.current = { target: { kind: 'trimEnd' }, moved: false };
      return;
    }

    // 2. Check Loop handles if in loop mode
    if (config.playbackMode === 'loop' && onUpdateLoop) {
      const lStart = Math.max(trimStart, config.loopStartSec);
      const lEnd =
        config.loopEndSec > lStart + 0.005
          ? Math.min(trimEnd, config.loopEndSec)
          : trimEnd;
      if (Math.abs(clickX - secToCssX(lStart)) <= 12) {
        el.setPointerCapture(e.pointerId);
        dragRef.current = { target: { kind: 'loopStart' }, moved: false };
        return;
      }
      if (Math.abs(clickX - secToCssX(lEnd)) <= 12) {
        el.setPointerCapture(e.pointerId);
        dragRef.current = { target: { kind: 'loopEnd' }, moved: false };
        return;
      }
    }

    // 3. Check Slice Boundary markers (slices 1..N-1)
    if (config.slices.length > 1 && onUpdateSlices) {
      for (let i = 1; i < config.slices.length; i++) {
        const sx = secToCssX(config.slices[i].startSec);
        if (Math.abs(clickX - sx) <= 13) {
          el.setPointerCapture(e.pointerId);
          onSelectSlice?.(i);
          dragRef.current = {
            target: { kind: 'sliceBoundary', boundarySliceIdx: i },
            moved: false,
          };
          return;
        }
      }
    }

    // 4. Tap-to-Select & Audition Slice (or Trimmed Region)
    const clickedSec = clientXToSeconds(e.clientX);
    if (config.slices.length > 0) {
      const hitIdx = config.slices.findIndex(
        (s) => clickedSec >= s.startSec && clickedSec <= s.endSec
      );
      if (hitIdx >= 0) {
        onSelectSlice?.(hitIdx);
        onAuditionRegion?.(
          config.slices[hitIdx].startSec,
          config.slices[hitIdx].endSec
        );
        return;
      }
    }
    onAuditionRegion?.(trimStart, trimEnd);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    drag.moved = true;
    const sec = clientXToSeconds(e.clientX);

    const curEnd =
      config.trimEndSec > config.trimStartSec + 0.005
        ? Math.min(duration, config.trimEndSec)
        : duration;

    if (drag.target.kind === 'trimStart') {
      const nextStart = Math.max(0, Math.min(curEnd - 0.01, sec));
      onUpdateTrim(Number(nextStart.toFixed(4)), Number(curEnd.toFixed(4)));
    } else if (drag.target.kind === 'trimEnd') {
      const nextEnd = Math.max(config.trimStartSec + 0.01, Math.min(duration, sec));
      onUpdateTrim(Number(config.trimStartSec.toFixed(4)), Number(nextEnd.toFixed(4)));
    } else if (drag.target.kind === 'loopStart' && onUpdateLoop) {
      const curLEnd =
        config.loopEndSec > config.loopStartSec + 0.01 ? config.loopEndSec : curEnd;
      const nextLStart = Math.max(config.trimStartSec, Math.min(curLEnd - 0.01, sec));
      onUpdateLoop(Number(nextLStart.toFixed(4)), Number(curLEnd.toFixed(4)));
    } else if (drag.target.kind === 'loopEnd' && onUpdateLoop) {
      const nextLEnd = Math.max(config.loopStartSec + 0.01, Math.min(curEnd, sec));
      onUpdateLoop(Number(config.loopStartSec.toFixed(4)), Number(nextLEnd.toFixed(4)));
    } else if (drag.target.kind === 'sliceBoundary' && onUpdateSlices) {
      const idx = drag.target.boundarySliceIdx;
      const prevSlice = config.slices[idx - 1];
      const curSlice = config.slices[idx];
      if (!prevSlice || !curSlice) return;
      const clamped = Math.max(
        prevSlice.startSec + 0.008,
        Math.min(curSlice.endSec - 0.008, sec)
      );
      const nextSlices = config.slices.map((s, sIdx) => {
        if (sIdx === idx - 1) return { ...s, endSec: Number(clamped.toFixed(5)) };
        if (sIdx === idx) return { ...s, startSec: Number(clamped.toFixed(5)) };
        return s;
      });
      onUpdateSlices(nextSlices);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      dragRef.current = null;
    }
  };

  return (
    <div className="flex flex-col gap-1 min-h-0 flex-1">
      <div
        ref={containerRef}
        className="relative flex-1 min-h-[76px] w-full rounded-lg border border-white/10 bg-[#0A0C12] overflow-hidden touch-none"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block cursor-crosshair"
        />

        {/* Top-Right Time & Reverse HUD Overlay */}
        <div className="pointer-events-none absolute top-1 right-1.5 flex items-center gap-1.5 font-studio-mono text-[9px] text-gray-300 bg-black/65 px-1.5 py-0.5 rounded border border-white/10">
          <span>
            {(config.trimStartSec || 0).toFixed(2)}s →{' '}
            {(config.trimEndSec > 0 ? config.trimEndSec : duration).toFixed(2)}s
          </span>
          <span className="text-gray-500">|</span>
          <span>{duration.toFixed(2)}s</span>
          {config.reverse && (
            <span className="text-amber-400 font-bold">◀ REV</span>
          )}
          {config.slices.length > 0 && (
            <span className="text-yellow-300 font-bold">
              {config.slices.length} SLICES
            </span>
          )}
        </div>
      </div>

      {/* Zoom & Horizontal Scroll Strip (shown in Pro / non-compact view) */}
      {!compact && (
        <div className="flex items-center justify-between gap-2 font-studio-mono text-[9.5px] text-gray-400 shrink-0">
          <div className="flex items-center gap-1">
            <span className="text-gray-500">ZOOM:</span>
            {[1, 2, 4, 8, 16].map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => {
                  setZoom(z);
                  if (z === 1) setScrollNorm(0);
                }}
                className={`px-1.5 py-0.5 rounded cursor-pointer border transition-all ${
                  zoom === z
                    ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/50 font-bold'
                    : 'bg-white/5 text-gray-400 border-white/10 hover:text-white'
                }`}
              >
                {z}×
              </button>
            ))}
          </div>

          {zoom > 1 && (
            <div className="flex items-center gap-1.5 flex-1 max-w-[220px]">
              <span className="text-gray-500">VIEW:</span>
              <input
                type="range"
                min={0}
                max={Math.max(0.01, 1 - 1 / zoom)}
                step={0.005}
                value={clampedScroll}
                onChange={(e) => setScrollNorm(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer h-1.5"
              />
            </div>
          )}

          <span className="text-[9px] text-gray-500 hidden sm:inline">
            Drag IN/OUT or slice flags • Tap slice to audition
          </span>
        </div>
      )}
    </div>
  );
};
