import React, { useEffect, useRef } from 'react';
import {
  DECK_ACCENT,
  HOT_CUE_COLORS,
  type DeckId,
  type DeckState,
  type DjTrackRecord,
  type MixerTelemetry,
  clamp,
} from '../types';

export interface WaveformProps {
  deckA: DeckState;
  deckB: DeckState;
  trackA: DjTrackRecord | null;
  trackB: DjTrackRecord | null;
  getTelemetry: () => MixerTelemetry;
  onSeek: (deckId: DeckId, timeSec: number) => void;
  compact?: boolean;
}

const SCROLL_WINDOW_SEC = 8; // 4s behind, 4s ahead

function drawBeatgridAndPeaks(
  ctx: CanvasRenderingContext2D,
  w: number,
  yTop: number,
  bandH: number,
  track: DjTrackRecord | null,
  deck: DeckState,
  currentTime: number,
  duration: number,
  accent: string
): void {
  const midY = yTop + bandH / 2;

  ctx.fillStyle = '#090C12';
  ctx.fillRect(0, yTop, w, bandH);

  // Subtle centerline
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(w, midY);
  ctx.stroke();

  if (!track || duration <= 0) {
    ctx.fillStyle = 'rgba(148,163,184,0.45)';
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.fillText('NO TRACK LOADED', 10, midY + 3);
    return;
  }

  const halfWin = SCROLL_WINDOW_SEC / 2;
  const startTime = currentTime - halfWin;
  const endTime = currentTime + halfWin;
  const pxPerSec = w / SCROLL_WINDOW_SEC;

  // Active loop highlight
  if (deck.loop.active && deck.loop.endSec > deck.loop.startSec) {
    const lx0 = Math.max(0, (deck.loop.startSec - startTime) * pxPerSec);
    const lx1 = Math.min(w, (deck.loop.endSec - startTime) * pxPerSec);
    if (lx1 > lx0) {
      ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.fillRect(lx0, yTop, lx1 - lx0, bandH);
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lx0, yTop);
      ctx.lineTo(lx0, yTop + bandH);
      ctx.moveTo(lx1, yTop);
      ctx.lineTo(lx1, yTop + bandH);
      ctx.stroke();
    }
  }

  // Detail waveform peaks
  const peaks = track.detailPeaks.length > 0 ? track.detailPeaks : track.overviewPeaks;
  if (peaks.length > 0) {
    const peakLen = peaks.length;
    const stepPx = 2;
    const maxAmp = bandH * 0.42;

    for (let x = 0; x < w; x += stepPx) {
      const t = startTime + x / pxPerSec;
      if (t < 0 || t > duration) continue;
      const idx = Math.min(peakLen - 1, Math.floor((t / duration) * peakLen));
      const amp = Math.max(0.03, peaks[idx]) * maxAmp;
      ctx.fillStyle = t < currentTime ? `${accent}88` : accent;
      ctx.fillRect(x, midY - amp, stepPx - 0.5, amp * 2);
    }
  }

  // Beatgrid lines
  if (track.bpm > 40) {
    const beatSec = 60 / track.bpm;
    const firstBeatIdx = Math.floor((startTime - track.beatOffsetSec) / beatSec);
    const lastBeatIdx = Math.ceil((endTime - track.beatOffsetSec) / beatSec);

    for (let b = firstBeatIdx; b <= lastBeatIdx; b++) {
      const bt = track.beatOffsetSec + b * beatSec;
      if (bt < 0 || bt > duration) continue;
      const x = (bt - startTime) * pxPerSec;
      const isDownbeat = ((b % 4) + 4) % 4 === 0;
      ctx.strokeStyle = isDownbeat
        ? 'rgba(255,255,255,0.58)'
        : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = isDownbeat ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, yTop);
      ctx.lineTo(x, yTop + bandH);
      ctx.stroke();
    }
  }

  // Hot cue markers
  for (let i = 0; i < track.hotCues.length; i++) {
    const hc = track.hotCues[i];
    if (hc === null || hc < startTime || hc > endTime) continue;
    const x = (hc - startTime) * pxPerSec;
    ctx.strokeStyle = HOT_CUE_COLORS[i] ?? '#FBBF24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, yTop + bandH);
    ctx.stroke();
    ctx.fillStyle = HOT_CUE_COLORS[i] ?? '#FBBF24';
    ctx.fillRect(x, yTop, 11, 10);
    ctx.fillStyle = '#090C12';
    ctx.font = 'bold 8px ui-monospace, monospace';
    ctx.fillText(String(i + 1), x + 3, yTop + 8);
  }
}

