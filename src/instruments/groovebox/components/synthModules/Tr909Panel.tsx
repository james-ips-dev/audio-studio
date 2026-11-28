/**
 * src/instruments/groovebox/components/synthModules/Tr909Panel.tsx
 *
 * Roland TR-909 Rhythm Composer hardware-inspired faceplate panel for Groovebox.
 */

import React from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import {
  TR909_VOICE_META,
  type Tr909Params,
  type Tr909VoiceId,
} from '../../audio/synthModules/Tr909Module';
import type { SynthModulePanelProps } from '../../audio/synthModules/types';

interface Tr909Preset {
  name: string;
  patch: Partial<Tr909Params>;
}

const TR909_PRESETS: Tr909Preset[] = [
  { name: 'Classic 909', patch: { tune: 0, attack: 0.65, tone: 0.6, decay: 0.45, drive: 0.16 } },
  { name: 'Warehouse Techno', patch: { tune: -2, attack: 0.9, tone: 0.48, decay: 0.65, drive: 0.55 } },
  { name: '90s House Punch', patch: { tune: 1, attack: 0.78, tone: 0.76, decay: 0.36, drive: 0.28 } },
  { name: 'Lo-Fi Grit 909', patch: { tune: -1, attack: 0.55, tone: 0.35, decay: 0.52, drive: 0.85 } },
];

export const Tr909Panel: React.FC<SynthModulePanelProps<Tr909Params>> = ({
  track,
  isExpanded = false,
  pLockLatch,
  params,
  onUpdateParams,
  onWriteStepPLock,
  onAuditionHit,
}) => {
  const activeVoiceMeta =
    TR909_VOICE_META.find((v) => v.id === params.voice) ?? TR909_VOICE_META[0];

  const selectVoice = (voice: Tr909VoiceId) => {
    onUpdateParams((prev) => ({ ...prev, voice }));
    onAuditionHit(track.index);
  };

  return (
    <div
      className={`h-full rounded-xl border border-slate-400/30 bg-gradient-to-b from-[#2A2D35] via-[#20232B] to-[#171920] flex flex-col justify-between gap-2 ${
        isExpanded ? 'p-3.5' : 'p-2.5'
      }`}
    >
      {/* Classic TR-909 Silver/Orange Header + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-500/30 pb-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1">
            <span className="h-3.5 w-2 rounded-sm bg-orange-600" />
            <span className="h-3.5 w-2 rounded-sm bg-slate-300" />
          </div>
          <div>
            <div className="font-studio-mono text-xs font-extrabold tracking-wider text-slate-100">
              TR-909 <span className="text-orange-500 font-bold">RHYTHM COMPOSER</span>
            </div>
            <div className="font-studio-mono text-[9px] text-slate-400">
              ACTIVE VOICE:{' '}
              <span className="text-white font-bold">
                {activeVoiceMeta.code} — {activeVoiceMeta.label.toUpperCase()}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {TR909_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                onUpdateParams((prev) => ({ ...prev, ...preset.patch }));
                onAuditionHit(track.index);
              }}
              className="px-2 py-1 rounded bg-white/10 hover:bg-orange-600/25 border border-white/15 hover:border-orange-500/60 font-studio-mono text-[9px] font-bold text-slate-100 cursor-pointer transition-colors"
            >
              {preset.name}
            </button>
          ))}

          <button
            type="button"
            onClick={() =>
              onUpdateParams((prev) => ({ ...prev, keyTrack: !prev.keyTrack }))
            }
            className={`px-2 py-1 rounded border font-studio-mono text-[9px] font-bold cursor-pointer ${
              params.keyTrack
                ? 'bg-orange-500 text-black border-orange-400'
                : 'bg-black/45 text-slate-300 border-white/15 hover:text-white'
            }`}
            title="Track incoming MIDI notes chromatically"
          >
            🎹 KEY TRACK {params.keyTrack ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* 11-Voice TR-909 Instrument Keys */}
      <div className="grid grid-cols-11 gap-1.5 shrink-0">
        {TR909_VOICE_META.map((v) => {
          const isSelected = params.voice === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => selectVoice(v.id)}
              className={`rounded-lg border px-1 py-2 flex flex-col items-center justify-between gap-1 cursor-pointer transition-all ${
                isSelected
                  ? 'border-orange-400 bg-slate-700/60 shadow-[0_0_12px_rgba(234,88,12,0.4)] -translate-y-0.5'
                  : 'border-white/15 bg-black/35 hover:bg-white/10'
              }`}
              title={`Select 909 ${v.label}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isSelected ? 'bg-orange-500 shadow-[0_0_6px_#f97316]' : 'bg-slate-700'
                }`}
              />
              <span
                className="w-full h-1.5 rounded-sm"
                style={{ backgroundColor: v.accent, opacity: isSelected ? 1 : 0.6 }}
              />
              <span className="font-studio-mono text-[10px] font-extrabold text-white">
                {v.code}
              </span>
              <span className="font-studio-mono text-[8px] text-slate-300 truncate max-w-full hidden sm:block">
                {v.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Hardware Knobs + Audition Pad */}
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
            accentColor="#E2E8F0"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(level) => onUpdateParams((prev) => ({ ...prev, level }))}
          />
          <RotaryKnob
            label="TUNE"
            size="lg"
            value={params.tune}
            min={-12}
            max={12}
            step={0.25}
            defaultValue={0}
            accentColor="#94A3B8"
            formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}st`}
            onChange={(tune) => onUpdateParams((prev) => ({ ...prev, tune }))}
          />
          <RotaryKnob
            label={activeVoiceMeta.attackLabel}
            size="lg"
            value={params.attack}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.65}
            accentColor="#EA580C"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(attack) => {
              onUpdateParams((prev) => ({ ...prev, attack }));
              if (pLockLatch) {
                onWriteStepPLock('fmDirt', attack);
              }
            }}
          />
          <RotaryKnob
            label={activeVoiceMeta.toneLabel}
            size="lg"
            value={params.tone}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.6}
            accentColor="#38BDF8"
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
            defaultValue={0.45}
            accentColor="#F97316"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(decay) => {
              onUpdateParams((prev) => ({ ...prev, decay }));
              if (pLockLatch) {
                onWriteStepPLock('ampDecay', 0.04 + decay * 1.4);
              }
            }}
          />
          <RotaryKnob
            label="CRUNCH DRIVE"
            size="lg"
            value={params.drive}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.18}
            accentColor="#F59E0B"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(drive) => onUpdateParams((prev) => ({ ...prev, drive }))}
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2 shrink-0">
          <span className="font-studio-mono text-[9.5px] text-slate-400">
            {pLockLatch
              ? '🔒 P-LOCK LATCH: Turn ATTACK, TONE, or DECAY to lock per-step automation'
              : 'TIP: Mix TR-808 sub kicks with TR-909 crisp hats, claps & punchy snares across tracks!'}
          </span>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAuditionHit(track.index);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 font-studio-mono text-[10px] font-extrabold text-white cursor-pointer shadow-lg shrink-0"
          >
            🥁 TRIGGER {activeVoiceMeta.code}
          </button>
        </div>
      </div>
    </div>
  );
};
