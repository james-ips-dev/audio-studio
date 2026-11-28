/**
 * src/instruments/groovebox/components/synthModules/ArpOdysseyPanel.tsx
 *
 * ARP Odyssey Rev 3 / Rev 1 / Rev 2 faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type {
  ArpFilterRev,
  ArpOdysseyParams,
  ArpSkin,
} from '../../audio/synthModules/ArpOdysseyModule';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const ARP_PRESETS: { name: string; patch: Partial<ArpOdysseyParams> }[] = [
  {
    name: 'Herbie Funk Lead',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Octave: 0,
      vco1Level: 0.88,
      vco2Wave: 'square',
      vco2Semis: 0,
      vco2Fine: 12,
      vco2Level: 0.72,
      ringModLevel: 0,
      filterRev: 'mk2',
      cutoff: 1100,
      resonance: 0.52,
      adsrToFilter: 0.78,
      portamentoMs: 45,
    },
  },
  {
    name: 'Ring Mod Sci-Fi',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Octave: 0,
      vco1Level: 0.3,
      vco2Wave: 'square',
      vco2Semis: 7,
      vco2Fine: 25,
      vco2Level: 0.25,
      ringModLevel: 0.92,
      filterRev: 'mk3',
      cutoff: 2400,
      resonance: 0.45,
      adsrToFilter: 0.55,
    },
  },
  {
    name: 'Odyssey Sub Bass',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Octave: -1,
      vco1Level: 0.9,
      vco2Wave: 'square',
      vco2Semis: -12,
      vco2Fine: 6,
      vco2Level: 0.75,
      ringModLevel: 0,
      filterRev: 'mk2',
      cutoff: 520,
      resonance: 0.35,
      adsrToFilter: 0.72,
      adsrDecay: 0.32,
      adsrSustain: 0.42,
    },
  },
  {
    name: 'MkI Crisp Synth',
    patch: {
      vco1Wave: 'sawtooth',
      vco1Octave: 1,
      vco1Level: 0.85,
      vco2Wave: 'sawtooth',
      vco2Semis: 0,
      vco2Fine: -10,
      vco2Level: 0.8,
      ringModLevel: 0.12,
      filterRev: 'mk1',
      cutoff: 1900,
      resonance: 0.48,
      adsrToFilter: 0.65,
    },
  },
];

const SKIN_STYLES: Record<ArpSkin, { border: string; bg: string; badge: string }> = {
  rev3: {
    border: 'border-orange-500/45',
    bg: 'from-[#1B1918] via-[#131212] to-[#0B0B0C]',
    badge: 'bg-orange-500 text-black',
  },
  rev1: {
    border: 'border-stone-300/45',
    bg: 'from-[#2D2E32] via-[#222327] to-[#17181B]',
    badge: 'bg-stone-100 text-stone-950',
  },
  rev2: {
    border: 'border-amber-400/45',
    bg: 'from-[#241F16] via-[#181510] to-[#100E0B]',
    badge: 'bg-amber-400 text-black',
  },
};

export const ArpOdysseyPanel: React.FC<SynthModulePanelProps<ArpOdysseyParams>> = ({
  track,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  const skin = SKIN_STYLES[params.skin ?? 'rev3'];

  return (
    <div
      className={`h-full rounded-xl border ${skin.border} bg-gradient-to-b ${skin.bg} flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* Header + Skin Switch + Filter Rev + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded font-studio-mono text-[11px] font-black tracking-wider ${skin.badge}`}>
            ARP ODYSSEY
          </span>
          {/* Rev3 / Rev1 / Rev2 swatches */}
          <div className="flex items-center gap-1 bg-black/45 px-1.5 py-0.5 rounded border border-white/10">
            {(['rev3', 'rev1', 'rev2'] as ArpSkin[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onUpdateParams((p) => ({ ...p, skin: s }))}
                className={`w-3 h-3 rounded-full border cursor-pointer ${
                  params.skin === s ? 'border-white scale-110' : 'border-white/30 opacity-60'
                } ${s === 'rev3' ? 'bg-orange-500' : s === 'rev1' ? 'bg-stone-200' : 'bg-amber-400'}`}
                title={`ARP Odyssey ${s.toUpperCase()} Faceplate`}
              />
            ))}
          </div>
          {/* Filter Rev Switch */}
          <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
            {(['mk1', 'mk2', 'mk3'] as ArpFilterRev[]).map((rev) => (
              <button
                key={rev}
                type="button"
                onClick={() => onUpdateParams((p) => ({ ...p, filterRev: rev }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.filterRev === rev
                    ? 'bg-orange-500 text-black'
                    : 'bg-black/45 text-slate-300'
                }`}
              >
                {rev.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ARP_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((p) => ({ ...p, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-white/10 hover:bg-orange-500/25 border border-white/15 font-studio-mono text-[9px] font-bold text-white cursor-pointer"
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
            className="px-3 py-1 rounded bg-orange-500 hover:bg-orange-400 font-studio-mono text-[10px] font-extrabold text-black cursor-pointer"
          >
            🔊 AUDITION
          </button>
        </div>
      </div>

      {/* 3-Column ARP Odyssey Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. VCOs & Ring Mod */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between border-b border-white/10 pb-1 font-studio-mono text-[9.5px] font-bold text-orange-300">
            <span>VCO 1 &amp; 2 + RING MOD</span>
            <select
              aria-label="ARP VCO1 Octave"
              value={params.vco1Octave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, vco1Octave: Number(e.target.value) as -1 | 0 | 1 }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-amber-300 text-[9px] cursor-pointer"
            >
              <option value={-1}>-1 OCT</option>
              <option value={0}>0 OCT</option>
              <option value={1}>+1 OCT</option>
            </select>
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-0.5">
            <RotaryKnob
              label="VCO 1"
              size={isExpanded ? 'lg' : 'md'}
              value={params.vco1Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.85}
              accentColor="#F97316"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(vco1Level) => onUpdateParams((p) => ({ ...p, vco1Level }))}
            />
            <RotaryKnob
              label="VCO 2"
              size={isExpanded ? 'lg' : 'md'}
              value={params.vco2Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.72}
              accentColor="#F97316"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(vco2Level) => onUpdateParams((p) => ({ ...p, vco2Level }))}
            />
            <RotaryKnob
              label="RING MOD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ringModLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              accentColor="#EF4444"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(ringModLevel) => onUpdateParams((p) => ({ ...p, ringModLevel }))}
            />
            <RotaryKnob
              label="NOISE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.noiseLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.04}
              accentColor="#CBD5E1"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(noiseLevel) => onUpdateParams((p) => ({ ...p, noiseLevel }))}
            />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 font-studio-mono text-[9.5px] text-slate-300">
            <span>GLIDE: {Math.round(params.portamentoMs)}ms</span>
            <input
              type="range"
              aria-label="ARP Odyssey Glide"
              min={0}
              max={350}
              step={5}
              value={params.portamentoMs}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, portamentoMs: Number(e.target.value) }))
              }
              className="w-36 h-3.5 appearance-none rounded-full bg-white/15 border border-white/20 accent-orange-400 cursor-pointer studio-thick-slider"
            />
          </div>
        </div>

        {/* 2. HPF, VCF & LFO */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-sky-300 border-b border-white/10 pb-1">
            HPF, VCF ({params.filterRev.toUpperCase()}) &amp; LFO
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="VCF FREQ"
              size={isExpanded ? 'lg' : 'md'}
              value={params.cutoff}
              min={40}
              max={16000}
              step={10}
              defaultValue={1200}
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
              defaultValue={0.42}
              accentColor="#22D3EE"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(resonance) => {
                onUpdateParams((p) => ({ ...p, resonance }));
                if (pLockLatch) onWriteStepPLock('resonance', 0.5 + resonance * 14);
              }}
            />
            <RotaryKnob
              label="ADSR->VCF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.adsrToFilter}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.68}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(adsrToFilter) => {
                onUpdateParams((p) => ({ ...p, adsrToFilter }));
                if (pLockLatch) onWriteStepPLock('fmDirt', adsrToFilter);
              }}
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
              label="LFO->VCF"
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
              max={18}
              step={0.1}
              defaultValue={4.2}
              accentColor="#A78BFA"
              formatValue={(v) => `${v.toFixed(1)}Hz`}
              onChange={(lfoRate) => onUpdateParams((p) => ({ ...p, lfoRate }))}
            />
          </div>
        </div>

        {/* 3. ADSR & VCO2 Tuning */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-emerald-300 border-b border-white/10 pb-1">
            ADSR ENVELOPE &amp; VCO-2 PITCH
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="ATTACK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.adsrAttack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.004}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(adsrAttack) => onUpdateParams((p) => ({ ...p, adsrAttack }))}
            />
            <RotaryKnob
              label="DECAY"
              size={isExpanded ? 'lg' : 'md'}
              value={params.adsrDecay}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.38}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(adsrDecay) => {
                onUpdateParams((p) => ({ ...p, adsrDecay }));
                if (pLockLatch) onWriteStepPLock('ampDecay', adsrDecay);
              }}
            />
            <RotaryKnob
              label="SUSTAIN"
              size={isExpanded ? 'lg' : 'md'}
              value={params.adsrSustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.55}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(adsrSustain) => onUpdateParams((p) => ({ ...p, adsrSustain }))}
            />
            <RotaryKnob
              label="RELEASE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.adsrRelease}
              min={0.02}
              max={1.8}
              step={0.01}
              defaultValue={0.2}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(adsrRelease) => onUpdateParams((p) => ({ ...p, adsrRelease }))}
            />
            <RotaryKnob
              label="VCO2 SEMI"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.vco2Semis}
              min={-12}
              max={12}
              step={1}
              defaultValue={0}
              accentColor="#F97316"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}st`}
              onChange={(vco2Semis) => onUpdateParams((p) => ({ ...p, vco2Semis }))}
            />
            <RotaryKnob
              label="VCO2 FINE"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.vco2Fine}
              min={-50}
              max={50}
              step={1}
              defaultValue={10}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}c`}
              onChange={(vco2Fine) => onUpdateParams((p) => ({ ...p, vco2Fine }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