function drawOverviewStrip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  track: DjTrackRecord | null,
  deck: DeckState,
  currentTime: number,
  duration: number,
  accent: string
): void {
  ctx.fillStyle = '#090C12';
  ctx.fillRect(0, 0, w, h);

  if (!track || duration <= 0) {
    return;
  }

  // Loop overlay
  if (deck.loop.active && deck.loop.endSec > deck.loop.startSec) {
    const x0 = (deck.loop.startSec / duration) * w;
    const x1 = (deck.loop.endSec / duration) * w;
    ctx.fillStyle = 'rgba(52, 211, 153, 0.28)';
    ctx.fillRect(x0, 0, Math.max(2, x1 - x0), h);
  }

  const peaks = track.overviewPeaks.length > 0 ? track.overviewPeaks : track.detailPeaks;
  const midY = h / 2;
  if (peaks.length > 0) {
    const barW = Math.max(1, w / peaks.length);
    const playRatio = clamp(currentTime / duration, 0, 1);
    for (let i = 0; i < peaks.length; i++) {
      const ratio = i / peaks.length;
      const amp = Math.max(0.06, peaks[i]) * (h * 0.42);
      ctx.fillStyle = ratio < playRatio ? `${accent}66` : accent;
      ctx.fillRect(ratio * w, midY - amp, Math.max(1, barW - 0.5), amp * 2);
    }
  }

  // Hot cue ticks
  for (let i = 0; i < track.hotCues.length; i++) {
    const hc = track.hotCues[i];
    if (hc === null) continue;
    const x = clamp(hc / duration, 0, 1) * w;
    ctx.fillStyle = HOT_CUE_COLORS[i] ?? '#FBBF24';
    ctx.fillRect(x - 1, 0, 2, h);
  }

  // Main cue tick
  if (deck.mainCueSec > 0.05) {
    const cx = clamp(deck.mainCueSec / duration, 0, 1) * w;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - 1, 0, 2, h);
  }

  // Playhead line
  const px = clamp(currentTime / duration, 0, 1) * w;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(px - 1, 0, 2, h);
}

