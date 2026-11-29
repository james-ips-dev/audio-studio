/**
 * src/instruments/groovebox/components/synthModules/ObXaPanel.tsx
 *
 * Oberheim OB-Xa pinstripe-blue & black faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { ObXaParams, ObXaWave } from '../../audio/synthModules/ObXaModule';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const OBXA_PRESETS: { name: string; patch: Partial<ObXaParams> }[] = [
  {
    name: 'Jump 80s Brass',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: 0,
      osc1Level: 0.9,
      osc2Wave: 'sawtooth',
      osc2Semis: 0,
      osc2Detune: 16,
      osc2Level: 0.88,
      xMod: 0,
      voiceSpread: 0.8,
      filterMode: '12dB',
      cutoff: 2200,
      resonance: 0.22,
      filterEnvAmt: 0.65,
      ampAttack: 0.008,
      ampDecay: 0.45,
      ampSustain: 0.78,
      ampRelease: 0.28,
    },
  },
  {
    name: 'OB-Xa Lush Pad',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: 0,
      osc1Level: 0.85,
      osc2Wave: 'square',
      osc2Semis: 0,
      osc2Detune: 20,
      osc2Level: 0.75,
      xMod: 0,
      voiceSpread: 0.92,
      filterMode: '24dB',
      cutoff: 1600,
      resonance: 0.26,
      filterEnvAmt: 0.42,
      lfoToFilter: 0.14,
      ampAttack: 0.22,
      ampDecay: 0.95,
      ampSustain: 0.84,
      ampRelease: 0.75,
    },
  },
  {
    name: 'X-Mod Power',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: 0,
      osc1Level: 0.88,
      osc2Wave: 'square',
      osc2Semis: 7,
      osc2Detune: 8,
      osc2Level: 0.65,
      xMod: 0.48,
      voiceSpread: 0.55,
      filterMode: '24dB',
      cutoff: 1900,
      resonance: 0.4,
      filterEnvAmt: 0.68,
    },
  },
  {
    name: 'Oberheim Fat Bass',
    patch: {
      osc1Wave: 'sawtooth',
      osc1Octave: -1,
      osc1Level: 0.9,
      osc2Wave: 'square',
      osc2Semis: -12,
      osc2Detune: 8,
      osc2Level: 0.78,
      xMod: 0,
      voiceSpread: 0.45,
      filterMode: '24dB',
      cutoff: 580,
      resonance: 0.34,
      filterEnvAmt: 0.76,
      ampAttack: 0.003,
      ampDecay: 0.36,
      ampSustain: 0.45,
      ampRelease: 0.14,
    },
  },
];

export const ObXaPanel: React.FC<SynthModulePanelProps<ObXaParams>> = ({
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
      className={`h-full rounded-xl border border-sky-500/40 bg-gradient-to-b from-[#111927] via-[#0E131D] to-[#090C12] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* Oberheim Pinstripe-Blue Header + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/35 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-sky-500 text-slate-950 font-studio-mono text-[11px] font-black tracking-wider">
            OBERHEIM OB-Xa
          </span>
          <span className="font-studio-mono text-xs font-bold tracking-wider text-sky-100">
            8-VOICE <span className="text-sky-400 font-normal">// 12/24dB STEREO</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {OBXA_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((p) => ({ ...p, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/35 font-studio-mono text-[9px] font-bold text-sky-100 cursor-pointer"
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
            className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 font-studio-mono text-[9.5px] font-extrabold text-slate-950 cursor-pointer"
          >
            🎹 TEST CHORD
          </button>
        </div>
      </div>

      {/* 3-Column OB-Xa Layout */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. Oscillators & Spread */}
        <div className="md:col-span-4 rounded-xl border border-sky-500/20 bg-black/40 p-2 flex flex-col justify-between gap-1.5">
          <div className="font-studio-mono text-[9.5px] font-bold text-sky-300 border-b border-white/10 pb-1">
            OSC 1 &amp; OSC 2 + SPREAD
          </div>
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 font-studio-mono text-[9px]">
            <span className="text-white font-bold">OSC 1:</span>
            <select
              aria-label="OB-Xa OSC 1 Wave"
              value={params.osc1Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, osc1Wave: e.target.value as ObXaWave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-sky-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQR</option>
              <option value="triangle">TRI</option>
            </select>
            <span className="text-white font-bold ml-1">OSC 2:</span>
            <select
              aria-label="OB-Xa OSC 2 Wave"
              value={params.osc2Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, osc2Wave: e.target.value as ObXaWave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-cyan-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQR</option>
              <option value="triangle">TRI</option>
            </select>
          </div>

          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-0.5">
            <RotaryKnob
              label="OSC 1"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc1Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.88}
              accentColor="#0EA5E9"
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
              defaultValue={0.85}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc2Level) => onUpdateParams((p) => ({ ...p, osc2Level }))}
            />
            <RotaryKnob
              label="X-MOD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.xMod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              accentColor="#F43F5E"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(xMod) => {
                onUpdateParams((p) => ({ ...p, xMod }));
                if (pLockLatch) onWriteStepPLock('fmDirt', xMod);
              }}
            />
            <RotaryKnob
              label="SPREAD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.voiceSpread}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.72}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(voiceSpread) => onUpdateParams((p) => ({ ...p, voiceSpread }))}
            />
          </div>
        </div>

        {/* 2. 12dB / 24dB Filter & LFO */}
        <div className="md:col-span-4 rounded-xl border border-sky-500/20 bg-black/40 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-sky-300">
              FILTER &amp; LFO
            </span>
            <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
              {(['12dB', '24dB'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateParams((p) => ({ ...p, filterMode: mode }))}
                  className={`px-1.5 py-0.5 cursor-pointer ${
                    params.filterMode === mode
                      ? 'bg-sky-400 text-black'
                      : 'bg-black/45 text-slate-300'
                  }`}
                >
                  {mode}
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
              defaultValue={2400}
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
              defaultValue={0.24}
              accentColor="#22D3EE"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(resonance) => {
                onUpdateParams((p) => ({ ...p, resonance }));
                if (pLockLatch) onWriteStepPLock('resonance', 0.5 + resonance * 14);
              }}
            />
            <RotaryKnob
              label="ENV AMT"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.filterEnvAmt}
              min={-1}
              max={1}
              step={0.01}
              defaultValue={0.55}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
              onChange={(filterEnvAmt) => onUpdateParams((p) => ({ ...p, filterEnvAmt }))}
            />
            <RotaryKnob
              label="DETUNE"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.osc2Detune}
              min={-50}
              max={50}
              step={1}
              defaultValue={14}
              accentColor="#CBD5E1"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}c`}
              onChange={(osc2Detune) => onUpdateParams((p) => ({ ...p, osc2Detune }))}
            />
            <RotaryKnob
              label="LFO->FLT"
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
              defaultValue={1.8}
              accentColor="#A78BFA"
              formatValue={(v) => `${v.toFixed(1)}Hz`}
              onChange={(lfoRate) => onUpdateParams((p) => ({ ...p, lfoRate }))}
            />
          </div>
        </div>

        {/* 3. Filter & Loudness Envelopes */}
        <div className="md:col-span-4 rounded-xl border border-sky-500/20 bg-black/40 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-emerald-300 border-b border-white/10 pb-1">
            FILTER &amp; LOUDNESS ENVELOPES
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="AMP ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampAttack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.012}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampAttack) => onUpdateParams((p) => ({ ...p, ampAttack }))}
            />
            <RotaryKnob
              label="AMP DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampDecay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.55}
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
              defaultValue={0.78}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(ampSustain) => onUpdateParams((p) => ({ ...p, ampSustain }))}
            />
            <RotaryKnob
              label="AMP REL"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampRelease}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.45}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampRelease) => onUpdateParams((p) => ({ ...p, ampRelease }))}
            />
            <RotaryKnob
              label="FLT ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterAttack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.015}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(filterAttack) => onUpdateParams((p) => ({ ...p, filterAttack }))}
            />
            <RotaryKnob
              label="FLT DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterDecay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.55}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(filterDecay) => onUpdateParams((p) => ({ ...p, filterDecay }))}
            />
            <RotaryKnob
              label="FLT SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterSustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.52}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(filterSustain) => onUpdateParams((p) => ({ ...p, filterSustain }))}
            />
            <RotaryKnob
              label="FLT REL"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterRelease}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.42}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(filterRelease) => onUpdateParams((p) => ({ ...p, filterRelease }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
