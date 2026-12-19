/**
 * src/instruments/groovebox/components/synthModules/Tr808Panel.tsx
 *
 * Roland TR-808 Rhythm Composer hardware-inspired faceplate panel for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import {
  TR808_VOICE_META,
  type Tr808Params,
  type Tr808VoiceId,
} from '../../audio/synthModules/Tr808Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

export const Tr808Panel: React.FC<SynthModulePanelProps<Tr808Params>> = ({
  track,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  const activeVoiceMeta =
    TR808_VOICE_META.find((v) => v.id === params.voice) ?? TR808_VOICE_META[0];

  const selectVoice = (voice: Tr808VoiceId) => {
    onUpdateParams((prev) => ({ ...prev, voice }));
    onAuditionHit(track.index);
  };

  return (
    <div
      className={`h-full rounded-xl border border-orange-500/30 bg-gradient-to-b from-[#1D1D22] via-[#17171B] to-[#111115] flex flex-col justify-between gap-1.5 min-h-0 overflow-hidden ${
        isExpanded ? 'p-2.5' : 'p-1.5'
      }`}
    >
      {/* Classic TR-808 Top Accent Stripe */}
      <div className="flex items-center justify-between gap-2 border-b border-orange-500/25 pb-1.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1">
            <span className="h-3 w-1.5 rounded-sm bg-red-500" />
            <span className="h-3 w-1.5 rounded-sm bg-orange-500" />
            <span className="h-3 w-1.5 rounded-sm bg-yellow-400" />
            <span className="h-3 w-1.5 rounded-sm bg-stone-200" />
          </div>
          <div className="font-studio-mono text-xs font-extrabold tracking-wider text-orange-400">
            TR-808 <span className="text-stone-300 font-normal">RHYTHM COMPOSER</span>
          </div>
        </div>
        <div className="font-studio-mono text-[9px] text-stone-400">
          VOICE: <span className="text-white font-bold">{activeVoiceMeta.code} — {activeVoiceMeta.label.toUpperCase()}</span>
        </div>
      </div>

      {/* Iconic 11-Voice Step Selector Keys */}
      <div className="grid grid-cols-11 gap-1.5 shrink-0">
        {TR808_VOICE_META.map((v) => {
          const isSelected = params.voice === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => selectVoice(v.id)}
              className={`rounded-lg border px-1 py-2 flex flex-col items-center justify-between gap-1 cursor-pointer transition-all ${
                isSelected
                  ? 'border-white bg-white/10 shadow-[0_0_12px_rgba(249,115,22,0.35)] -translate-y-0.5'
                  : 'border-white/10 bg-black/40 hover:bg-white/5'
              }`}
              title={`Select 808 ${v.label}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isSelected ? 'bg-red-500 shadow-[0_0_6px_#ef4444]' : 'bg-stone-700'
                }`}
              />
              <span
                className="w-full h-1.5 rounded-sm"
                style={{ backgroundColor: v.color, opacity: isSelected ? 1 : 0.65 }}
              />
              <span className="font-studio-mono text-[10px] font-extrabold text-white">
                {v.code}
              </span>
              <span className="font-studio-mono text-[8px] text-stone-400 truncate max-w-full hidden sm:block">
                {v.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Hardware Knobs + Audition Pad */}
      <div className="flex-1 min-h-0 rounded-xl border border-white/10 bg-black/35 p-2.5 flex flex-col justify-between gap-2">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 my-auto place-items-center">
          <RotaryKnob
            label="LEVEL"
            size="lg"
            value={params.level}
            min={0}
            max={1.5}
            step={0.01}
            defaultValue={1.0}
            accentColor={activeVoiceMeta.color}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(level) => onUpdateParams((prev) => ({ ...prev, level }))}
          />
          <RotaryKnob
            label="TONE"
            size="lg"
            value={params.tone}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.5}
            accentColor="#F97316"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(tone) => {
              onUpdateParams((prev) => ({ ...prev, tone }));
              if (pLockLatch) {
                onWriteStepPLock('cutoff', 80 * Math.pow(16000 / 80, tone));
              }
            }}
          />
          <RotaryKnob
            label="DECAY"
            size="lg"
            value={params.decay}
            min={0.02}
            max={1}
            step={0.01}
            defaultValue={0.5}
            accentColor="#EF4444"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(decay) => {
              onUpdateParams((prev) => ({ ...prev, decay }));
              if (pLockLatch) {
                onWriteStepPLock('ampDecay', 0.04 + decay * 1.4);
              }
            }}
          />
          <RotaryKnob
            label={activeVoiceMeta.snappyLabel}
            size="lg"
            value={params.snappy}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.6}
            accentColor="#FACC15"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(snappy) => {
              onUpdateParams((prev) => ({ ...prev, snappy }));
              if (pLockLatch) {
                onWriteStepPLock('fmDirt', snappy);
              }
            }}
          />
          <RotaryKnob
            label="TUNE"
            size="lg"
            value={params.tune}
            min={-12}
            max={12}
            step={0.25}
            defaultValue={0}
            accentColor="#E5E7EB"
            formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}st`}
            onChange={(tune) => onUpdateParams((prev) => ({ ...prev, tune }))}
          />
          <RotaryKnob
            label="ANALOG DRIVE"
            size="lg"
            value={params.drive}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.15}
            accentColor="#FB923C"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(drive) => onUpdateParams((prev) => ({ ...prev, drive }))}
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 shrink-0">
          <span className="font-studio-mono text-[9.5px] text-stone-400">
            {pLockLatch
              ? '🔒 P-LOCK LATCH: Turn TONE, DECAY, or SNAPPY to lock per-step automation'
              : 'TIP: Click a voice pad above to switch & preview the 808 voice.'}
          </span>
        </div>
      </div>
    </div>
  );
};
