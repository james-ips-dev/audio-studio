/**
 * src/instruments/groovebox/components/synthModules/MinimoogPanel.tsx
 *
 * Moog Minimoog Model D walnut-and-black faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type {
  MinimoogParams,
  MoogRange,
  MoogWave,
} from '../../audio/synthModules/MinimoogModule';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

const RANGES: { val: MoogRange; label: string }[] = [
  { val: -24, label: "32'" },
  { val: -12, label: "16'" },
  { val: 0, label: "8'" },
  { val: 12, label: "4'" },
  { val: 24, label: "2'" },
];

const WAVES: { val: MoogWave; label: string }[] = [
  { val: 'triangle', label: 'TRI' },
  { val: 'sawtooth', label: 'SAW' },
  { val: 'square', label: 'SQR' },
];

const MOOG_PRESETS: { name: string; patch: Partial<MinimoogParams> }[] = [
  {
    name: 'Fat Moog Bass',
    patch: {
      osc1Range: -12,
      osc1Wave: 'sawtooth',
      osc1Level: 0.9,
      osc2Range: -12,
      osc2Wave: 'sawtooth',
      osc2Detune: 10,
      osc2Level: 0.8,
      osc3Range: -24,
      osc3Wave: 'square',
      osc3Detune: 0,
      osc3Level: 0.5,
      cutoff: 580,
      emphasis: 0.35,
      contourAmt: 0.7,
      drive: 0.35,
      filterDecay: 0.32,
      ampDecay: 0.38,
      ampSustain: 0.45,
      glideMs: 15,
    },
  },
  {
    name: 'Lucky Man Lead',
    patch: {
      osc1Range: 0,
      osc1Wave: 'sawtooth',
      osc1Level: 0.85,
      osc2Range: 0,
      osc2Wave: 'sawtooth',
      osc2Detune: -12,
      osc2Level: 0.85,
      osc3Range: 12,
      osc3Wave: 'sawtooth',
      osc3Detune: 12,
      osc3Level: 0.75,
      cutoff: 2400,
      emphasis: 0.25,
      contourAmt: 0.45,
      drive: 0.22,
      filterDecay: 0.6,
      ampDecay: 0.7,
      ampSustain: 0.85,
      glideMs: 85,
    },
  },
  {
    name: 'G-Funk Worm',
    patch: {
      osc1Range: 12,
      osc1Wave: 'triangle',
      osc1Level: 0.9,
      osc2Range: 12,
      osc2Wave: 'sawtooth',
      osc2Detune: 6,
      osc2Level: 0.35,
      osc3Level: 0,
      cutoff: 1600,
      emphasis: 0.45,
      contourAmt: 0.2,
      drive: 0.15,
      glideMs: 130,
    },
  },
  {
    name: 'Fifths Power',
    patch: {
      osc1Range: -12,
      osc1Wave: 'sawtooth',
      osc1Level: 0.85,
      osc2Range: 0,
      osc2Wave: 'square',
      osc2Detune: 5,
      osc2Level: 0.7,
      osc3Range: 0,
      osc3Wave: 'sawtooth',
      osc3Detune: 700,
      osc3Level: 0.65,
      cutoff: 1400,
      emphasis: 0.4,
      contourAmt: 0.65,
      drive: 0.45,
    },
  },
];

export const MinimoogPanel: React.FC<SynthModulePanelProps<MinimoogParams>> = ({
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
      className={`h-full rounded-xl border-2 border-amber-700/50 bg-gradient-to-b from-[#231B16] via-[#161516] to-[#101012] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3' : 'p-2.5'
      }`}
    >
      {/* Walnut & Black Header + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-600/30 pb-1.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded bg-amber-600 text-black font-studio-mono text-[11px] font-black tracking-wider">
            MINIMOOG
          </span>
          <span className="font-studio-mono text-xs font-bold tracking-wider text-amber-100">
            MODEL D <span className="text-amber-400/80 font-normal">// 3-OSC ANALOG</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {MOOG_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((prev) => ({ ...prev, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/35 font-studio-mono text-[9px] font-bold text-amber-100 cursor-pointer"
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

      {/* Main 3-Column Moog Panel: OSCILLATOR BANK | MIXER & LADDER FILTER | DUAL CONTOURS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 flex-1 min-h-0">
        {/* 1. Oscillator Bank */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/40 p-2 flex flex-col justify-between gap-1.5">
          <div className="font-studio-mono text-[9.5px] font-bold text-amber-300 border-b border-white/10 pb-1">
            OSCILLATOR BANK (3× VCO)
          </div>
          {(
            [
              {
                label: 'OSC 1',
                range: params.osc1Range,
                wave: params.osc1Wave,
                detune: null,
                onRange: (osc1Range: MoogRange) => onUpdateParams((p) => ({ ...p, osc1Range })),
                onWave: (osc1Wave: MoogWave) => onUpdateParams((p) => ({ ...p, osc1Wave })),
              },
              {
                label: 'OSC 2',
                range: params.osc2Range,
                wave: params.osc2Wave,
                detune: {
                  val: params.osc2Detune,
                  min: -50,
                  max: 50,
                  onChange: (osc2Detune: number) => onUpdateParams((p) => ({ ...p, osc2Detune })),
                },
                onRange: (osc2Range: MoogRange) => onUpdateParams((p) => ({ ...p, osc2Range })),
                onWave: (osc2Wave: MoogWave) => onUpdateParams((p) => ({ ...p, osc2Wave })),
              },
              {
                label: 'OSC 3',
                range: params.osc3Range,
                wave: params.osc3Wave,
                detune: {
                  val: params.osc3Detune,
                  min: -1200,
                  max: 1200,
                  onChange: (osc3Detune: number) => onUpdateParams((p) => ({ ...p, osc3Detune })),
                },
                onRange: (osc3Range: MoogRange) => onUpdateParams((p) => ({ ...p, osc3Range })),
                onWave: (osc3Wave: MoogWave) => onUpdateParams((p) => ({ ...p, osc3Wave })),
              },
            ] as const
          ).map((osc) => (
            <div
              key={osc.label}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 flex flex-wrap items-center justify-between gap-1.5"
            >
              <span className="font-studio-mono text-[10px] font-extrabold text-white w-11">
                {osc.label}
              </span>
              <select
                aria-label={`${osc.label} Range`}
                value={osc.range}
                onChange={(e) => osc.onRange(Number(e.target.value) as MoogRange)}
                className="bg-black/60 rounded border border-white/15 px-1.5 py-0.5 font-studio-mono text-[9.5px] font-bold text-amber-300 cursor-pointer"
              >
                {RANGES.map((r) => (
                  <option key={r.val} value={r.val} className="bg-[#12151E]">
                    {r.label}
                  </option>
                ))}
              </select>
              <select
                aria-label={`${osc.label} Waveform`}
                value={osc.wave}
                onChange={(e) => osc.onWave(e.target.value as MoogWave)}
                className="bg-black/60 rounded border border-white/15 px-1.5 py-0.5 font-studio-mono text-[9.5px] font-bold text-sky-300 cursor-pointer"
              >
                {WAVES.map((w) => (
                  <option key={w.val} value={w.val} className="bg-[#12151E]">
                    {w.label}
                  </option>
                ))}
              </select>
              {osc.detune ? (
                <div className="flex items-center gap-1 font-studio-mono text-[9px] text-slate-300">
                  <span>{osc.detune.val >= 0 ? `+${osc.detune.val}` : osc.detune.val}c</span>
                  <input
                    type="range"
                    aria-label={`${osc.label} Detune`}
                    min={osc.detune.min}
                    max={osc.detune.max}
                    step={osc.label === 'OSC 3' ? 10 : 1}
                    value={osc.detune.val}
                    onChange={(e) => osc.detune.onChange(Number(e.target.value))}
                    className="w-20 h-3 appearance-none rounded-full bg-white/15 border border-white/20 accent-amber-400 cursor-pointer studio-thick-slider"
                  />
                </div>
              ) : (
                <span className="font-studio-mono text-[8.5px] text-slate-500">MASTER</span>
              )}
            </div>
          ))}

          {/* Glide Slider */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 font-studio-mono text-[10px] text-amber-200">
            <span>GLIDE: {Math.round(params.glideMs)}ms</span>
            <input
              type="range"
              aria-label="Minimoog Glide"
              min={0}
              max={400}
              step={5}
              value={params.glideMs}
              onChange={(e) =>
                onUpdateParams((p) => ({ ...p, glideMs: Number(e.target.value) }))
              }
              className="w-36 h-3.5 appearance-none rounded-full bg-white/15 border border-white/20 accent-amber-400 cursor-pointer studio-thick-slider"
            />
          </div>
        </div>

        {/* 2. Mixer + 24dB Ladder Filter */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/40 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-amber-300 border-b border-white/10 pb-1">
            MIXER &amp; 24dB LADDER FILTER
          </div>
          <div className="grid grid-cols-4 gap-1 my-auto place-items-center py-1">
            <RotaryKnob
              label="OSC 1"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc1Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.85}
              accentColor="#F59E0B"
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
              defaultValue={0.78}
              accentColor="#F59E0B"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc2Level) => onUpdateParams((p) => ({ ...p, osc2Level }))}
            />
            <RotaryKnob
              label="OSC 3"
              size={isExpanded ? 'lg' : 'md'}
              value={params.osc3Level}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.45}
              accentColor="#F59E0B"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(osc3Level) => onUpdateParams((p) => ({ ...p, osc3Level }))}
            />
            <RotaryKnob
              label="DRIVE"
              size={isExpanded ? 'lg' : 'md'}
              value={params.drive}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.25}
              accentColor="#EF4444"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(drive) => onUpdateParams((p) => ({ ...p, drive }))}
            />
            <RotaryKnob
              label="CUTOFF"
              size={isExpanded ? 'lg' : 'md'}
              value={params.cutoff}
              min={40}
              max={16000}
              step={10}
              defaultValue={720}
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v)}Hz`}
              onChange={(cutoff) => {
                onUpdateParams((p) => ({ ...p, cutoff }));
                if (pLockLatch) onWriteStepPLock('cutoff', cutoff);
              }}
            />
            <RotaryKnob
              label="EMPHASIS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.emphasis}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.38}
              accentColor="#22D3EE"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(emphasis) => {
                onUpdateParams((p) => ({ ...p, emphasis }));
                if (pLockLatch) onWriteStepPLock('resonance', 0.5 + emphasis * 14);
              }}
            />
            <RotaryKnob
              label="CONTOUR"
              size={isExpanded ? 'lg' : 'md'}
              value={params.contourAmt}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.65}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(contourAmt) => {
                onUpdateParams((p) => ({ ...p, contourAmt }));
                if (pLockLatch) onWriteStepPLock('fmDirt', contourAmt);
              }}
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
        </div>

        {/* 3. Dual Contours (Filter + Loudness) */}
        <div className="lg:col-span-4 rounded-xl border border-white/15 bg-black/40 p-2 flex flex-col justify-between">
          <div className="font-studio-mono text-[9.5px] font-bold text-amber-300 border-b border-white/10 pb-1">
            FILTER &amp; LOUDNESS CONTOURS
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-auto place-items-center py-1">
            <RotaryKnob
              label="FILT ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterAttack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.005}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(filterAttack) => onUpdateParams((p) => ({ ...p, filterAttack }))}
            />
            <RotaryKnob
              label="FILT DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterDecay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.42}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(filterDecay) => onUpdateParams((p) => ({ ...p, filterDecay }))}
            />
            <RotaryKnob
              label="FILT SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.filterSustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.28}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(filterSustain) => onUpdateParams((p) => ({ ...p, filterSustain }))}
            />
            <RotaryKnob
              label="LOUD ATK"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampAttack}
              min={0.002}
              max={1.5}
              step={0.005}
              defaultValue={0.004}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampAttack) => onUpdateParams((p) => ({ ...p, ampAttack }))}
            />
            <RotaryKnob
              label="LOUD DEC"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampDecay}
              min={0.03}
              max={2.5}
              step={0.01}
              defaultValue={0.45}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(ampDecay) => {
                onUpdateParams((p) => ({ ...p, ampDecay }));
                if (pLockLatch) onWriteStepPLock('ampDecay', ampDecay);
              }}
            />
            <RotaryKnob
              label="LOUD SUS"
              size={isExpanded ? 'lg' : 'md'}
              value={params.ampSustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.65}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(ampSustain) => onUpdateParams((p) => ({ ...p, ampSustain }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
