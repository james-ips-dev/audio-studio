import React, { useEffect, useRef } from 'react';

export interface VuMeterProps {
  getLevel: () => number;
  orientation?: 'vertical' | 'horizontal';
  active?: boolean;
  className?: string;
}

const SEGMENTS = 12;

export const VuMeter: React.FC<VuMeterProps> = ({
  getLevel,
  orientation = 'vertical',
  active = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakRef = useRef<number>(0);
  const smoothRef = useRef<number>(0);
  const getLevelRef = useRef(getLevel);

  useEffect(() => {
    getLevelRef.current = getLevel;
  }, [getLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    let cancelled = false;

    const draw = () => {
      if (cancelled) return;

      const raw = getLevelRef.current();
      const target = Math.max(0, Math.min(1, raw));
      smoothRef.current =
        target > smoothRef.current
          ? target
          : smoothRef.current * 0.84 + target * 0.16;
      if (smoothRef.current > peakRef.current) {
        peakRef.current = smoothRef.current;
      } else {
        peakRef.current = Math.max(0, peakRef.current - 0.015);
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#090C12';
      ctx.fillRect(0, 0, w, h);

      const litCount = Math.round(smoothRef.current * SEGMENTS);
      const peakIdx = Math.min(SEGMENTS - 1, Math.floor(peakRef.current * SEGMENTS));
      const gap = 2;

      for (let i = 0; i < SEGMENTS; i++) {
        const isLit = i < litCount;
        const isPeak = peakRef.current > 0.06 && i === peakIdx;

        let color = '#1E293B';
        if (isLit || isPeak) {
          if (i >= SEGMENTS - 2) color = '#EF4444';
          else if (i >= SEGMENTS - 5) color = '#F59E0B';
          else color = '#22C55E';
        }

        ctx.fillStyle = color;
        if (orientation === 'vertical') {
          const segH = (h - gap * (SEGMENTS + 1)) / SEGMENTS;
          const y = h - gap - (i + 1) * segH - i * gap;
          ctx.fillRect(2, y, w - 4, segH);
        } else {
          const segW = (w - gap * (SEGMENTS + 1)) / SEGMENTS;
          const x = gap + i * (segW + gap);
          ctx.fillRect(x, 2, segW, h - 4);
        }
      }

      if (active || smoothRef.current > 0.01 || peakRef.current > 0.01) {
        rafId = window.requestAnimationFrame(draw);
      } else {
        rafId = null;
      }
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [orientation, active]);

  const width = orientation === 'vertical' ? 12 : 84;
  const height = orientation === 'vertical' ? 108 : 10;

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label="VU Level Meter"
      className={`dj-dark-canvas rounded border border-white/15 shrink-0 ${className}`}
    />
  );
};
