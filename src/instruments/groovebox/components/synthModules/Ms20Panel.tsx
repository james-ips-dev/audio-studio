/**
 * src/instruments/groovebox/components/synthModules/Ms20Panel.tsx
 *
 * Korg MS-20 Semi-Modular Monosynth faceplate UI with interactive SVG Patchbay.
 */

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type {
  Ms20InJack,
  Ms20OutJack,
  Ms20Params,
  Ms20PatchCable,
} from '../../audio/synthModules/Ms20Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const OUT_JACKS: { id: Ms20OutJack; label: string; color: string }[] = [
  { id: 'mg_tri', label: 'MG OUT', color: '#F59E0B' },
  { id: 'eg1_out', label: 'EG1 OUT', color: '#38BDF8' },
  { id: 'eg2_out', label: 'EG2 OUT', color: '#34D399' },
  { id: 'noise_pink', label: 'PINK NOISE', color: '#E2E8F0' },
  { id: 'vco2_out', label: 'VCO2 OUT', color: '#F43F5E' },
];

const IN_JACKS: { id: Ms20InJack; label: string }[] = [
  { id: 'vco_freq', label: 'VCO 1+2 FREQ' },
  { id: 'vco2_freq', label: 'VCO 2 FREQ' },
  { id: 'hpf_cutoff', label: 'HPF CUTOFF' },
  { id: 'lpf_cutoff', label: 'LPF CUTOFF' },
  { id: 'total', label: 'TOTAL MOD' },
  { id: 'vca_gain', label: 'EXT VCA AM' },
];

const CABLE_COLORS = ['#F59E0B', '#38BDF8', '#F43F5E', '#34D399', '#A78BFA'];

const MS20_PRESETS: { name: string; patch: Partial<Ms20Params> }[] = [
  {
    name: 'Screaming Acid',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Octave: -1,
      vco2Wave: 'square',
      vco2Pitch: 0,
      hpfCutoff: 110,
      hpfPeak: 0.62,
      lpfCutoff: 620,
      lpfPeak: 0.82,
      eg2ToCutoff: 0.78,
      mgToCutoff: 0.04,
      patches: [],
    },
  },
  {
    name: 'Laser Zap',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Octave: 0,
      vco2Wave: 'triangle',
      vco2Pitch: 7,
      hpfCutoff: 40,
      hpfPeak: 0.25,
      lpfCutoff: 1800,
      lpfPeak: 0.65,
      eg1Attack: 0.002,
      eg1Decay: 0.14,
      patches: [{ id: 'p-zap', from: 'eg1_out', to: 'vco_freq', color: '#38BDF8' }],
    },
  },
  {
    name: 'Industrial FM',
    patch: {
      vco1Wave: 'square',
      vco1Octave: -1,
      vco2Wave: 'sawtooth',
      vco2Pitch: 5,
      hpfCutoff: 180,
      hpfPeak: 0.55,
      lpfCutoff: 1200,
      lpfPeak: 0.75,
      patches: [
        { id: 'p-ind1', from: 'vco2_out', to: 'lpf_cutoff', color: '#F43F5E' },
        { id: 'p-ind2', from: 'noise_pink', to: 'hpf_cutoff', color: '#E2E8F0' },
      ],
    },
  },
  {
    name: 'Wobble Total',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Octave: -1,
      vco2Wave: 'square',
      vco2Pitch: 0,
      hpfCutoff: 70,
      hpfPeak: 0.45,
      lpfCutoff: 880,
      lpfPeak: 0.68,
      mgRate: 6.2,
      patches: [{ id: 'p-wob', from: 'mg_tri', to: 'total', color: '#F59E0B' }],
    },
  },
];

interface CableLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