export const Waveform: React.FC<WaveformProps> = ({
  deckA,
  deckB,
  trackA,
  trackB,
  getTelemetry,
  onSeek,
  compact = false,
}) => {
  const stackRef = useRef<HTMLCanvasElement | null>(null);
  const overviewARef = useRef<HTMLCanvasElement | null>(null);
  const overviewBRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef({ deckA, deckB, trackA, trackB, getTelemetry });
  useEffect(() => {
    stateRef.current = { deckA, deckB, trackA, trackB, getTelemetry };
  }, [deckA, deckB, trackA, trackB, getTelemetry]);

  useEffect(() => {
    const resizeCanvas = (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    const observer = new ResizeObserver(() => {
      resizeCanvas(stackRef.current);
      resizeCanvas(overviewARef.current);
      resizeCanvas(overviewBRef.current);
    });

    if (stackRef.current) observer.observe(stackRef.current);
    if (overviewARef.current) observer.observe(overviewARef.current);
    if (overviewBRef.current) observer.observe(overviewBRef.current);

    resizeCanvas(stackRef.current);
    resizeCanvas(overviewARef.current);
    resizeCanvas(overviewBRef.current);

    let rafId: number | null = null;
    let cancelled = false;

    const render = () => {
      if (cancelled) return;
      const s = stateRef.current;
      const tel = s.getTelemetry();
      const durA = tel.A.duration || s.trackA?.durationSec || 0;
      const durB = tel.B.duration || s.trackB?.durationSec || 0;

      // Stacked scrolling waveform
      const stackCanvas = stackRef.current;
      if (stackCanvas) {
        const ctx = stackCanvas.getContext('2d');
        if (ctx) {
          const w = stackCanvas.width;
          const h = stackCanvas.height;
          const half = Math.floor(h / 2);
          drawBeatgridAndPeaks(ctx, w, 0, half - 1, s.trackA, s.deckA, tel.A.currentTime, durA, DECK_ACCENT.A);
          drawBeatgridAndPeaks(ctx, w, half + 1, h - half - 1, s.trackB, s.deckB, tel.B.currentTime, durB, DECK_ACCENT.B);

          // Divider
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(0, half - 1, w, 2);

          // Fixed center playhead
          const centerX = Math.floor(w / 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(centerX - 1, 0, 2, h);
        }
      }

      // Overview A
      const ovA = overviewARef.current;
      if (ovA) {
        const ctx = ovA.getContext('2d');
        if (ctx) drawOverviewStrip(ctx, ovA.width, ovA.height, s.trackA, s.deckA, tel.A.currentTime, durA, DECK_ACCENT.A);
      }

      // Overview B
      const ovB = overviewBRef.current;
      if (ovB) {
        const ctx = ovB.getContext('2d');
        if (ctx) drawOverviewStrip(ctx, ovB.width, ovB.height, s.trackB, s.deckB, tel.B.currentTime, durB, DECK_ACCENT.B);
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      cancelled = true;
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const handleOverviewPointer = (
    deckId: DeckId,
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
    const tr = deckId === 'A' ? trackA : trackB;
    if (!tr) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const dur = (deckId === 'A' ? getTelemetry().A.duration : getTelemetry().B.duration) || tr.durationSec;
    if (dur > 0) {
      onSeek(deckId, ratio * dur);
    }
  };

  return (
    <div className="dj-panel rounded-lg p-2 flex flex-col gap-1.5 shrink-0">
      {/* Stacked Scrolling Beatgrid */}
      <div className={`w-full ${compact ? 'h-20' : 'h-24 sm:h-28'} relative rounded overflow-hidden border border-white/10`}>
        <canvas ref={stackRef} className="dj-dark-canvas w-full h-full block" />
        <div className="absolute top-1 left-2 font-studio-mono text-[9px] font-bold text-cyan-300 pointer-events-none truncate max-w-[44%]">
          A: {trackA ? `${trackA.title} (${(trackA.bpm * deckA.playbackRate).toFixed(1)})` : '—'}
        </div>
        <div className="absolute bottom-1 left-2 font-studio-mono text-[9px] font-bold text-orange-300 pointer-events-none truncate max-w-[44%]">
          B: {trackB ? `${trackB.title} (${(trackB.bpm * deckB.playbackRate).toFixed(1)})` : '—'}
        </div>
      </div>

      {/* Per-Deck Clickable Overview Strips */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="font-studio-mono text-[9px] font-black text-cyan-400 shrink-0">A</span>
          <canvas
            ref={overviewARef}
            onPointerDown={(e) => handleOverviewPointer('A', e)}
            onPointerMove={(e) => {
              if (e.buttons === 1) handleOverviewPointer('A', e);
            }}
            className="dj-dark-canvas w-full h-5 rounded border border-cyan-500/30 cursor-pointer touch-none-control"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-studio-mono text-[9px] font-black text-orange-400 shrink-0">B</span>
          <canvas
            ref={overviewBRef}
            onPointerDown={(e) => handleOverviewPointer('B', e)}
            onPointerMove={(e) => {
              if (e.buttons === 1) handleOverviewPointer('B', e);
            }}
            className="dj-dark-canvas w-full h-5 rounded border border-orange-500/30 cursor-pointer touch-none-control"
          />
        </div>
      </div>
    </div>
  );
};
