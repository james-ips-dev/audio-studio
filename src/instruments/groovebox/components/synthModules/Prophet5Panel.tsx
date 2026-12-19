/**
 * src/instruments/groovebox/components/synthModules/Prophet5Panel.tsx
 *
 * Sequential Circuits Prophet-5 walnut & black faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type {
  Prophet5Params,
  ProphetWave,
} from '../../audio/synthModules/Prophet5Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

export const Prophet5Panel: React.FC<SynthModulePanelProps<Prophet5Params>> = ({
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
}) => {
  return (
    <div
      className={`h-full rounded-xl border-2 border-red-700/45 bg-gradient-to-b from-[#231915] via-[#151314] to-[#0E0D0E] flex flex-col justify-between gap-1.5 min-h-0 overflow-hidden ${
        isExpanded ? 'p-2.5' : 'p-1.5'
      }`}
    >

      {/* 3-Column Prophet-5 Layout */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. OSC A & B + Poly-Mod */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/40 p-2 flex flex-col justify-between gap-1.5">
          <div className="font-studio-mono text-[9.5px] font-bold text-red-300 border-b border-white/10 pb-1">
            OSC A &amp; B + POLY-MOD
          </div>
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 font-studio-mono text-[9px]">
            <span className="text-white font-bold">OSC A:</span>
            <select
              aria-label="Prophet OSC A Wave"
              value={params.oscAWave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, oscAWave: e.target.value as ProphetWave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-red-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQR</option>
              <option value="triangle">TRI</option>
            </select>
            <span className="text-white font-bold ml-1">OSC B:</span>
            <select
              aria-label="Prophet OSC B Wave"
              value={params.oscBWave}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, oscBWave: e.target.value as ProphetWave }))
              }
              className="bg-black/65 border border-white/15 rounded px-1.5 py-0.5 text-amber-300 font-bold cursor-pointer"
            >
              <option value="sawtooth">SAW</option>
              <option value="square">SQR</option>
              <option value="triangle">TRI</option>
            </select>
          </div>

          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-0.5">
            <RotaryKnob
              label="OSC A"
              size={isExpanded ? 'lg' : 'md'}
              value={params.oscALevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.85}
              accentColor="#EF4444"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(oscALevel) => onUpdateParams((p) => ({ ...p, oscALevel }))}
            />
            <RotaryKnob
              label="OSC B"
              size={isExpanded ? 'lg' : 'md'}
              value={params.oscBLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.78}
              accentColor="#F59E0B"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(oscBLevel) => onUpdateParams((p) => ({ ...p, oscBLevel }))}
            />
            <RotaryKnob
              label="B->FREQ A"
              size={isExpanded ? 'lg' : 'md'}
              value={params.polyModOscBToFreqA}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              accentColor="#F43F5E"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(polyModOscBToFreqA) => {
                onUpdateParams((p) => ({ ...p, polyModOscBToFreqA }));
                if (pLockLatch) onWriteStepPLock('fmDirt', polyModOscBToFreqA);
              }}
            />
            <RotaryKnob
              label="VINTAGE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.vintageSlop}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.35}
              accentColor="#CBD5E1"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(vintageSlop) => onUpdateParams((p) => ({ ...p, vintageSlop }))}
            />
          </div>
        </div>

        {/* 2. 24dB Filter & LFO */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/40 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-sky-300 border-b border-white/10 pb-1">
            24dB CURTIS FILTER &amp; LFO
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="CUTOFF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.cutoff}
              min={40}
              max={16000}
              step={10}
              defaultValue={1900}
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
              defaultValue={0.28}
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
              defaultValue={0.58}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
              onChange={(filterEnvAmt) => onUpdateParams((p) => ({ ...p, filterEnvAmt }))}
            />
            <RotaryKnob
              label="B->FILT"
              size={isExpanded ? 'lg' : 'md'}
              value={params.polyModOscBToFilter}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              accentColor="#F43F5E"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(polyModOscBToFilter) => onUpdateParams((p) => ({ ...p, polyModOscBToFilter }))}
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
              defaultValue={2.0}
              accentColor="#A78BFA"
              formatValue={(v) => `${v.toFixed(1)}Hz`}
              onChange={(lfoRate) => onUpdateParams((p) => ({ ...p, lfoRate }))}
            />
          </div>
        </div>

        {/* 3. Filter & Amp ADSR */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/40 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-emerald-300 border-b border-white/10 pb-1">
            FILTER &amp; AMP ENVELOPES
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="AMP ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampAttack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.02}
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
              defaultValue={0.6}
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
              defaultValue={0.72}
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
              defaultValue={0.48}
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
              defaultValue={0.025}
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
              defaultValue={0.65}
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
              defaultValue={0.42}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(filterSustain) => onUpdateParams((p) => ({ ...p, filterSustain }))}
            />
            <RotaryKnob
              label="UNISON"
              size={isExpanded ? 'lg' : 'md'}
              value={params.unisonSpread}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.4}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(unisonSpread) => onUpdateParams((p) => ({ ...p, unisonSpread }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
