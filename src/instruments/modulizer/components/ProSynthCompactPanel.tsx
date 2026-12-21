import React from 'react';
import type { ModulizerTrack } from '../types';

interface ProSynthCompactPanelProps {
  track: ModulizerTrack;
  params: Record<string, unknown>;
  onUpdateParams: (updater: (prev: Record<string, unknown>) => Record<string, unknown>) => void;
  onAudition: () => void;
}

const SLIDERS: { key: string; label: string; min: number; max: number; step: number; fallback: number; unit?: string }[] = [
  { key: 'cutoff', label: 'Filter Cutoff', min: 80, max: 16000, step: 10, fallback: 2200, unit: 'Hz' },
  { key: 'resonance', label: 'Resonance', min: 0.5, max: 18, step: 0.1, fallback: 2.5, unit: 'Q' },
  { key: 'fmDepth', label: 'FM Depth', min: 0, max: 1, step: 0.01, fallback: 0.12 },
  { key: 'ampDecay', label: 'Amp Decay', min: 0.04, max: 2.0, step: 0.01, fallback: 0.35, unit: 's' },
];

export const ProSynthCompactPanel: React.FC<ProSynthCompactPanelProps> = ({
  track,
  params,
  onUpdateParams,
  onAudition,
}) => {
  return (
    <div className="rounded-xl border border-sky-500/30 bg-[#121926] p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="font-studio-mono text-[10px] font-bold tracking-widest text-sky-400">
            GROOVEBOX PRO-SYNTH ENGINE
          </div>
          <h3 className="text-sm font-semibold text-white">
            T{track.index + 1} {track.name} — Compact Modular Voice Control
          </h3>
        </div>
        <button
          type="button"
          onClick={onAudition}
          className="rounded-md bg-sky-500 px-3 py-1 text-[10px] font-bold text-black hover:bg-sky-400"
        >
          AUDITION
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SLIDERS.map((s) => {
          const val = typeof params[s.key] === 'number' ? (params[s.key] as number) : s.fallback;
          return (
            <label
              key={s.key}
              className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/30 p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-300">
                  {s.label}
                </span>
                <span className="font-studio-mono text-[11px] font-bold text-sky-300">
                  {s.max > 100 ? Math.round(val) : val.toFixed(2)}
                  {s.unit ?? ''}
                </span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={val}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  onUpdateParams((prev) => ({ ...prev, [s.key]: next }));
                }}
                className="studio-thick-slider h-2 w-full accent-sky-400"
              />
            </label>
          );
        })}
      </div>

      <p className="mt-4 text-[11px] text-gray-400">
        Tip: Switch to any of the 15 classic hardware engines (TB-303, Minimoog D, Juno-106, Jupiter-8,
        Prophet-5, MS-20, TR-808, TR-909, LinnDrum, DX7, etc.) to mount its full hardware-cloned panel.
      </p>
    </div>
  );
};
