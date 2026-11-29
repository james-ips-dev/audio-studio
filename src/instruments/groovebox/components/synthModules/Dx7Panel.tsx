/**
 * src/instruments/groovebox/components/synthModules/Dx7Panel.tsx
 *
 * Yamaha DX7 Digital FM Synthesizer faceplate UI with backlit LCD & Algorithm selector.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { Dx7Algorithm, Dx7Params } from '../../audio/synthModules/Dx7Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const RATIOS = [0.5, 1, 2, 3, 4, 5, 7, 14];

const ALG_INFO: Record<Dx7Algorithm, { label: string; diagram: string }> = {
  epiano: { label: 'ALG 1: DUAL PAIR', diagram: '[4→3] + [2→1]' },
  stack: { label: 'ALG 2: 4-OP STACK', diagram: '4 → 3 → 2 → 1' },
  bass3to1: { label: 'ALG 3: 3-MOD→1', diagram: '(4+3+2) → 1' },
  parallel: { label: 'ALG 4: ORGAN', diagram: '1 + 2 + 3 + 4' },
};

const DX7_PRESETS: { name: string; patch: Partial<Dx7Params> }[] = [
  {
    name: 'DX7 E.Piano',
    patch: {
      algorithm: 'epiano',
      op1Ratio: 1,
      op2Ratio: 14,
      op2Mod: 0.45,
      op3Ratio: 1,
      op3Mod: 0.35,
      op4Ratio: 2,
      op4Mod: 0.25,
      feedback: 0.1,
      brilliance: 0.72,
      modAttack: 0.002,
      modDecay: 0.45,
      modSustain: 0.24,
      ampAttack: 0.004,
      ampDecay: 0.9,
      ampSustain: 0.32,
      ampRelease: 0.45,
    },
  },
  {
    name: 'Lately FM Bass',
    patch: {
      algorithm: 'bass3to1',
      op1Ratio: 1,
      op2Ratio: 1,
      op2Mod: 0.55,
      op3Ratio: 2,
      op3Mod: 0.38,
      op4Ratio: 0.5,
      op4Mod: 0.3,
      feedback: 0.45,
      brilliance: 0.85,
      modAttack: 0.002,
      modDecay: 0.22,
      modSustain: 0.15,
      ampAttack: 0.002,
      ampDecay: 0.36,
      ampSustain: 0.28,
      ampRelease: 0.14,
    },
  },
  {
    name: '80s FM Brass',
    patch: {
      algorithm: 'stack',
      op1Ratio: 1,
      op2Ratio: 1,
      op2Mod: 0.62,
      op3Ratio: 2,
      op3Mod: 0.42,
      op4Ratio: 1,
      op4Mod: 0.35,
      feedback: 0.55,
      brilliance: 0.8,
      modAttack: 0.045,
      modDecay: 0.55,
      modSustain: 0.45,
      ampAttack: 0.03,
      ampDecay: 0.45,
      ampSustain: 0.72,
      ampRelease: 0.28,
    },
  },
  {
    name: 'Tubular Bell',
    patch: {
      algorithm: 'epiano',
      op1Ratio: 1,
      op2Ratio: 7,
      op2Mod: 0.68,
      op3Ratio: 3,
      op3Mod: 0.4,
      op4Ratio: 5,
      op4Mod: 0.45,
      feedback: 0.2,
      brilliance: 0.92,
      modAttack: 0.002,
      modDecay: 0.65,
      modSustain: 0.05,
      ampAttack: 0.002,
      ampDecay: 1.4,
      ampSustain: 0.08,
      ampRelease: 0.85,
    },
  },
];

export const Dx7Panel: React.FC<SynthModulePanelProps<Dx7Params>> = ({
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
  const algInfo = ALG_INFO[params.algorithm ?? 'epiano'];

  const triggerChord = () => {
    const root = 60 + project.rootNote;
    for (const s of [0, 4, 7, 11]) {
      engine.triggerLiveNote(track.index, root + s, 0.78, 0.55);
    }
  };

  return (
    <div
      className={`h-full rounded-xl border border-emerald-500/35 bg-gradient-to-b from-[#1E1918] via-[#151414] to-[#0E0E0F] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* DX7 Brown/Teal Header + Mint LCD + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/25 pb-1.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded bg-emerald-400 text-slate-950 font-studio-mono text-[11px] font-black tracking-wider">
            YAMAHA DX7
          </span>
          {/* Iconic Mint-Green Backlit LCD */}
          <div className="px-2.5 py-0.5 rounded bg-[#9AE6B4]/15 border border-emerald-400/45 font-studio-mono text-[10px] text-emerald-300">
            <span className="font-bold">{algInfo.label}</span>{' '}
            <span className="text-emerald-100 ml-1">{algInfo.diagram}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DX7_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((p) => ({ ...p, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/35 font-studio-mono text-[9px] font-bold text-emerald-100 cursor-pointer"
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
            className="px-2.5 py-1 rounded bg-emerald-400 hover:bg-emerald-300 font-studio-mono text-[9.5px] font-extrabold text-slate-950 cursor-pointer"
          >
            🎹 TEST CHORD
          </button>
        </div>
      </div>

      {/* 3-Column DX7 Layout */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. Algorithm & Operator Ratios */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between gap-1.5">
          <div className="font-studio-mono text-[9.5px] font-bold text-emerald-300 border-b border-white/10 pb-1">
            ALGORITHM &amp; OPERATOR RATIOS
          </div>
          <div className="grid grid-cols-4 gap-1 font-studio-mono text-[8.5px] font-bold">
            {(['epiano', 'stack', 'bass3to1', 'parallel'] as Dx7Algorithm[]).map((alg) => (
              <button
                key={alg}
                type="button"
                onClick={() => onUpdateParams((p) => ({ ...p, algorithm: alg }))}
                className={`py-1 rounded border cursor-pointer ${
                  params.algorithm === alg
                    ? 'bg-emerald-400 text-black border-emerald-300'
                    : 'bg-black/45 text-slate-300 border-white/15'
                }`}
              >
                {alg === 'epiano' ? 'PAIR' : alg === 'stack' ? 'STACK' : alg === 'bass3to1' ? '3→1' : 'ORG'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 my-auto font-studio-mono text-[9.5px]">
            {(
              [
                { label: 'OP1 RATIO', val: params.op1Ratio, set: (v: number) => onUpdateParams((p) => ({ ...p, op1Ratio: v })) },
                { label: 'OP2 RATIO', val: params.op2Ratio, set: (v: number) => onUpdateParams((p) => ({ ...p, op2Ratio: v })) },
                { label: 'OP3 RATIO', val: params.op3Ratio, set: (v: number) => onUpdateParams((p) => ({ ...p, op3Ratio: v })) },
                { label: 'OP4 RATIO', val: params.op4Ratio, set: (v: number) => onUpdateParams((p) => ({ ...p, op4Ratio: v })) },
              ] as const
            ).map((op) => (
              <div
                key={op.label}
                className="flex items-center justify-between rounded border border-white/10 bg-white/[0.03] px-2 py-1"
              >
                <span className="text-slate-300 font-bold">{op.label}</span>
                <select
                  aria-label={op.label}
                  value={op.val}
                  onChange={(e) => op.set(Number(e.target.value))}
                  className="bg-black/70 border border-white/15 rounded px-1 py-0.5 text-emerald-300 font-bold cursor-pointer"
                >
                  {RATIOS.map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* 2. FM Depth, Feedback & Brilliance */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-cyan-300 border-b border-white/10 pb-1">
            FM MODULATION &amp; BRILLIANCE
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="BRILLIANCE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.brilliance}
              min={0.05}
              max={1.2}
              step={0.01}
              defaultValue={0.72}
              accentColor="#10B981"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(brilliance) => {
                onUpdateParams((p) => ({ ...p, brilliance }));
                if (pLockLatch) onWriteStepPLock('cutoff', 80 * Math.pow(16000 / 80, Math.min(1, brilliance)));
              }}
            />
            <RotaryKnob
              label="OP2 MOD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.op2Mod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.42}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(op2Mod) => {
                onUpdateParams((p) => ({ ...p, op2Mod }));
                if (pLockLatch) onWriteStepPLock('fmDirt', op2Mod);
              }}
            />
            <RotaryKnob
              label="OP3 MOD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.op3Mod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.35}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(op3Mod) => onUpdateParams((p) => ({ ...p, op3Mod }))}
            />
            <RotaryKnob
              label="OP4 MOD"
              size={isExpanded ? 'lg' : 'md'}
              value={params.op4Mod}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.25}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(op4Mod) => onUpdateParams((p) => ({ ...p, op4Mod }))}
            />
            <RotaryKnob
              label="FEEDBACK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.feedback}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.12}
              accentColor="#F97316"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(feedback) => onUpdateParams((p) => ({ ...p, feedback }))}
            />
            <RotaryKnob
              label="DETUNE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.detuneSpread}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.28}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(detuneSpread) => onUpdateParams((p) => ({ ...p, detuneSpread }))}
            />
          </div>
        </div>

        {/* 3. Mod & Amp Envelopes */}
        <div className="md:col-span-4 rounded-xl border border-white/15 bg-black/35 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-emerald-300 border-b border-white/10 pb-1">
            MOD &amp; AMP ENVELOPES
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="AMP ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampAttack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.004}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampAttack) => onUpdateParams((p) => ({ ...p, ampAttack }))}
            />
            <RotaryKnob
              label="AMP DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampDecay}
              min={0.04}
              max={2.5}
              step={0.01}
              defaultValue={0.85}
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
              defaultValue={0.32}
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
              label="MOD ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.modAttack}
              min={0.002}
              max={1.2}
              step={0.005}
              defaultValue={0.002}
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
              defaultValue={0.38}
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
              defaultValue={0.12}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(modSustain) => onUpdateParams((p) => ({ ...p, modSustain }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
