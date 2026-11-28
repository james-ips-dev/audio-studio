/**
 * src/instruments/groovebox/components/synthModules/Sh101Panel.tsx
 *
 * Roland SH-101 Monosynth faceplate UI for Groovebox (with Grey / Red / Blue chassis toggle).
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { Sh101Params } from '../../audio/synthModules/Sh101Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const SH101_PRESETS: { name: string; patch: Partial<Sh101Params> }[] = [
  {
    name: 'Electro Bass',
    patch: {
      pulseLevel: 0.55,
      sawLevel: 0.75,
      subLevel: 0.7,
      subOctave: -1,
      cutoff: 680,
      resonance: 0.42,
      envMod: 0.72,
      attack: 0.003,
      decay: 0.28,
      sustain: 0.32,
      release: 0.12,
    },
  },
  {
    name: 'Liquid Lead',
    patch: {
      pulseLevel: 0.75,
      sawLevel: 0.45,
      subLevel: 0.2,
      cutoff: 1200,
      resonance: 0.62,
      envMod: 0.65,
      filterMod: 0.18,
      lfoRate: 5.2,
      attack: 0.01,
      decay: 0.45,
      sustain: 0.65,
      release: 0.25,
      portamentoMs: 65,
    },
  },
  {
    name: 'Sub -2 Oct',
    patch: {
      pulseLevel: 0.15,
      sawLevel: 0.4,
      subLevel: 0.95,
      subOctave: -2,
      cutoff: 420,
      resonance: 0.25,
      envMod: 0.45,
      attack: 0.004,
      decay: 0.35,
      sustain: 0.55,
      release: 0.15,
    },
  },
  {
    name: 'Acid Pluck',
    patch: {
      pulseLevel: 0.25,
      sawLevel: 0.9,
      subLevel: 0.45,
      cutoff: 320,
      resonance: 0.78,
      envMod: 0.88,
      attack: 0.002,
      decay: 0.22,
      sustain: 0.1,
      release: 0.1,
    },
  },
];

const CHASSIS_STYLES: Record<
  Sh101Params['chassisColor'],
  { border: string; bg: string; badge: string; accent: string }
> = {
  grey: {
    border: 'border-slate-400/35',
    bg: 'from-[#2D313A] via-[#20242C] to-[#161920]',
    badge: 'bg-slate-200 text-slate-900',
    accent: '#38BDF8',
  },
  red: {
    border: 'border-red-500/45',
    bg: 'from-[#42181D] via-[#2B1317] to-[#1A0D10]',
    badge: 'bg-red-500 text-white',
    accent: '#F87171',
  },
  blue: {
    border: 'border-sky-500/45',
    bg: 'from-[#172B44] via-[#132033] to-[#0D1522]',
    badge: 'bg-sky-400 text-slate-950',
    accent: '#38BDF8',
  },
};

export const Sh101Panel: React.FC<SynthModulePanelProps<Sh101Params>> = ({
  track,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  const theme = CHASSIS_STYLES[params.chassisColor ?? 'grey'];

  return (
    <div
      className={`h-full rounded-xl border ${theme.border} bg-gradient-to-b ${theme.bg} flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* SH-101 Header + Chassis Color Switcher + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded font-studio-mono text-[11px] font-black tracking-wider ${theme.badge}`}>
            SH-101
          </span>
          <span className="font-studio-mono text-xs font-bold text-white">
            MONOSYNTH
          </span>
          {/* Grey / Red / Blue chassis swatches */}
          <div className="flex items-center gap-1 ml-1 bg-black/40 px-1.5 py-0.5 rounded border border-white/10">
            {(['grey', 'red', 'blue'] as const).map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => onUpdateParams((prev) => ({ ...prev, chassisColor: col }))}
                className={`w-3 h-3 rounded-full border cursor-pointer ${
                  params.chassisColor === col ? 'border-white scale-110' : 'border-white/30 opacity-60'
                } ${col === 'grey' ? 'bg-slate-400' : col === 'red' ? 'bg-red-500' : 'bg-sky-500'}`}
                title={`SH-101 ${col.toUpperCase()} Chassis`}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {SH101_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((prev) => ({ ...prev, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 border border-white/15 font-studio-mono text-[9px] font-bold text-white cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Classic SH-101 Sections: MODULATOR | SOURCE MIXER | VCF | VCA & ADSR */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* Source Mixer */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-slate-300">
              SOURCE MIXER
            </span>
            <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
              <button
                type="button"
                onClick={() => onUpdateParams((prev) => ({ ...prev, subOctave: -1 }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.subOctave === -1 ? 'bg-sky-400 text-black' : 'bg-black/40 text-slate-300'
                }`}
              >
                -1 OCT
              </button>
              <button
                type="button"
                onClick={() => onUpdateParams((prev) => ({ ...prev, subOctave: -2 }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.subOctave === -2 ? 'bg-sky-400 text-black' : 'bg-black/40 text-slate-300'
                }`}
              >
                -2 OCT
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="PULSE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.pulseLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.55}
              accentColor={theme.accent}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(pulseLevel) => onUpdateParams((prev) => ({ ...prev, pulseLevel }))}
            />
            <RotaryKnob
              label="SAW"
              size={isExpanded ? 'lg' : 'md'}
              value={params.sawLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.75}
              accentColor={theme.accent}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(sawLevel) => onUpdateParams((prev) => ({ ...prev, sawLevel }))}
            />
            <RotaryKnob
              label="SUB"
              size={isExpanded ? 'lg' : 'md'}
              value={params.subLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.65}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(subLevel) => onUpdateParams((prev) => ({ ...prev, subLevel }))}
            />
            <RotaryKnob
              label="NOISE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.noiseLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.05}
              accentColor="#CBD5E1"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(noiseLevel) => onUpdateParams((prev) => ({ ...prev, noiseLevel }))}
            />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 font-studio-mono text-[10px] text-slate-300">
            <span>GLIDE: {Math.round(params.portamentoMs)}ms</span>
            <input
              type="range"
              aria-label="SH-101 Glide Time"
              min={0}
              max={350}
              step={5}
              value={params.portamentoMs}
              onChange={(e) =>
                onUpdateParams((prev) => ({ ...prev, portamentoMs: Number(e.target.value) }))
              }
              className="w-36 h-3.5 appearance-none rounded-full bg-white/15 border border-white/20 accent-sky-400 cursor-pointer studio-thick-slider"
            />
          </div>
        </div>

        {/* VCF + Modulator */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-slate-300">
              24dB VCF &amp; MODULATOR
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateParams((prev) => ({
                  ...prev,
                  lfoWave: prev.lfoWave === 'triangle' ? 'square' : 'triangle',
                }))
              }
              className="px-1.5 py-0.5 rounded bg-white/10 font-studio-mono text-[8.5px] font-bold text-sky-300 cursor-pointer"
            >
              LFO: {params.lfoWave.toUpperCase()}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="CUTOFF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.cutoff}
              min={40}
              max={16000}
              step={10}
              defaultValue={950}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v)}Hz`}
              onChange={(cutoff) => {
                onUpdateParams((prev) => ({ ...prev, cutoff }));
                if (pLockLatch) onWriteStepPLock('cutoff', cutoff);
              }}
            />
            <RotaryKnob
              label="RESONANCE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.resonance}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.35}
              accentColor="#22D3EE"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(resonance) => {
                onUpdateParams((prev) => ({ ...prev, resonance }));
                if (pLockLatch) onWriteStepPLock('resonance', 0.5 + resonance * 14);
              }}
            />
            <RotaryKnob
              label="ENV MOD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.envMod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.62}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(envMod) => {
                onUpdateParams((prev) => ({ ...prev, envMod }));
                if (pLockLatch) onWriteStepPLock('fmDirt', envMod);
              }}
            />
            <RotaryKnob
              label="KEY FOLLOW"
              size={isExpanded ? 'lg' : 'md'}
              value={params.keyFollow}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.35}
              accentColor="#CBD5E1"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(keyFollow) => onUpdateParams((prev) => ({ ...prev, keyFollow }))}
            />
            <RotaryKnob
              label="LFO -> VCF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterMod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.08}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(filterMod) => onUpdateParams((prev) => ({ ...prev, filterMod }))}
            />
            <RotaryKnob
              label="LFO RATE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.lfoRate}
              min={0.2}
              max={18}
              step={0.1}
              defaultValue={4.5}
              accentColor="#A78BFA"
              formatValue={(v) => `${v.toFixed(1)}Hz`}
              onChange={(lfoRate) => onUpdateParams((prev) => ({ ...prev, lfoRate }))}
            />
          </div>
        </div>

        {/* VCA + ADSR */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-slate-300">
              VCA &amp; ADSR ENVELOPE
            </span>
            <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
              <button
                type="button"
                onClick={() => onUpdateParams((prev) => ({ ...prev, vcaMode: 'env' }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.vcaMode === 'env' ? 'bg-emerald-400 text-black' : 'bg-black/40 text-slate-300'
                }`}
              >
                ENV
              </button>
              <button
                type="button"
                onClick={() => onUpdateParams((prev) => ({ ...prev, vcaMode: 'gate' }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.vcaMode === 'gate' ? 'bg-emerald-400 text-black' : 'bg-black/40 text-slate-300'
                }`}
              >
                GATE
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="ATTACK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.attack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.004}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(attack) => onUpdateParams((prev) => ({ ...prev, attack }))}
            />
            <RotaryKnob
              label="DECAY"
              size={isExpanded ? 'lg' : 'md'}
              value={params.decay}
              min={0.03}
              max={2.0}
              step={0.01}
              defaultValue={0.34}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(decay) => {
                onUpdateParams((prev) => ({ ...prev, decay }));
                if (pLockLatch) onWriteStepPLock('ampDecay', decay);
              }}
            />
            <RotaryKnob
              label="SUSTAIN"
              size={isExpanded ? 'lg' : 'md'}
              value={params.sustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.45}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(sustain) => onUpdateParams((prev) => ({ ...prev, sustain }))}
            />
            <RotaryKnob
              label="RELEASE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.release}
              min={0.02}
              max={1.8}
              step={0.01}
              defaultValue={0.16}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(release) => onUpdateParams((prev) => ({ ...prev, release }))}
            />
          </div>
          <div className="flex justify-end pt-1 border-t border-white/10">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onAuditionHit(track.index);
              }}
              style={{ backgroundColor: theme.accent }}
              className="px-3 py-1 rounded font-studio-mono text-[9.5px] font-extrabold text-black cursor-pointer"
            >
              🔊 AUDITION SH-101
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
