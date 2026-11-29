/**
 * src/instruments/groovebox/components/synthModules/Juno106Panel.tsx
 *
 * Roland Juno-106 Polyphonic Synthesizer faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type {
  Juno106Params,
  JunoChorusMode,
} from '../../audio/synthModules/Juno106Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const JUNO_PRESETS: { name: string; patch: Partial<Juno106Params> }[] = [
  {
    name: 'Lush Juno Pad',
    patch: {
      range: 0,
      pulseOn: true,
      sawOn: true,
      subLevel: 0.45,
      hpfMode: 1,
      cutoff: 2200,
      resonance: 0.25,
      envDepth: 0.4,
      lfoToFilter: 0.12,
      attack: 0.14,
      decay: 0.85,
      sustain: 0.78,
      release: 0.65,
      chorusMode: 'II',
    },
  },
  {
    name: '80s Brass Stab',
    patch: {
      range: 0,
      pulseOn: false,
      sawOn: true,
      subLevel: 0.35,
      hpfMode: 1,
      cutoff: 950,
      resonance: 0.38,
      envDepth: 0.78,
      lfoToFilter: 0.04,
      attack: 0.015,
      decay: 0.35,
      sustain: 0.45,
      release: 0.22,
      chorusMode: 'I',
    },
  },
  {
    name: 'Juno Deep Bass',
    patch: {
      range: -12,
      pulseOn: true,
      sawOn: true,
      subLevel: 0.85,
      hpfMode: 0,
      cutoff: 520,
      resonance: 0.32,
      envDepth: 0.65,
      lfoToFilter: 0,
      attack: 0.003,
      decay: 0.32,
      sustain: 0.42,
      release: 0.14,
      chorusMode: 'off',
    },
  },
  {
    name: 'Dreamy Arp Pluck',
    patch: {
      range: 12,
      pulseOn: true,
      sawOn: false,
      subLevel: 0.25,
      hpfMode: 2,
      cutoff: 1600,
      resonance: 0.52,
      envDepth: 0.72,
      lfoToFilter: 0.1,
      attack: 0.003,
      decay: 0.26,
      sustain: 0.18,
      release: 0.38,
      chorusMode: 'I+II',
    },
  },
];

export const Juno106Panel: React.FC<SynthModulePanelProps<Juno106Params>> = ({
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
  const triggerChordPreview = () => {
    const root = 60 + project.rootNote;
    for (const semi of [0, 4, 7, 11]) {
      engine.triggerLiveNote(track.index, root + semi, 0.78, 0.55);
    }
  };

  return (
    <div
      className={`h-full rounded-xl border border-rose-500/35 bg-gradient-to-b from-[#232730] via-[#191C24] to-[#12151C] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* Classic Juno-106 Red/Blue Header + Chorus Strip + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/30 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5">
            <span className="h-3.5 w-1.5 bg-rose-500 rounded-sm" />
            <span className="h-3.5 w-1.5 bg-sky-500 rounded-sm" />
          </div>
          <span className="font-studio-mono text-xs font-black tracking-wider text-white">
            JUNO-106 <span className="text-rose-400 font-normal">// POLYPHONIC DCO</span>
          </span>

          {/* Iconic Chorus I / II / I+II Buttons */}
          <div className="flex items-center gap-1 bg-black/50 px-1.5 py-0.5 rounded border border-white/15 font-studio-mono text-[9px] font-bold">
            <span className="text-slate-400 mr-0.5">CHORUS:</span>
            {(['off', 'I', 'II', 'I+II'] as JunoChorusMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateParams((p) => ({ ...p, chorusMode: mode }))}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  params.chorusMode === mode
                    ? 'bg-rose-500 text-white shadow-[0_0_8px_rgba(244,63,94,0.6)]'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {JUNO_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((p) => ({ ...p, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-white/10 hover:bg-rose-500/25 border border-white/15 hover:border-rose-400/50 font-studio-mono text-[9px] font-bold text-white cursor-pointer"
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              triggerChordPreview();
            }}
            className="px-2.5 py-1 rounded bg-rose-500 hover:bg-rose-400 font-studio-mono text-[9.5px] font-extrabold text-white cursor-pointer"
          >
            🎹 TEST CHORD
          </button>
        </div>
      </div>

      {/* 3-Column Juno-106 Sections: DCO + LFO | HPF & VCF | VCA & ADSR */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. DCO & LFO */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-rose-300">
              DCO &amp; LFO
            </span>
            <div className="flex items-center gap-1 font-studio-mono text-[9px] font-bold">
              {(
                [
                  { val: -12, label: "16'" },
                  { val: 0, label: "8'" },
                  { val: 12, label: "4'" },
                ] as const
              ).map((r) => (
                <button
                  key={r.val}
                  type="button"
                  onClick={() => onUpdateParams((p) => ({ ...p, range: r.val }))}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                    params.range === r.val
                      ? 'bg-sky-400 text-black border-sky-300'
                      : 'bg-black/45 text-slate-300 border-white/15'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateParams((p) => ({ ...p, pulseOn: !p.pulseOn }))}
              className={`px-3 py-1 rounded border font-studio-mono text-[9.5px] font-bold cursor-pointer ${
                params.pulseOn
                  ? 'bg-rose-500 text-white border-rose-400'
                  : 'bg-black/45 text-slate-400 border-white/15'
              }`}
            >
              ⊓ PULSE {params.pulseOn ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateParams((p) => ({ ...p, sawOn: !p.sawOn }))}
              className={`px-3 py-1 rounded border font-studio-mono text-[9.5px] font-bold cursor-pointer ${
                params.sawOn
                  ? 'bg-sky-500 text-black border-sky-400'
                  : 'bg-black/45 text-slate-400 border-white/15'
              }`}
            >
              ◢ SAW {params.sawOn ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="SUB"
              size={isExpanded ? 'lg' : 'md'}
              value={params.subLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.45}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(subLevel) => onUpdateParams((p) => ({ ...p, subLevel }))}
            />
            <RotaryKnob
              label="NOISE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.noiseLevel}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.03}
              accentColor="#CBD5E1"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(noiseLevel) => onUpdateParams((p) => ({ ...p, noiseLevel }))}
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
            <RotaryKnob
              label="VIBRATO"
              size={isExpanded ? 'lg' : 'md'}
              value={params.lfoToPitch}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.04}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(lfoToPitch) => onUpdateParams((p) => ({ ...p, lfoToPitch }))}
            />
          </div>
        </div>

        {/* 2. HPF & 24dB VCF */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-sky-300">
              HPF &amp; 24dB VCF
            </span>
            <div className="flex items-center gap-1 font-studio-mono text-[8.5px] font-bold">
              <span className="text-slate-400">HPF:</span>
              {([0, 1, 2, 3] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onUpdateParams((p) => ({ ...p, hpfMode: m }))}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                    params.hpfMode === m
                      ? 'bg-sky-400 text-black border-sky-300'
                      : 'bg-black/45 text-slate-300 border-white/15'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="FREQ"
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
              label="RES"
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
              label="ENV"
              size={isExpanded ? 'lg' : 'md'}
              bipolar
              value={params.envDepth}
              min={-1}
              max={1}
              step={0.01}
              defaultValue={0.45}
              accentColor="#FACC15"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
              onChange={(envDepth) => {
                onUpdateParams((p) => ({ ...p, envDepth }));
                if (pLockLatch) onWriteStepPLock('fmDirt', Math.abs(envDepth));
              }}
            />
            <RotaryKnob
              label="LFO"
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
            <RotaryKnob
              label="KYBD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.keyFollow}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.5}
              accentColor="#CBD5E1"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(keyFollow) => onUpdateParams((p) => ({ ...p, keyFollow }))}
            />
          </div>
        </div>

        {/* 3. VCA & ADSR */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span className="font-studio-mono text-[9.5px] font-bold text-emerald-300">
              VCA &amp; ENV
            </span>
            <div className="flex rounded overflow-hidden border border-white/15 font-studio-mono text-[8.5px] font-bold">
              <button
                type="button"
                onClick={() => onUpdateParams((p) => ({ ...p, vcaMode: 'env' }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.vcaMode === 'env' ? 'bg-emerald-400 text-black' : 'bg-black/40 text-slate-300'
                }`}
              >
                ENV
              </button>
              <button
                type="button"
                onClick={() => onUpdateParams((p) => ({ ...p, vcaMode: 'gate' }))}
                className={`px-1.5 py-0.5 cursor-pointer ${
                  params.vcaMode === 'gate' ? 'bg-emerald-400 text-black' : 'bg-black/40 text-slate-300'
                }`}
              >
                GATE
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="ATTACK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.attack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.035}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(attack) => onUpdateParams((p) => ({ ...p, attack }))}
            />
            <RotaryKnob
              label="DECAY"
              size={isExpanded ? 'lg' : 'md'}
              value={params.decay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.55}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(decay) => {
                onUpdateParams((p) => ({ ...p, decay }));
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
              defaultValue={0.68}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(sustain) => onUpdateParams((p) => ({ ...p, sustain }))}
            />
            <RotaryKnob
              label="RELEASE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.release}
              min={0.03}
              max={2.2}
              step={0.01}
              defaultValue={0.45}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(release) => onUpdateParams((p) => ({ ...p, release }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
