/**
 * src/instruments/groovebox/components/synthModules/Ms2000Panel.tsx
 *
 * Korg MS2000 Virtual Analog Synthesizer slate-blue faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type {
  Ms2000FilterType,
  Ms2000ModMode,
  Ms2000Osc1Wave,
  Ms2000Osc2Wave,
  Ms2000Params,
} from '../../audio/synthModules/Ms2000Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

export const Ms2000Panel: React.FC<SynthModulePanelProps<Ms2000Params>> = ({
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
}) => {
  return (
    <div
      className={`h-full rounded-xl border border-cyan-500/35 bg-gradient-to-b from-[#1A2633] via-[#131C26] to-[#0D141C] flex flex-col justify-between gap-1.5 min-h-0 overflow-hidden ${
        isExpanded ? 'p-2.5' : 'p-1.5'
      }`}
    >

      {/* 3-Column MS2000 Layout */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. OSC 1 & OSC 2 */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-cyan-300">
              OSC 1 &amp; OSC 2
            </span>
            <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
              {(['off', 'cross', 'ring'] as Ms2000ModMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onUpdateParams((p) => ({ ...p, osc2ModMode: m }))}
                  className={`px-1.5 py-0.5 cursor-pointer ${
                    params.osc2ModMode === m
                      ? 'bg-amber-400 text-black'
                      : 'bg-black/45 text-slate-300'
                  }`}
                >
                  {m.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 font-studio-mono text-[9px]">
            <span className="text-white font-bold">OSC 1:</span>
            <select
              aria-label="MS2000 OSC 1 Wave"
              value={params.osc1Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, osc1Wave: e.target.value as Ms2000Osc1Wave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-cyan-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQUARE</option>
              <option value="triangle">TRIANGLE</option>
              <option value="dwgs">DWGS BELL</option>
            </select>
            <span className="text-white font-bold ml-1">OSC 2:</span>
            <select
              aria-label="MS2000 OSC 2 Wave"
              value={params.osc2Wave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, osc2Wave: e.target.value as Ms2000Osc2Wave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-amber-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQUARE</option>
              <option value="triangle">TRIANGLE</option>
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
              defaultValue={0.85}
              accentColor="#06B6D4"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc1Level) => onUpdateParams((p) => ({ ...p, osc1Level }))}
            />
            <RotaryKnob
              label="SPREAD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc1DetuneSpread}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.35}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc1DetuneSpread) => onUpdateParams((p) => ({ ...p, osc1DetuneSpread }))}
            />
            <RotaryKnob
              label="OSC 2"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc2Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.65}
              accentColor="#F59E0B"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc2Level) => onUpdateParams((p) => ({ ...p, osc2Level }))}
            />
            <RotaryKnob
              label="MOD DEPTH"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc2ModDepth}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.25}
              accentColor="#F43F5E"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc2ModDepth) => onUpdateParams((p) => ({ ...p, osc2ModDepth }))}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 font-studio-mono text-[9.5px] text-slate-300">
            <span>OSC2 SEMI: {params.osc2Semis >= 0 ? `+${params.osc2Semis}` : params.osc2Semis}st</span>
            <input
              type="range"
              aria-label="MS2000 OSC 2 Semitones"
              min={-24}
              max={24}
              step={1}
              value={params.osc2Semis}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, osc2Semis: Number(e.target.value) }))
              }
              className="w-36 h-3.5 appearance-none rounded-full bg-white/15 border border-white/20 accent-cyan-400 cursor-pointer studio-thick-slider"
            />
          </div>
        </div>

        {/* 2. Multimode Filter & Mod Delay */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-cyan-300">
              FILTER &amp; MOD DELAY
            </span>
            <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
              {(
                [
                  { id: 'lp24', label: '24LP' },
                  { id: 'lp12', label: '12LP' },
                  { id: 'bp12', label: '12BP' },
                  { id: 'hp12', label: '12HP' },
                ] as { id: Ms2000FilterType; label: string }[]
              ).map((ft) => (
                <button
                  key={ft.id}
                  type="button"
                  onClick={() => onUpdateParams((p) => ({ ...p, filterType: ft.id }))}
                  className={`px-1.5 py-0.5 cursor-pointer ${
                    params.filterType === ft.id
                      ? 'bg-cyan-400 text-black'
                      : 'bg-black/45 text-slate-300'
                  }`}
                >
                  {ft.label}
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
              defaultValue={1800}
              accentColor="#06B6D4"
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
              defaultValue={0.35}
              accentColor="#22D3EE"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(resonance) => {
                onUpdateParams((p) => ({ ...p, resonance }));
                if (pLockLatch) onWriteStepPLock('resonance', 0.5 + resonance * 14);
              }}
            />
            <RotaryKnob
              label="EG1 DEPTH"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.env1Depth}
              min={-1}
              max={1}
              step={0.01}
              defaultValue={0.58}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
              onChange={(env1Depth) => {
                onUpdateParams((p) => ({ ...p, env1Depth }));
                if (pLockLatch) onWriteStepPLock('fmDirt', Math.abs(env1Depth));
              }}
            />
            <RotaryKnob
              label="DRIVE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.drive}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.15}
              accentColor="#F97316"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(drive) => onUpdateParams((p) => ({ ...p, drive }))}
            />
            <RotaryKnob
              label="DELAY MIX"
              size={isExpanded ? 'lg' : 'md'}
              value={params.delayMix}
              min={0}
              max={0.7}
              step={0.01}
              defaultValue={0.25}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round((v / 0.7) * 100)}%`}
              onChange={(delayMix) => onUpdateParams((p) => ({ ...p, delayMix }))}
            />
            <RotaryKnob
              label="LFO -> FLT"
              size={isExpanded ? 'lg' : 'md'}
              value={params.lfoToFilter}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.08}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(lfoToFilter) => onUpdateParams((p) => ({ ...p, lfoToFilter }))}
            />
          </div>
        </div>

        {/* 3. EG1 & EG2 Envelopes */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-emerald-300 border-b border-white/10 pb-1">
            EG1 (FILTER) &amp; EG2 (AMP)
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="EG2 ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.eg2Attack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.005}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(eg2Attack) => onUpdateParams((p) => ({ ...p, eg2Attack }))}
            />
            <RotaryKnob
              label="EG2 DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.eg2Decay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.42}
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
              defaultValue={0.62}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(eg2Sustain) => onUpdateParams((p) => ({ ...p, eg2Sustain }))}
            />
            <RotaryKnob
              label="EG2 REL"
              size={isExpanded ? 'lg' : 'md'}
              value={params.eg2Release}
              min={0.02}
              max={2.0}
              step={0.01}
              defaultValue={0.28}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(eg2Release) => onUpdateParams((p) => ({ ...p, eg2Release }))}
            />
            <RotaryKnob
              label="EG1 ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.eg1Attack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.008}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(eg1Attack) => onUpdateParams((p) => ({ ...p, eg1Attack }))}
            />
            <RotaryKnob
              label="EG1 DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.eg1Decay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.45}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(eg1Decay) => onUpdateParams((p) => ({ ...p, eg1Decay }))}
            />
            <RotaryKnob
              label="EG1 SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.eg1Sustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.25}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(eg1Sustain) => onUpdateParams((p) => ({ ...p, eg1Sustain }))}
            />
            <RotaryKnob
              label="LFO RATE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.lfoRate}
              min={0.2}
              max={20}
              step={0.1}
              defaultValue={3.2}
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
