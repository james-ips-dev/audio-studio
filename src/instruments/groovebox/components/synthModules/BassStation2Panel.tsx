/**
 * src/instruments/groovebox/components/synthModules/BassStation2Panel.tsx
 *
 * Novation Bass Station II matte charcoal & electric-blue faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type {
  BassStation2Params,
  Bs2Wave,
} from '../../audio/synthModules/BassStation2Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const BS2_WAVES: { val: Bs2Wave; label: string }[] = [
  { val: 'sine', label: 'SIN' },
  { val: 'triangle', label: 'TRI' },
  { val: 'sawtooth', label: 'SAW' },
  { val: 'square', label: 'SQR' },
];

const BS2_PRESETS: { name: string; patch: Partial<BassStation2Params> }[] = [
  {
    name: 'BSII Sub Bass',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: -1,
      osc1Level: 0.85,
      osc2Wave: 'square',
      osc2Semis: 0,
      osc2Fine: 8,
      osc2Level: 0.65,
      subWave: 'sine',
      subOctave: -1,
      subLevel: 0.85,
      oscFilterMod: 0.05,
      filterMode: 'classic',
      filterSlope: '24dB',
      cutoff: 640,
      resonance: 0.35,
      filterEnvDepth: 0.65,
      overdrive: 0.25,
      distortion: 0.1,
      lfoToFilter: 0.04,
      glideMs: 20,
    },
  },
  {
    name: 'Acid Station',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: -1,
      osc1Level: 0.9,
      osc2Level: 0.1,
      subLevel: 0.35,
      oscFilterMod: 0.0,
      filterMode: 'acid',
      filterSlope: '24dB',
      cutoff: 320,
      resonance: 0.82,
      filterEnvDepth: 0.88,
      overdrive: 0.45,
      distortion: 0.38,
      lfoToFilter: 0.0,
      modDecay: 0.26,
      modSustain: 0.08,
      glideMs: 25,
    },
  },
  {
    name: 'Filthy Growl',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: -1,
      osc1Level: 0.9,
      osc2Wave: 'square',
      osc2Semis: -12,
      osc2Fine: 15,
      osc2Level: 0.8,
      subLevel: 0.6,
      oscFilterMod: 0.42,
      filterMode: 'classic',
      filterSlope: '24dB',
      cutoff: 920,
      resonance: 0.68,
      filterEnvDepth: 0.55,
      overdrive: 0.65,
      distortion: 0.65,
      lfoRate: 6.5,
      lfoToFilter: 0.32,
      glideMs: 15,
    },
  },
  {
    name: 'Sync Lead',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: 0,
      osc1Level: 0.85,
      osc2Wave: 'sawtooth',
      osc2Semis: 7,
      osc2Fine: 6,
      osc2Level: 0.75,
      subLevel: 0.25,
      oscFilterMod: 0.0,
      filterMode: 'classic',
      filterSlope: '12dB',
      cutoff: 2200,
      resonance: 0.35,
      filterEnvDepth: 0.45,
      overdrive: 0.2,
      distortion: 0.12,
      lfoToFilter: 0.04,
      glideMs: 45,
    },
  },
];

export const BassStation2Panel: React.FC<SynthModulePanelProps<BassStation2Params>> = ({
  track,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  return (
    <div
      className={`h-full rounded-xl border border-sky-500/35 bg-gradient-to-b from-[#171C26] via-[#12161E] to-[#0D1016] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* Novation Header + Filter Mode/Slope + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/25 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-sky-500 text-black font-studio-mono text-[11px] font-black tracking-wider">
            BASS STATION II
          </span>
          <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[9px] font-bold">
            <button
              type="button"
              onClick={() => onUpdateParams((p) => ({ ...p, filterMode: 'classic' }))}
              className={`px-2 py-0.5 cursor-pointer ${
                params.filterMode === 'classic'
                  ? 'bg-sky-400 text-black'
                  : 'bg-black/45 text-slate-300'
              }`}
            >
              CLASSIC
            </button>
            <button
              type="button"
              onClick={() => onUpdateParams((p) => ({ ...p, filterMode: 'acid' }))}
              className={`px-2 py-0.5 cursor-pointer ${
                params.filterMode === 'acid'
                  ? 'bg-emerald-400 text-black'
                  : 'bg-black/45 text-slate-300'
              }`}
            >
              ACID
            </button>
          </div>
          <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[9px] font-bold">
            {(['12dB', '24dB'] as const).map((slope) => (
              <button
                key={slope}
                type="button"
                onClick={() => onUpdateParams((p) => ({ ...p, filterSlope: slope }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.filterSlope === slope
                    ? 'bg-sky-400 text-black'
                    : 'bg-black/45 text-slate-300'
                }`}
              >
                {slope}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {BS2_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((p) => ({ ...p, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/30 border border-sky-500/35 font-studio-mono text-[9px] font-bold text-sky-100 cursor-pointer"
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
            className="px-3 py-1 rounded bg-sky-500 hover:bg-sky-400 font-studio-mono text-[10px] font-extrabold text-black cursor-pointer"
          >
            🔊 AUDITION
          </button>
        </div>
      </div>

      {/* 3-Column BSII Layout: OSCILLATORS | FILTER & EFFECTS | ENVELOPES & LFO */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. Oscillators & Mixer */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between gap-1.5">
          <div className="font-studio-mono text-[9.5px] font-bold text-sky-300 border-b border-white/10 pb-1">
            OSCILLATORS &amp; SUB
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-white">OSC 1</span>
            <select
              aria-label="OSC 1 Wave"
              value={params.osc1Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, osc1Wave: e.target.value as Bs2Wave }))
              }
              className="bg-black/60 rounded border border-white/15 px-1.5 py-0.5 font-studio-mono text-[9px] text-sky-300 font-bold cursor-pointer"
            >
              {BS2_WAVES.map((w) => (
                <option key={w.val} value={w.val} className="bg-[#12151E]">
                  {w.label}
                </option>
              ))}
            </select>
            <select
              aria-label="OSC 1 Octave"
              value={params.osc1Octave}
              onChange={(e) =>
                onUpdateParams((p) => ({
                  ...p,
                  osc1Octave: Number(e.target.value) as -1 | 0 | 1 | 2,
                }))
              }
              className="bg-black/60 rounded border border-white/15 px-1.5 py-0.5 font-studio-mono text-[9px] text-amber-300 font-bold cursor-pointer"
            >
              <option value={-1} className="bg-[#12151E]">16&apos; (-1 OCT)</option>
              <option value={0} className="bg-[#12151E]">8&apos; (0 OCT)</option>
              <option value={1} className="bg-[#12151E]">4&apos; (+1 OCT)</option>
              <option value={2} className="bg-[#12151E]">2&apos; (+2 OCT)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-white">OSC 2</span>
            <select
              aria-label="OSC 2 Wave"
              value={params.osc2Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, osc2Wave: e.target.value as Bs2Wave }))
              }
              className="bg-black/60 rounded border border-white/15 px-1.5 py-0.5 font-studio-mono text-[9px] text-sky-300 font-bold cursor-pointer"
            >
              {BS2_WAVES.map((w) => (
                <option key={w.val} value={w.val} className="bg-[#12151E]">
                  {w.label}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 font-studio-mono text-[9px] text-slate-300">
              <span>{params.osc2Semis >= 0 ? `+${params.osc2Semis}` : params.osc2Semis}st</span>
              <input
                type="range"
                aria-label="OSC 2 Semitones"
                min={-12}
                max={12}
                step={1}
                value={params.osc2Semis}
                onChange={(e) =>
                  onUpdateParams((p) => ({ ...p, osc2Semis: Number(e.target.value) }))
                }
                className="w-20 h-3 appearance-none rounded-full bg-white/15 border border-white/20 accent-sky-400 cursor-pointer studio-thick-slider"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-0.5">
            <RotaryKnob
              label="OSC 1"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc1Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.85}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc1Level) => onUpdateParams((p) => ({ ...p, osc1Level }))}
            />
            <RotaryKnob
              label="OSC 2"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc2Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.68}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc2Level) => onUpdateParams((p) => ({ ...p, osc2Level }))}
            />
            <RotaryKnob
              label="SUB"
              size={isExpanded ? 'lg' : 'md'}
              value={params.subLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.72}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(subLevel) => onUpdateParams((p) => ({ ...p, subLevel }))}
            />
            <RotaryKnob
              label="OSC->FILT"
              size={isExpanded ? 'lg' : 'md'}
              value={params.oscFilterMod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.08}
              accentColor="#F43F5E"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(oscFilterMod) => {
                onUpdateParams((p) => ({ ...p, oscFilterMod }));
                if (pLockLatch) onWriteStepPLock('fmDirt', oscFilterMod);
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 font-studio-mono text-[9.5px] text-slate-300">
            <span>GLIDE: {Math.round(params.glideMs)}ms</span>
            <input
              type="range"
              aria-label="Bass Station II Glide"
              min={0}
              max={350}
              step={5}
              value={params.glideMs}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, glideMs: Number(e.target.value) }))
              }
              className="w-36 h-3.5 appearance-none rounded-full bg-white/15 border border-white/20 accent-sky-400 cursor-pointer studio-thick-slider"
            />
          </div>
        </div>

        {/* 2. Filter & Effects (Overdrive / Distortion / LFO) */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-sky-300 border-b border-white/10 pb-1">
            FILTER, OVERDRIVE &amp; DISTORTION
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="FREQUENCY"
              size={isExpanded ? 'lg' : 'md'}
              value={params.cutoff}
              min={40}
              max={16000}
              step={10}
              defaultValue={820}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v)}Hz`}
              onChange={(cutoff) => {
                onUpdateParams((p) => ({ ...p, cutoff }));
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
              defaultValue={0.42}
              accentColor="#22D3EE"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(resonance) => {
                onUpdateParams((p) => ({ ...p, resonance }));
                if (pLockLatch) onWriteStepPLock('resonance', 0.5 + resonance * 14);
              }}
            />
            <RotaryKnob
              label="MOD ENV"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.filterEnvDepth}
              min={-1}
              max={1}
              step={0.01}
              defaultValue={0.65}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
              onChange={(filterEnvDepth) => onUpdateParams((p) => ({ ...p, filterEnvDepth }))}
            />
            <RotaryKnob
              label="OVERDRIVE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.overdrive}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.22}
              accentColor="#F97316"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(overdrive) => onUpdateParams((p) => ({ ...p, overdrive }))}
            />
            <RotaryKnob
              label="DISTORTION"
              size={isExpanded ? 'lg' : 'md'}
              value={params.distortion}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.15}
              accentColor="#EF4444"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(distortion) => onUpdateParams((p) => ({ ...p, distortion }))}
            />
            <RotaryKnob
              label="LFO -> FILT"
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
          </div>
        </div>

        {/* 3. Amp & Mod Envelopes */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-sky-300 border-b border-white/10 pb-1">
            AMP &amp; MOD ENVELOPES
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="AMP ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampAttack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.003}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampAttack) => onUpdateParams((p) => ({ ...p, ampAttack }))}
            />
            <RotaryKnob
              label="AMP DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampDecay}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.36}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampDecay) => {
                onUpdateParams((p) => ({ ...p, ampDecay }));
                if (pLockLatch) onWriteStepPLock('ampDecay', ampDecay);
              }}
            />
            <RotaryKnob
              label="AMP SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampSustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.52}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(ampSustain) => onUpdateParams((p) => ({ ...p, ampSustain }))}
            />
            <RotaryKnob
              label="AMP REL"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampRelease}
              min={0.02}
              max={1.8}
              step={0.01}
              defaultValue={0.14}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampRelease) => onUpdateParams((p) => ({ ...p, ampRelease }))}
            />
            <RotaryKnob
              label="MOD ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.modAttack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.005}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(modAttack) => onUpdateParams((p) => ({ ...p, modAttack }))}
            />
            <RotaryKnob
              label="MOD DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.modDecay}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.32}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(modDecay) => onUpdateParams((p) => ({ ...p, modDecay }))}
            />
            <RotaryKnob
              label="MOD SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.modSustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.22}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(modSustain) => onUpdateParams((p) => ({ ...p, modSustain }))}
            />
            <RotaryKnob
              label="LFO RATE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.lfoRate}
              min={0.2}
              max={20}
              step={0.1}
              defaultValue={3.5}
              accentColor="#A78BFA"
              formatValue={(v) => `${v.toFixed(1)}Hz`}
              onChange={(lfoRate) => onUpdateParams((p) => ({ ...p, lfoRate }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