export const Ms20Panel: React.FC<SynthModulePanelProps<Ms20Params>> = ({
  track,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  const [pendingOut, setPendingOut] = useState<Ms20OutJack | null>(null);
  const patchbayRef = useRef<HTMLDivElement | null>(null);
  const jackRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [cableLines, setCableLines] = useState<CableLine[]>([]);

  const patches = useMemo(
    () => (Array.isArray(params.patches) ? params.patches : []),
    [params.patches]
  );

  useLayoutEffect(() => {
    const container = patchbayRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const nextLines: CableLine[] = [];
    for (const c of patches) {
      const fromEl = jackRefs.current[`out:${c.from}`];
      const toEl = jackRefs.current[`in:${c.to}`];
      if (!fromEl || !toEl) continue;
      const fRect = fromEl.getBoundingClientRect();
      const tRect = toEl.getBoundingClientRect();
      nextLines.push({
        id: c.id,
        x1: fRect.left + fRect.width / 2 - cRect.left,
        y1: fRect.top + fRect.height / 2 - cRect.top,
        x2: tRect.left + tRect.width / 2 - cRect.left,
        y2: tRect.top + tRect.height / 2 - cRect.top,
        color: c.color,
      });
    }
    setCableLines(nextLines);
  }, [patches, isExpanded]);

  const handleConnectIn = (to: Ms20InJack) => {
    if (!pendingOut) {
      // Clicking an already-connected IN jack removes cables plugged into it
      if (patches.some((c) => c.to === to)) {
        onUpdateParams((p) => ({
          ...p,
          patches: (p.patches ?? []).filter((c) => c.to !== to),
        }));
      }
      return;
    }
    const color =
      OUT_JACKS.find((j) => j.id === pendingOut)?.color ??
      CABLE_COLORS[patches.length % CABLE_COLORS.length];
    const newCable: Ms20PatchCable = {
      id: `${pendingOut}->${to}-${Date.now()}`,
      from: pendingOut,
      to,
      color,
    };
    onUpdateParams((p) => ({
      ...p,
      patches: [...(p.patches ?? []).filter((c) => !(c.from === pendingOut && c.to === to)), newCable],
    }));
    setPendingOut(null);
  };

  return (
    <div
      className={`h-full rounded-xl border border-amber-500/30 bg-gradient-to-b from-[#171719] via-[#111113] to-[#0B0B0D] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* Classic Black & White Korg MS-20 Header + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-white text-black font-studio-mono text-[11px] font-black tracking-wider">
            MS-20
          </span>
          <span className="font-studio-mono text-xs font-bold tracking-wider text-amber-300">
            SEMI-MODULAR <span className="text-slate-400 font-normal">// DUAL KORG-35 VCF</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {MS20_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((p) => ({ ...p, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-white/10 hover:bg-amber-500/25 border border-white/15 hover:border-amber-400/50 font-studio-mono text-[9px] font-bold text-white cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAuditionHit(track.index);
            }}
            className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 font-studio-mono text-[10px] font-extrabold text-black cursor-pointer"
          >
            🔊 AUDITION
          </button>
        </div>
      </div>

      {/* Main Layout: VCO/Filters/Envelopes (Left 8 cols) + Interactive Patchbay (Right 4 cols) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* Left: Oscillators, Dual HPF/LPF, MG & EG2 */}
        <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-2 min-h-0">
          {/* VCOs & Dual Filters */}
          <div className="rounded-xl border border-white/15 bg-black/45 p-2 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-1">
              <span className="font-studio-mono text-[9.5px] font-bold text-white">
                VCO 1 &amp; 2 + KORG-35 FILTERS
              </span>
              <div className="flex items-center gap-1 font-studio-mono text-[9px]">
                <select
                  aria-label="VCO 1 Wave"
                  value={params.vco1Wave}
                  onChange={(e) =>
                    onUpdateParams((p) => ({
                      ...p,
                      vco1Wave: e.target.value as Ms20Params['vco1Wave'],
                    }))
                  }
                  className="bg-black/70 border border-white/15 rounded px-1 py-0.5 text-amber-300 font-bold cursor-pointer"
                >
                  <option value="sawtooth">VCO1 SAW</option>
                  <option value="square">VCO1 SQR</option>
                  <option value="triangle">VCO1 TRI</option>
                </select>
                <select
                  aria-label="VCO 2 Wave"
                  value={params.vco2Wave}
                  onChange={(e) =>
                    onUpdateParams((p) => ({
                      ...p,
                      vco2Wave: e.target.value as Ms20Params['vco2Wave'],
                    }))
                  }
                  className="bg-black/70 border border-white/15 rounded px-1 py-0.5 text-sky-300 font-bold cursor-pointer"
                >
                  <option value="square">VCO2 SQR</option>
                  <option value="sawtooth">VCO2 SAW</option>
                  <option value="triangle">VCO2 TRI</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-0.5">
              <RotaryKnob
                label="HPF CUT"
                size={isExpanded ? 'lg' : 'md'}
                value={params.hpfCutoff}
                min={20}
                max={4000}
                step={10}
                defaultValue={65}
                accentColor="#F59E0B"
                formatValue={(v) => `${Math.round(v)}Hz`}
                onChange={(hpfCutoff) => onUpdateParams((p) => ({ ...p, hpfCutoff }))}
              />
              <RotaryKnob
                label="HPF PEAK"
                size={isExpanded ? 'lg' : 'md'}
                value={params.hpfPeak}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.35}
                accentColor="#F59E0B"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(hpfPeak) => onUpdateParams((p) => ({ ...p, hpfPeak }))}
              />
              <RotaryKnob
                label="LPF CUT"
                size={isExpanded ? 'lg' : 'md'}
                value={params.lpfCutoff}
                min={60}
                max={16000}
                step={10}
                defaultValue={1100}
                accentColor="#38BDF8"
                formatValue={(v) => `${Math.round(v)}Hz`}
                onChange={(lpfCutoff) => {
                  onUpdateParams((p) => ({ ...p, lpfCutoff }));
                  if (pLockLatch) onWriteStepPLock('cutoff', lpfCutoff);
                }}
              />
              <RotaryKnob
                label="LPF PEAK"
                size={isExpanded ? 'lg' : 'md'}
                value={params.lpfPeak}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.55}
                accentColor="#22D3EE"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(lpfPeak) => {
                  onUpdateParams((p) => ({ ...p, lpfPeak }));
                  if (pLockLatch) onWriteStepPLock('resonance', 0.5 + lpfPeak * 14);
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 font-studio-mono text-[9.5px] text-slate-300">
              <span>VCO2 PITCH: {params.vco2Pitch >= 0 ? `+${params.vco2Pitch}` : params.vco2Pitch}st</span>
              <input
                type="range"
                aria-label="MS-20 VCO2 Pitch"
                min={-12}
                max={12}
                step={1}
                value={params.vco2Pitch}
                onChange={(e) =>
                  onUpdateParams((p) => ({ ...p, vco2Pitch: Number(e.target.value) }))
                }
                className="w-32 h-3.5 appearance-none rounded-full bg-white/15 border border-white/20 accent-amber-400 cursor-pointer studio-thick-slider"
              />
            </div>
          </div>

          {/* MG & Envelopes */}
          <div className="rounded-xl border border-white/15 bg-black/45 p-2 flex flex-col justify-between gap-1.5">
            <div className="font-studio-mono text-[9.5px] font-bold text-white border-b border-white/10 pb-1">
              MG (LFO) &amp; ENVELOPES (EG1 / EG2)
            </div>
            <div className="grid grid-cols-3 gap-1 my-auto place-items-center py-0.5">
              <RotaryKnob
                label="MG RATE"
                size={isExpanded ? 'lg' : 'md'}
                value={params.mgRate}
                min={0.2}
                max={22}
                step={0.1}
                defaultValue={4.5}
                accentColor="#F59E0B"
                formatValue={(v) => `${v.toFixed(1)}Hz`}
                onChange={(mgRate) => onUpdateParams((p) => ({ ...p, mgRate }))}
              />
              <RotaryKnob
                label="EG2->CUT"
                size={isExpanded ? 'lg' : 'md'}
                value={params.eg2ToCutoff}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.62}
                accentColor="#34D399"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(eg2ToCutoff) => {
                  onUpdateParams((p) => ({ ...p, eg2ToCutoff }));
                  if (pLockLatch) onWriteStepPLock('fmDirt', eg2ToCutoff);
                }}
              />
              <RotaryKnob
                label="EG1 DEC"
                size={isExpanded ? 'lg' : 'md'}
                value={params.eg1Decay}
                min={0.02}
                max={1.5}
                step={0.01}
                defaultValue={0.25}
                accentColor="#38BDF8"
                formatValue={(v) => `${Math.round(v * 1000)}ms`}
                onChange={(eg1Decay) => onUpdateParams((p) => ({ ...p, eg1Decay }))}
              />
              <RotaryKnob
                label="EG2 ATK"
                size={isExpanded ? 'lg' : 'md'}
                value={params.eg2Attack}
                min={0.002}
                max={1.2}
                step={0.005}
                defaultValue={0.004}
                accentColor="#34D399"
                formatValue={(v) => `${Math.round(v * 1000)}ms`}
                onChange={(eg2Attack) => onUpdateParams((p) => ({ ...p, eg2Attack }))}
              />
              <RotaryKnob
                label="EG2 DEC"
                size={isExpanded ? 'lg' : 'md'}
                value={params.eg2Decay}
                min={0.03}
                max={2.2}
                step={0.01}
                defaultValue={0.38}
                accentColor="#34D399"
                formatValue={(v) => `${Math.round(v * 1000)}ms`}
                onChange={(eg2Decay) => {
                  onUpdateParams((p) => ({ ...p, eg2Decay }));
                  if (pLockLatch) onWriteStepPLock('ampDecay', eg2Decay);
                }}
              />
              <RotaryKnob
                label="EG2 SUS"
                size={isExpanded ? 'lg' : 'md'}
                value={params.eg2Sustain}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.48}
                accentColor="#34D399"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(eg2Sustain) => onUpdateParams((p) => ({ ...p, eg2Sustain }))}
              />
            </div>
          </div>
        </div>

        {/* Right 4 cols: Interactive SVG Patchbay */}
        <div
          ref={patchbayRef}
          className="md:col-span-4 relative rounded-xl border border-amber-400/35 bg-[#121318] p-2.5 flex flex-col justify-between gap-2 overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-white/15 pb-1 z-10">
            <span className="font-studio-mono text-[9.5px] font-extrabold text-amber-300">
              🔌 PATCH PANEL ({patches.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setPendingOut(null);
                onUpdateParams((p) => ({ ...p, patches: [] }));
              }}
              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-rose-500/30 font-studio-mono text-[8.5px] font-bold text-slate-200 cursor-pointer"
            >
              CLEAR
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 flex-1 items-center z-10">
            {/* OUT Jacks */}
            <div className="space-y-1.5">
              <div className="font-studio-mono text-[8px] font-bold text-slate-400 text-center">
                OUT (CLICK FIRST)
              </div>
              {OUT_JACKS.map((j) => {
                const isPending = pendingOut === j.id;
                const isUsed = patches.some((c) => c.from === j.id);
                return (
                  <div key={j.id} className="flex items-center justify-between gap-1.5">
                    <span className="font-studio-mono text-[8.5px] font-bold text-slate-200 truncate">
                      {j.label}
                    </span>
                    <button
                      ref={(el) => {
                        jackRefs.current[`out:${j.id}`] = el;
                      }}
                      type="button"
                      onClick={() => setPendingOut(isPending ? null : j.id)}
                      style={{ borderColor: isPending || isUsed ? j.color : undefined }}
                      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center cursor-pointer transition-transform ${
                        isPending
                          ? 'bg-amber-400/30 scale-115 shadow-[0_0_10px_rgba(245,158,11,0.7)]'
                          : isUsed
                            ? 'bg-white/15'
                            : 'bg-black border-slate-500 hover:border-white'
                      }`}
                      title={`Patch from ${j.label}`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-black border border-slate-400" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* IN Jacks */}
            <div className="space-y-1.5">
              <div className="font-studio-mono text-[8px] font-bold text-slate-400 text-center">
                IN (CLICK TO PATCH/UNPLUG)
              </div>
              {IN_JACKS.map((j) => {
                const connected = patches.find((c) => c.to === j.id);
                return (
                  <div key={j.id} className="flex items-center justify-between gap-1.5">
                    <button
                      ref={(el) => {
                        jackRefs.current[`in:${j.id}`] = el;
                      }}
                      type="button"
                      onClick={() => handleConnectIn(j.id)}
                      style={{ borderColor: connected ? connected.color : undefined }}
                      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center cursor-pointer transition-transform ${
                        pendingOut
                          ? 'border-emerald-400 bg-emerald-400/15 hover:scale-110'
                          : connected
                            ? 'bg-white/15'
                            : 'bg-black border-slate-500 hover:border-white'
                      }`}
                      title={
                        pendingOut
                          ? `Connect to ${j.label}`
                          : connected
                            ? `Unplug ${j.label}`
                            : j.label
                      }
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-black border border-slate-400" />
                    </button>
                    <span className="font-studio-mono text-[8.5px] font-bold text-slate-200 truncate text-right">
                      {j.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="font-studio-mono text-[8.5px] text-slate-400 text-center z-10">
            {pendingOut
              ? `Now click an IN jack to connect ${pendingOut.toUpperCase()}`
              : 'Click an OUT jack then an IN jack to patch • Click IN jack to unplug'}
          </div>

          {/* Draped SVG Bezier Patch Cables */}
          <svg className="pointer-events-none absolute inset-0 w-full h-full z-20">
            {cableLines.map((line) => {
              const mx = (line.x1 + line.x2) / 2;
              const sag = Math.max(24, Math.abs(line.y2 - line.y1) * 0.45 + 18);
              const cy = Math.max(line.y1, line.y2) + sag;
              return (
                <g key={line.id}>
                  <path
                    d={`M ${line.x1} ${line.y1} Q ${mx} ${cy} ${line.x2} ${line.y2}`}
                    fill="none"
                    stroke="rgba(0,0,0,0.55)"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <path
                    d={`M ${line.x1} ${line.y1} Q ${mx} ${cy} ${line.x2} ${line.y2}`}
                    fill="none"
                    stroke={line.color}
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
