/**
 * src/instruments/groovebox/components/synthModules/Tb303Panel.tsx
 *
 * Roland TB-303 Computer Controlled Bass Line faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { Tb303Params } from '../../audio/synthModules/Tb303Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

export const Tb303Panel: React.FC<SynthModulePanelProps<Tb303Params>> = ({
  project,
  track,
  engine,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
}) => {
  const triggerAccentTest = () => {
    const midi = 36 + project.rootNote;
    engine.triggerLiveNote(track.index, midi, 0.98, 0.26);
  };

  return (
    <div
      className={`h-full rounded-xl border border-slate-300/30 bg-gradient-to-b from-[#2B303A] via-[#1E222B] to-[#14171E] flex flex-col justify-between gap-1.5 min-h-0 overflow-hidden ${
        isExpanded ? 'p-2.5' : 'p-1.5'
      }`}
    >
      {/* TB-303 Waveform Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-300/20 pb-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <div className="px-2 py-0.5 rounded bg-slate-200 text-slate-900 font-studio-mono text-[11px] font-black tracking-wider">
            TB-303
          </div>
          <div className="flex rounded-lg overflow-hidden border border-white/15 bg-black/50 font-studio-mono text-[9px] font-bold">
            <button
              type="button"
              onClick={() => onUpdateParams((prev) => ({ ...prev, waveform: 'sawtooth' }))}
              className={`px-2 py-1 cursor-pointer ${
                params.waveform === 'sawtooth'
                  ? 'bg-sky-400 text-black'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              ◢ SAW
            </button>
            <button
              type="button"
              onClick={() => onUpdateParams((prev) => ({ ...prev, waveform: 'square' }))}
              className={`px-2 py-1 cursor-pointer ${
                params.waveform === 'square'
                  ? 'bg-sky-400 text-black'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              ⊓ SQR
            </button>
          </div>
        </div>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            triggerAccentTest();
          }}
          className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 font-studio-mono text-[9.5px] font-extrabold text-white cursor-pointer shadow"
        >
          ⚡ ACCENT
        </button>
      </div>

      {/* Iconic 303 Knob Row */}
      <div className="flex-1 min-h-0 rounded-xl border border-white/15 bg-black/35 p-2.5 flex flex-col justify-between gap-2">
        <div className="grid grid-cols-3 sm:grid-cols-7 gap-2.5 my-auto place-items-center">
          <RotaryKnob
            label="TUNING"
            size="lg"
            value={params.tuning}
            min={-12}
            max={12}
            step={0.25}
            defaultValue={0}
            accentColor="#CBD5E1"
            formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}st`}
            onChange={(tuning) => onUpdateParams((prev) => ({ ...prev, tuning }))}
          />
          <RotaryKnob
            label="CUTOFF FREQ"
            size="lg"
            value={params.cutoff}
            min={40}
            max={6500}
            step={5}
            defaultValue={380}
            accentColor="#38BDF8"
            formatValue={(v) => `${Math.round(v)}Hz`}
            onChange={(cutoff) => {
              onUpdateParams((prev) => ({ ...prev, cutoff }));
              if (pLockLatch) onWriteStepPLock('cutoff', cutoff);
            }}
          />
          <RotaryKnob
            label="RESONANCE"
            size="lg"
            value={params.resonance}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.68}
            accentColor="#22D3EE"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(resonance) => {
              onUpdateParams((prev) => ({ ...prev, resonance }));
              if (pLockLatch) onWriteStepPLock('resonance', 0.5 + resonance * 14);
            }}
          />
          <RotaryKnob
            label="ENV MOD"
            size="lg"
            value={params.envMod}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.72}
            accentColor="#FACC15"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(envMod) => {
              onUpdateParams((prev) => ({ ...prev, envMod }));
              if (pLockLatch) onWriteStepPLock('fmDirt', envMod);
            }}
          />
          <RotaryKnob
            label="DECAY"
            size="lg"
            value={params.decay}
            min={0.05}
            max={1}
            step={0.01}
            defaultValue={0.42}
            accentColor="#34D399"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(decay) => {
              onUpdateParams((prev) => ({ ...prev, decay }));
              if (pLockLatch) onWriteStepPLock('ampDecay', 0.08 + decay * 1.5);
            }}
          />
          <RotaryKnob
            label="ACCENT"
            size="lg"
            value={params.accent}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.65}
            accentColor="#F43F5E"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(accent) => onUpdateParams((prev) => ({ ...prev, accent }))}
          />
          <RotaryKnob
            label="ACID DRIVE"
            size="lg"
            value={params.overdrive}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.25}
            accentColor="#FB923C"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(overdrive) => onUpdateParams((prev) => ({ ...prev, overdrive }))}
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 shrink-0">
          <span className="font-studio-mono text-[9.5px] text-slate-400">
            {pLockLatch
              ? '🔒 P-LOCK LATCH: Turn CUTOFF, RESONANCE, ENV MOD, or DECAY to lock per step'
              : 'TIP: High step velocities trigger Accent squelch; Ties/Glide trigger 303 slides.'}
          </span>
        </div>
      </div>
    </div>
  );
};
