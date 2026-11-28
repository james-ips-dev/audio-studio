/**
 * src/instruments/groovebox/components/tabs/KaossPadTab.tsx
 *
 * Interactive XY Chaos Pad updated to match Sampler Groovebox's layout 1:1:
 * - Left 8 Cols (`lg:col-span-8`): Mode switcher + X/Y readout + `❄️ HOLD` above full-height
 *   8x8 grid glowing-trail crosshair `<canvas>`.
 * - Right 4 Cols (`lg:col-span-4`): `X-AXIS DESTINATION` + `Y-AXIS DESTINATION` dropdowns
 *   above `TARGET TRACKS` 4x2 grid + `MASTER DJ FILTER` checkbox.
 */

import React, { useEffect, useRef, useState } from 'react';
import type { GrooveboxAudioEngine } from '../../audio/GrooveboxAudioEngine';
import { getScaleNotes } from '../../presets/factoryPresets';
import {
  KAOSS_DEST_OPTIONS,
  type GrooveboxProject,
  type KaossAxisDest,
} from '../../types';

export interface KaossPadTabProps {
  project: GrooveboxProject;
  focusedTrackIndex: number;
  isPlaying?: boolean;
  isExpanded?: boolean;
  engine: GrooveboxAudioEngine;
  arpLatchedMidis?: number[];
  onSetArpLatchedMidis?: (notes: number[]) => void;
  onSelectTrack?: (trackIndex: number) => void;
  onTriggerKaossNote: (
    trackIndex: number,
    midiNote: number,
    velocity: number
  ) => void;
  onUpdatePerformance?: (
    updater: (
      prev: GrooveboxProject['performance']
    ) => GrooveboxProject['performance']
  ) => void;
}

type KaossMode = 'fx' | 'synth';

