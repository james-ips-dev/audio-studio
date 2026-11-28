/**
 * src/instruments/groovebox/components/synthModules/Jupiter8Panel.tsx
 *
 * Roland Jupiter-8 iconic orange, silver & charcoal faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { Jp8Wave, Jupiter8Params } from '../../audio/synthModules/Jupiter8Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const JP8_PRESETS: { name: string; patch: Partial<Jupiter8Params> }[] = [
  {
    name: 'JP-8 Warm Brass',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Range: 0,
      vco2Wave: 'sawtooth',
      vco2Semis: 0,
      vco2Detune: 14,
      vcoMix: 0.5,
      crossMod: 0,
      unisonSpread: 0.5,
      filterSlope: '24dB',
      cutoff: 1100,
      resonance: 0.28,
      env1Amt: 0.72,
      env1Attack: 0.035,
      env1Decay: 0.45,
      env1Sustain: 0.4,
      env2Attack: 0.025,
      env2Decay: 0.45,
      env2Sustain: 0.72,
      env2Release: 0.28,
    },
  },
  {
    name: '80s Lush Pad',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Range: 0,
      vco2Wave: 'square',
      vco2Semis: 0,
      vco2Detune: 18,
      vcoMix: 0.45,
      crossMod: 0,
      unisonSpread: 0.75,
      filterSlope: '12dB',
      cutoff: 2400,
      resonance: 0.2,
      env1Amt: 0.35,
      lfoToFilter: 0.14,
      env2Attack: 0.22,
      env2Decay: 0.9,
      env2Sustain: 0.82,
      env2Release: 0.75,
    },
  },
  {
    name: 'Cross-Mod Bell',
    patch: {
      vco1Wave: 'triangle',
      vco1Range: 12,
      vco2Wave: 'sawtooth',
      vco2Semis: 7,
      vco2Detune: 5,
      vcoMix: 0.25,
      crossMod: 0.65,
      unisonSpread: 0.25,
      filterSlope: '12dB',
      cutoff: 4800,
      resonance: 0.22,
      env2Attack: 0.003,
      env2Decay: 0.75,
      env2Sustain: 0.15,
      env2Release: 0.55,
    },
  },
  {
    name: 'Unison JP Bass',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Range: -12,
      vco2Wave: 'square',
      vco2Semis: 0,
      vco2Detune: 10,
      vcoMix: 0.5,
      crossMod: 0,
      unisonSpread: 0.65,
      filterSlope: '24dB',
      cutoff: 620,
      resonance: 0.35,
      env1Amt: 0.78,
      env1Attack: 0.004,
      env1Decay: 0.32,
      env1Sustain: 0.18,
      env2Attack: 0.003,
      env2Decay: 0.36,
      env2Sustain: 0.45,
      env2Release: 0.14,
    },
  },
];

export const Jupiter8Panel: React.FC<SynthModulePanelProps<Jupiter8Params>> = ({
  project,
  track,
  engine,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  const triggerChord = () => {
    const root = 60 + project.rootNote;
    for (const s of [0, 4, 7, 11]) {
      engine.triggerLiveNote(track.index, root + s, 0.78, 0.55);
    }
  };

  return (
    <div
      className={`h-full rounded-xl border border-orange-500/40 bg-gradient-to-b from-[#25262B] via-[#1A1B20] to-[#121317] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* Classic Jupiter-8 Orange/Blue/Silver Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-500/30 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5">
            <span className="h-3.5 w-1.5 bg-orange-500 rounded-sm" />
            <span className="h-3.5 w-1.5 bg-red-500 rounded-sm" />
            <span className="h-3.5 w-1.5 bg-sky-400 rounded-sm" />
          </div>
          <span className="font-studio-mono text-xs font-black tracking-wider text-white">
            JUPITER-8 <span className="text-orange-400 font-normal">// 8-VOICE ANALOG</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {JP8_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((p) => ({ ...p, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-orange-500/15 hover:bg-orange-500/30 border border-orange-400/35 font-studio-mono text-[9px] font-bold text-orange-100 cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              triggerChord();
            }}
            className="px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-400 font-studio-mono text-[9.5px] font-extrabold text-black cursor-pointer"
          >
            🎹 TEST CHORD
          </button>
        </div>
      </div>

      {/* 3-Column JP-8 Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. VCO-1, VCO-2 & Cross Mod */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between gap-1.5">
          <div className="font-studio-mono text-[9.5px] font-bold text-orange-300 border-b border-white/10 pb-1">
            VCO-1 &amp; VCO-2 + CROSS MOD
          </div>
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 font-studio-mono text-[9px]">
            <span className="text-white font-bold">VCO1:</span>
            <select
              aria-label="JP-8 VCO1 Wave"
              value={params.vco1Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, vco1Wave: e.target.value as Jp8Wave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-orange-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQR</option>
              <option value="triangle">TRI</option>
            </select>
            <span className="text-white font-bold ml-1">VCO2:</span>
            <select
              aria-label="JP-8 VCO2 Wave"
              value={params.vco2Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, vco2Wave: e.target.value as Jp8Wave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-sky-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQR</option>
              <option value="triangle">TRI</option>
            </select>
          </div>

          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-0.5">
            <RotaryKnob
              label="VCO MIX"
              size={isExpanded ? 'lg' : 'md'}
              value={params.vcoMix}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.5}
              accentColor="#F97316"
              formatValue={(v) => `${Math.round((1 - v) * 100)}/${Math.round(v * 100)}`}
              onChange={(vcoMix) => onUpdateParams((p) => ({ ...p, vcoMix }))}
            />
            <RotaryKnob
              label="CROSS MOD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.crossMod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              accentColor="#EF4444"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(crossMod) => {
                onUpdateParams((p) => ({ ...p, crossMod }));
                if (pLockLatch) onWriteStepPLock('fmDirt', crossMod);
              }}
            />
            <RotaryKnob
              label="UNISON"
              size={isExpanded ? 'lg' : 'md'}
              value={params.unisonSpread}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.45}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(unisonSpread) => onUpdateParams((p) => ({ ...p, unisonSpread }))}
            />
            <RotaryKnob
              label="VCO2 DET"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.vco2Detune}
              min={-50}
              max={50}
              step={1}
              defaultValue={12}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}c`}
              onChange={(vco2Detune) => onUpdateParams((p) => ({ ...p, vco2Detune }))}
            />
          </div>
        </div>

        {/* 2. HPF & 12dB/24dB VCF */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-sky-300">
              HPF &amp; IR3109 VCF
            </span>
            <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
              {(['12dB', '24dB'] as const).map((slope) => (
                <button
                  key={slope}
                  type="button"
                  onClick={() => onUpdateParams((p) => ({ ...p, filterSlope: slope }))}
                  className={`px-1.5 py-0.5 cursor-pointer ${
                    params.filterSlope === slope
                      ? 'bg-orange-500 text-black'
                      : 'bg-black/45 text-slate-300'
                  }`}
                >
                  {slope}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="CUTOFF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.cutoff}
              min={40}
              max={16000}
              step={10}
              defaultValue={2200}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v)}Hz`}
              onChange={(cutoff) => {
                onUpdateParams((p) => ({ ...p, cutoff }));
                if (pLockLatch) onWriteStepPLock('cutoff', cutoff);
              }}
            />
            <RotaryKnob
              label="RES"
              size={isExpanded ? 'lg' : 'md'}
              value={params.resonance}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.25}
              accentColor="#22D3EE"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(resonance) => {
                onUpdateParams((p) => ({ ...p, resonance }));
                if (pLockLatch) onWriteStepPLock('resonance', 0.5 + resonance * 14);
              }}
            />
            <RotaryKnob
              label="ENV-1"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.env1Amt}
              min={-1}
              max={1}
              step={0.01}
              defaultValue={0.55}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
              onChange={(env1Amt) => onUpdateParams((p) => ({ ...p, env1Amt }))}
            />
            <RotaryKnob
              label="HPF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.hpfCutoff}
              min={20}
              max={1200}
              step={5}
              defaultValue={40}
              accentColor="#CBD5E1"
              formatValue={(v) => `${Math.round(v)}Hz`}
              onChange={(hpfCutoff) => onUpdateParams((p) => ({ ...p, hpfCutoff }))}
            />
            <RotaryKnob
              label="LFO -> VCF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.lfoToFilter}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.06}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(lfoToFilter) => onUpdateParams((p) => ({ ...p, lfoToFilter }))}
            />
            <RotaryKnob
              label="LFO RATE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.lfoRate}
              min={0.2}
              max={16}
              step={0.1}
              defaultValue={2.2}
              accentColor="#A78BFA"
              formatValue={(v) => `${v.toFixed(1)}Hz`}
              onChange={(lfoRate) => onUpdateParams((p) => ({ ...p, lfoRate }))}
            />
          </div>
        </div>

        {/* 3. ENV-1 & ENV-2 */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-emerald-300 border-b border-white/10 pb-1">
            ENV-1 (FILTER) &amp; ENV-2 (VCA)
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="E2 ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env2Attack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.02}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(env2Attack) => onUpdateParams((p) => ({ ...p, env2Attack }))}
            />
            <RotaryKnob
              label="E2 DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env2Decay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.55}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(env2Decay) => {
                onUpdateParams((p) => ({ ...p, env2Decay }));
                if (pLockLatch) onWriteStepPLock('ampDecay', env2Decay);
              }}
            />
            <RotaryKnob
              label="E2 SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env2Sustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.72}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(env2Sustain) => onUpdateParams((p) => ({ ...p, env2Sustain }))}
            />
            <RotaryKnob
              label="E2 REL"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env2Release}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.48}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(env2Release) => onUpdateParams((p) => ({ ...p, env2Release }))}
            />
            <RotaryKnob
              label="E1 ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env1Attack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.025}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(env1Attack) => onUpdateParams((p) => ({ ...p, env1Attack }))}
            />
            <RotaryKnob
              label="E1 DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env1Decay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.65}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(env1Decay) => onUpdateParams((p) => ({ ...p, env1Decay }))}
            />
            <RotaryKnob
              label="E1 SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env1Sustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.45}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(env1Sustain) => onUpdateParams((p) => ({ ...p, env1Sustain }))}
            />
            <RotaryKnob
              label="E1 REL"
              size={isExpanded ? 'lg' : 'md'}
              value={params.env1Release}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.45}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(env1Release) => onUpdateParams((p) => ({ ...p, env1Release }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
