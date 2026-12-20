import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface DjKnobProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  bipolar?: boolean;
  accentColor?: string;
  sizePx?: number;
  formatValue?: (val: number) => string;
  onChange: (nextValue: number) => void;
}

const START_ANGLE = -135;
const END_ANGLE = 135;
const SWEEP_ANGLE = END_ANGLE - START_ANGLE;

function polarToXY(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  if (Math.abs(endAngle - startAngle) < 0.2) return '';
  const first = Math.min(startAngle, endAngle);
  const second = Math.max(startAngle, endAngle);
  const start = polarToXY(cx, cy, r, second);
  const end = polarToXY(cx, cy, r, first);
  const large = second - first <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${large} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const DjKnob: React.FC<DjKnobProps> = ({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  defaultValue,
  bipolar = false,
  accentColor = '#22D3EE',
  sizePx = 40,
  formatValue,
  onChange,
}) => {
  const [dragging, setDragging] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ lastY: number; accum: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const range = Math.max(1e-9, max - min);
  const clamped = Math.min(max, Math.max(min, value));
  const norm = (clamped - min) / range;

  const quantize = useCallback(
    (raw: number, fine: boolean) => {
      const b = Math.min(max, Math.max(min, raw));
      const s = fine ? step * 0.1 : step;
      return Number(Math.min(max, Math.max(min, Math.round((b - min) / s) * s + min)).toFixed(6));
    },
    [min, max, step]
  );

  const latestRef = useRef({ clamped, range, step, onChange, quantize });
  useEffect(() => {
    latestRef.current = { clamped, range, step, onChange, quantize };
  }, [clamped, range, step, onChange, quantize]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const cur = latestRef.current;
      const fine = e.shiftKey;
      const dir = e.deltaY < 0 ? 1 : -1;
      const delta = dir * (fine ? Math.min(cur.step * 0.1, cur.range / 400) : cur.step);
      cur.onChange(cur.quantize(cur.clamped + delta, fine));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const reset = () => {
    const target = defaultValue !== undefined ? defaultValue : bipolar ? (min + max) / 2 : min;
    onChange(quantize(target, false));
  };

  const c = sizePx / 2;
  const stroke = 3.2;
  const r = c - stroke - 2;
  const curAngle = START_ANGLE + norm * SWEEP_ANGLE;
  const startAngle = bipolar ? 0 : START_ANGLE;
  const pBase = polarToXY(c, c, r * 0.25, curAngle);
  const pTip = polarToXY(c, c, r - 2.5, curAngle);
  const display = formatValue ? formatValue(clamped) : clamped.toFixed(1);

  return (
    <div
      ref={rootRef}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - lastTapRef.current < 260) {
          lastTapRef.current = 0;
          reset();
          return;
        }
        lastTapRef.current = now;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { lastY: e.clientY, accum: clamped };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current) return;
        e.preventDefault();
        const fine = e.shiftKey;
        const dy = dragRef.current.lastY - e.clientY;
        dragRef.current.lastY = e.clientY;
        const sens = fine ? 900 : 120;
        const next = Math.min(max, Math.max(min, dragRef.current.accum + (dy / sens) * range));
        dragRef.current.accum = next;
        onChange(quantize(next, fine));
      }}
      onPointerUp={(e) => {
        dragRef.current = null;
        setDragging(false);
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setDragging(false);
      }}
      onDoubleClick={reset}
      title={`${label}: ${display} (Drag / Scroll • Double-click reset)`}
      className="inline-flex flex-col items-center select-none touch-none-control cursor-ns-resize shrink-0"
    >
      <svg width={sizePx} height={sizePx} viewBox={`0 0 ${sizePx} ${sizePx}`} className="block">
        <path
          d={arcPath(c, c, r, START_ANGLE, END_ANGLE)}
          fill="none"
          stroke="var(--knob-track, rgba(255,255,255,0.16))"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <path
          d={arcPath(c, c, r, startAngle, curAngle)}
          fill="none"
          stroke={accentColor}
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <circle
          cx={c}
          cy={c}
          r={r - 3}
          fill="var(--knob-cap-bg, #161A24)"
          stroke={dragging ? accentColor : 'var(--knob-cap-border, rgba(255,255,255,0.18))'}
          strokeWidth={1.1}
        />
        <line
          x1={pBase.x}
          y1={pBase.y}
          x2={pTip.x}
          y2={pTip.y}
          stroke="var(--knob-needle, #F8FAFC)"
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      </svg>
      <span
        style={{ color: dragging ? accentColor : 'var(--knob-text, #E2E8F0)' }}
        className="font-studio-mono text-[8px] font-bold leading-none mt-0.5 whitespace-nowrap"
      >
        {display}
      </span>
      <span className="font-studio-mono text-[7.5px] text-gray-400 uppercase leading-none mt-0.5 whitespace-nowrap">
        {label}
      </span>
    </div>
  );
};
