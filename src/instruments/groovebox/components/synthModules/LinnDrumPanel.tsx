/**
 * src/instruments/groovebox/components/synthModules/LinnDrumPanel.tsx
 *
 * Linn Electronics LinnDrum (LM-2) walnut, black & cream faceplate UI for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import {
  LINN_VOICE_META,
  type LinnDrumParams,
  type LinnVoiceId,
} from '../../audio/synthModules/LinnDrumModule';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

export const LinnDrumPanel: React.FC<SynthModulePanelProps<LinnDrumParams>> = ({
  track,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  const activeMeta =
    LINN_VOICE_META.find((v) => v.id === params.voice) ?? LINN_VOICE_META[0];

  const selectVoice = (voice: LinnVoiceId) => {
    onUpdateParams((p) => ({ ...p, voice }));
    onAuditionHit(track.index);
  };

  return (
    <div
      className={`h-full rounded-xl border-2 border-amber-700/50 bg-gradient-to-b from-[#211B17] via-[#171618] to-[#111113] flex flex-col justify-between gap-1.5 min-h-0 overflow-hidden ${
        isExpanded ? 'p-2.5' : 'p-1.5'
      }`}
    >
      {/* Walnut & Cream LinnDrum Header */}
      <div className="flex items-center justify-between gap-2 border-b border-amber-600/30 pb-1.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-950 font-studio-mono text-[11px] font-black tracking-wider">
            LINNDRUM
          </span>
          <div className="font-studio-mono text-xs font-bold tracking-wider text-amber-100">
            LM-2
          </div>
        </div>
        <div className="font-studio-mono text-[9px] text-stone-400">
          VOICE: <span className="text-white font-bold">{activeMeta.code} — {activeMeta.label.toUpperCase()}</span>
        </div>
      </div>

      {/* 12-Voice Selector Grid */}
      <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 shrink-0">
        {LINN_VOICE_META.map((v) => {
          const isSelected = params.voice === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => selectVoice(v.id)}
              className={`rounded-lg border px-1 py-1.5 flex flex-col items-center justify-between gap-1 cursor-pointer transition-all ${
                isSelected
                  ? 'border-amber-300 bg-stone-100/15 shadow-[0_0_10px_rgba(245,158,11,0.35)] -translate-y-0.5'
                  : 'border-white/15 bg-black/40 hover:bg-white/10'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isSelected ? 'bg-red-500 shadow-[0_0_6px_#ef4444]' : 'bg-stone-700'
                }`}
              />
              <span
                className="w-full h-1 rounded-sm"
                style={{ backgroundColor: v.color, opacity: isSelected ? 1 : 0.6 }}
              />
              <span className="font-studio-mono text-[10px] font-extrabold text-white">
                {v.code}
              </span>
              <span className="font-studio-mono text-[7.5px] text-stone-300 truncate max-w-full hidden sm:block">
                {v.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Knobs + Audition */}
      <div className="flex-1 min-h-0 rounded-xl border border-white/15 bg-black/35 p-2.5 flex flex-col justify-between gap-2">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 my-auto place-items-center">
          <RotaryKnob
            label="LEVEL"
            size="lg"
            value={params.level}
            min={0}
            max={1.5}
            step={0.01}
            defaultValue={1.0}
            accentColor="#F5F5F4"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(level) => onUpdateParams((p) => ({ ...p, level }))}
          />
          <RotaryKnob
            label="TUNING"
            size="lg"
            value={params.tune}
            min={-12}
            max={12}
            step={0.25}
            defaultValue={0}
            accentColor="#F59E0B"
            formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}st`}
            onChange={(tune) => onUpdateParams((p) => ({ ...p, tune }))}
          />
          <RotaryKnob
            label="TONE"
            size="lg"
            value={params.tone}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.62}
            accentColor="#38BDF8"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(tone) => {
              onUpdateParams((p) => ({ ...p, tone }));
              if (pLockLatch) onWriteStepPLock('cutoff', 80 * Math.pow(16000 / 80, tone));
            }}
          />
          <RotaryKnob
            label="DECAY"
            size="lg"
            value={params.decay}
            min={0.02}
            max={1}
            step={0.01}
            defaultValue={0.45}
            accentColor="#34D399"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(decay) => {
              onUpdateParams((p) => ({ ...p, decay }));
              if (pLockLatch) onWriteStepPLock('ampDecay', 0.04 + decay * 1.4);
            }}
          />
          <RotaryKnob
            label="8-BIT GRIT"
            size="lg"
            value={params.grit}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.35}
            accentColor="#EF4444"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(grit) => {
              onUpdateParams((p) => ({ ...p, grit }));
              if (pLockLatch) onWriteStepPLock('fmDirt', grit);
            }}
          />
          <RotaryKnob
            label="80s ROOM"
            size="lg"
            value={params.room}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.15}
            accentColor="#A78BFA"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(room) => onUpdateParams((p) => ({ ...p, room }))}
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 shrink-0">
          <span className="font-studio-mono text-[9.5px] text-stone-400">
            TIP: Crank 80s ROOM on Snare (SD) or Clap (CP) for classic gated 80s arena drums!
          </span>
        </div>
      </div>
    </div>
  );
};