export const KaossPadTab: React.FC<KaossPadTabProps> = ({
  project,
  focusedTrackIndex,
  engine,
  onSelectTrack,
  onTriggerKaossNote,
  onUpdatePerformance,
}) => {
  const [mode, setMode] = useState<KaossMode>('fx');
  const [holdFreeze, setHoldFreeze] = useState(false);
  const [routeMaster, setRouteMaster] = useState(true);
  const [targetTracks, setTargetTracks] = useState<number[]>([focusedTrackIndex]);
  const [coords, setCoords] = useState<{ x: number; y: number }>({
    x: 0.5,
    y: 0.5,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeDragRef = useRef(false);
  const trailRef = useRef<{ x: number; y: number; alpha: number }[]>([]);
  const lastTrigNoteRef = useRef<number | null>(null);

  const xDest: KaossAxisDest = project.performance.kaossXDest ?? 'cutoff';
  const yDest: KaossAxisDest = project.performance.kaossYDest ?? 'resonance';
  const focusedTrack = project.tracks[focusedTrackIndex] ?? project.tracks[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#0A0C12';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo((i / 8) * w, 0);
        ctx.lineTo((i / 8) * w, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, (i / 8) * h);
        ctx.lineTo(w, (i / 8) * h);
        ctx.stroke();
      }

      const nextTrail: { x: number; y: number; alpha: number }[] = [];
      for (const pt of trailRef.current) {
        const nextAlpha = holdFreeze ? Math.max(0.35, pt.alpha * 0.98) : pt.alpha * 0.9;
        if (nextAlpha > 0.03) {
          nextTrail.push({ ...pt, alpha: nextAlpha });
          ctx.beginPath();
          ctx.arc(pt.x * w, (1 - pt.y) * h, 10 * nextAlpha + 3, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(16, 185, 129, ${nextAlpha * 0.55})`;
          ctx.fill();
        }
      }
      trailRef.current = nextTrail;

      const cx = coords.x * w;
      const cy = (1 - coords.y) * h;
      ctx.strokeStyle = focusedTrack.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
      ctx.moveTo(0, cy);
      ctx.lineTo(w, cy);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fillStyle = focusedTrack.color;
      ctx.fill();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [coords, focusedTrack.color, holdFreeze]);

  const applyTouchAt = (clientX: number, clientY: number, isInitial: boolean) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    setCoords({ x, y });
    trailRef.current.push({ x, y, alpha: 1 });

    const targets = targetTracks.length > 0 ? targetTracks : [focusedTrackIndex];
    engine.setKaossWarp(x, y, targets, routeMaster, xDest, yDest);

    if (mode === 'synth') {
      const notes = getScaleNotes(
        project.rootNote,
        project.scaleName,
        focusedTrackIndex === 4 ? 2 : 3,
        16
      );
      const midi = notes[Math.min(15, Math.floor(x * 16))] ?? 60;
      if (isInitial || lastTrigNoteRef.current !== midi) {
        lastTrigNoteRef.current = midi;
        onTriggerKaossNote(focusedTrackIndex, midi, 0.35 + y * 0.65);
      }
    }
  };

  const toggleTargetTrack = (tIdx: number) => {
    setTargetTracks((prev) =>
      prev.includes(tIdx) ? prev.filter((x) => x !== tIdx) : [...prev, tIdx]
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 h-full overflow-hidden">
      {/* Left 8 Cols: Interactive XY Surface */}
      <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#151821] p-2 flex flex-col gap-1.5 min-h-0">
        <div className="flex items-center justify-between font-studio-mono text-[9.5px] shrink-0">
          <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded border border-white/10">
            <button
              type="button"
              onClick={() => setMode('fx')}
              className={`h-6 px-2.5 rounded font-bold cursor-pointer ${
                mode === 'fx'
                  ? 'bg-emerald-400 text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              🌀 FX &amp; SYNTH WARP
            </button>
            <button
              type="button"
              onClick={() => setMode('synth')}
              className={`h-6 px-2.5 rounded font-bold cursor-pointer ${
                mode === 'synth'
                  ? 'bg-sky-400 text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              🎹 XY NOTE PLAY
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-gray-400">
              X: {(coords.x * 100).toFixed(0)}% • Y: {(coords.y * 100).toFixed(0)}%
            </span>
            <button
              type="button"
              onClick={() => {
                const next = !holdFreeze;
                setHoldFreeze(next);
                if (!next) engine.setKaossWarp(null, null, [], false);
              }}
              className={`h-6 px-2.5 rounded border font-bold cursor-pointer ${
                holdFreeze
                  ? 'bg-amber-400 text-black border-amber-300'
                  : 'bg-white/5 text-gray-300 border-white/15'
              }`}
            >
              ❄️ HOLD
            </button>
          </div>
        </div>

        <div className="relative flex-1 min-h-[110px] rounded-lg border border-white/15 overflow-hidden touch-none">
          <canvas
            ref={canvasRef}
            width={640}
            height={280}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              activeDragRef.current = true;
              applyTouchAt(e.clientX, e.clientY, true);
            }}
            onPointerMove={(e) => {
              if (!activeDragRef.current) return;
              applyTouchAt(e.clientX, e.clientY, false);
            }}
            onPointerUp={(e) => {
              activeDragRef.current = false;
              lastTrigNoteRef.current = null;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              if (!holdFreeze) {
                engine.setKaossWarp(null, null, [], false);
              }
            }}
            className="w-full h-full block cursor-crosshair"
          />
        </div>
      </div>

      {/* Right 4 Cols: X/Y Axis Assignments & Multi-Track Routing */}
      <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 font-studio-mono text-[10px] overflow-y-auto">
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-emerald-300 font-bold">X-AXIS DESTINATION</span>
            <select
              value={xDest}
              onChange={(e) =>
                onUpdatePerformance?.((p) => ({
                  ...p,
                  kaossXDest: e.target.value as KaossAxisDest,
                }))
              }
              className="h-8 rounded-lg border border-white/15 px-2 font-bold cursor-pointer"
            >
              {KAOSS_DEST_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sky-300 font-bold">Y-AXIS DESTINATION</span>
            <select
              value={yDest}
              onChange={(e) =>
                onUpdatePerformance?.((p) => ({
                  ...p,
                  kaossYDest: e.target.value as KaossAxisDest,
                }))
              }
              className="h-8 rounded-lg border border-white/15 px-2 font-bold cursor-pointer"
            >
              {KAOSS_DEST_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded-lg bg-black/35 border border-white/10 p-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white">TARGET TRACKS</span>
            <label className="flex items-center gap-1 text-[9.5px] text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={routeMaster}
                onChange={(e) => setRouteMaster(e.target.checked)}
              />
              MASTER DJ FILTER
            </label>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {project.tracks.map((t) => {
              const on = targetTracks.includes(t.index);
              return (
                <button
                  key={t.index}
                  type="button"
                  onClick={() => {
                    onSelectTrack?.(t.index);
                    toggleTargetTrack(t.index);
                  }}
                  style={{
                    backgroundColor: on ? `${t.color}44` : 'rgba(255,255,255,0.04)',
                    borderColor: on ? t.color : 'rgba(255,255,255,0.1)',
                  }}
                  className="h-7 rounded border text-[9px] font-bold text-white truncate px-1 cursor-pointer"
                >
                  {t.index + 1}.{t.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
