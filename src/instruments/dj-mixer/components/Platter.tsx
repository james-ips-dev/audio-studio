import React, { useEffect, useRef } from 'react';
import {
  DECK_ACCENT,
  type DeckId,
  type DeckTelemetry,
  type DjTrackRecord,
  clamp,
  formatTimeMMSS,
} from '../types';

export interface PlatterProps {
  deckId: DeckId;
  track: DjTrackRecord | null;
  isPlaying: boolean;
  isLoading: boolean;
  playbackRate: number;
  size?: 'md' | 'lg';
  getDeckTelemetry: () => DeckTelemetry;
  onNudge: (multiplier: number) => void;
  onSeek: (timeSec: number) => void;
}

const RPM_DEG_PER_SEC = (33.333 / 60) * 360; // ~200 deg/sec

export const Platter: React.FC<PlatterProps> = ({
  deckId,
  track,
  isPlaying,
  isLoading,
  playbackRate,
  size = 'md',
  getDeckTelemetry,
  onNudge,
  onSeek,
}) => {
  const accent = DECK_ACCENT[deckId];
  const rotorRef = useRef<HTMLDivElement | null>(null);
  const timeElRef = useRef<HTMLSpanElement | null>(null);
  const remElRef = useRef<HTMLSpanElement | null>(null);
  const angleRef = useRef<number>(0);
  const lastFrameRef = useRef<number>(0);
  const lastTextRef = useRef<string>('');
  const dragRef = useRef<{
    pointerId: number;
    mode: 'nudge' | 'scrub';
    lastAngle: number;
    centerX: number;
    centerY: number;
    scrubTime: number;
  } | null>(null);

  const getTelemRef = useRef(getDeckTelemetry);
  const onNudgeRef = useRef(onNudge);
  const onSeekRef = useRef(onSeek);
  useEffect(() => {
    getTelemRef.current = getDeckTelemetry;
    onNudgeRef.current = onNudge;
    onSeekRef.current = onSeek;
  }, [getDeckTelemetry, onNudge, onSeek]);

  useEffect(() => {
    let rafId: number | null = null;
    let cancelled = false;
    lastFrameRef.current = performance.now();

    const tick = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.1, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      const tel = getTelemRef.current();
      if (tel.isPlaying && dragRef.current?.mode !== 'scrub') {
        angleRef.current = (angleRef.current + dt * RPM_DEG_PER_SEC * tel.playbackRate) % 360;
        if (rotorRef.current) {
          rotorRef.current.style.transform = `rotate(${angleRef.current.toFixed(1)}deg)`;
        }
      }

      const elapsedStr = formatTimeMMSS(tel.currentTime);
      const dur = tel.duration || track?.durationSec || 0;
      const remStr = `-${formatTimeMMSS(Math.max(0, dur - tel.currentTime))}`;
      const sig = `${elapsedStr}|${remStr}`;
      if (sig !== lastTextRef.current) {
        lastTextRef.current = sig;
        if (timeElRef.current) timeElRef.current.textContent = elapsedStr;
        if (remElRef.current) remElRef.current.textContent = remStr;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [track?.durationSec]);

  const computePointerAngle = (clientX: number, clientY: number, cx: number, cy: number) => {
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!track) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
    const radius = rect.width / 2;

    // Outer rim while playing performs temporary tempo nudge; inner disc scrubs time
    const mode: 'nudge' | 'scrub' = isPlaying && dist > radius * 0.72 ? 'nudge' : 'scrub';
    const tel = getTelemRef.current();

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      mode,
      lastAngle: computePointerAngle(e.clientX, e.clientY, cx, cy),
      centerX: cx,
      centerY: cy,
      scrubTime: tel.currentTime,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();

    const angle = computePointerAngle(e.clientX, e.clientY, drag.centerX, drag.centerY);
    let delta = angle - drag.lastAngle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    drag.lastAngle = angle;

    angleRef.current = (angleRef.current + delta) % 360;
    if (rotorRef.current) {
      rotorRef.current.style.transform = `rotate(${angleRef.current.toFixed(1)}deg)`;
    }

    if (drag.mode === 'nudge') {
      const mult = clamp(1 + delta * 0.015, 0.9, 1.1);
      onNudgeRef.current(mult);
    } else {
      const dur = getTelemRef.current().duration || track?.durationSec || 0;
      const nextTime = clamp(drag.scrubTime + (delta / 360) * 1.8, 0, Math.max(0, dur - 0.01));
      drag.scrubTime = nextTime;
      onSeekRef.current(nextTime);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (drag.mode === 'nudge') {
      onNudgeRef.current(1);
    }
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const sizeClass =
    size === 'lg'
      ? 'w-28 h-28 sm:w-32 sm:h-32'
      : 'w-24 h-24 sm:w-28 sm:h-28';
  const effectiveBpm = track ? track.bpm * playbackRate : 0;

  return (
    <div className="flex flex-col items-center gap-1 select-none shrink-0">
      <div
        role="application"
        aria-label={`Deck ${deckId} Platter`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          borderColor: isPlaying ? accent : 'rgba(148, 163, 184, 0.3)',
          boxShadow: isPlaying ? `0 0 18px ${accent}33` : 'none',
        }}
        className={`${sizeClass} relative rounded-full border-2 p-1 flex items-center justify-center touch-none-control cursor-grab active:cursor-grabbing bg-[#0A0D12]`}
      >
        {/* Rotating Vinyl Surface */}
        <div
          ref={rotorRef}
          className="dj-platter-disc w-full h-full rounded-full relative will-change-transform"
        >
          {/* Position marker line */}
          <div
            style={{ backgroundColor: accent }}
            className="absolute left-1/2 top-1 w-1 h-4 -translate-x-1/2 rounded-full shadow"
          />
          {/* Strobe accent arc */}
          <div
            style={{ borderTopColor: `${accent}88` }}
            className="absolute inset-1.5 rounded-full border-2 border-transparent"
          />
        </div>

        {/* Fixed Center Label / Readout */}
        <div className="absolute inset-[20%] rounded-full bg-[#0E131D] border border-white/15 flex flex-col items-center justify-center text-center px-0.5 pointer-events-none shadow-inner">
          <span
            style={{ color: accent }}
            className="font-studio-mono text-[8px] font-black leading-none whitespace-nowrap"
          >
            {isLoading ? '...' : `DECK ${deckId}`}
          </span>
          <span className="font-studio-mono text-[11px] font-bold text-white leading-tight mt-0.5 whitespace-nowrap tabular-nums">
            {track ? effectiveBpm.toFixed(1) : '--.-'}
          </span>
          <span className="font-studio-mono text-[7px] text-gray-400 leading-none">
            BPM
          </span>
        </div>
      </div>

      {/* Elapsed / Remaining readout */}
      <div className="w-full max-w-[128px] flex items-center justify-between font-studio-mono text-[9px] px-0.5 tabular-nums">
        <span ref={timeElRef} style={{ color: accent }} className="font-bold">
          00:00
        </span>
        <span ref={remElRef} className="text-gray-400">
          -00:00
        </span>
      </div>
    </div>
  );
};
