import React, { useEffect, useState } from 'react';
import type { Language } from '../../../core/useTranslation';
import { RotaryKnob } from '../../../shared-ui/RotaryKnob';
import type { PlayheadListener } from '../audio/VoiceStudioAudioEngine';
import {
  BASS_PRESET_LABELS,
  CHORD_PRESET_LABELS,
  LEAD_PRESET_LABELS,
  vsT,
} from '../i18n/translations';
import type {
  BassSynthPreset,
  ChordSynthPreset,
  LeadSynthPreset,
  SongPatch,
  SongState,
} from '../state/types';

interface PlayheadStripProps {
  isPlaying: boolean;
  language: Language;
  subscribePlayhead: (cb: PlayheadListener) => () => void;
}

const PlayheadStrip: React.FC<PlayheadStripProps> = React.memo(
  ({ isPlaying, language, subscribePlayhead }) => {
    const [activeStep, setActiveStep] = useState(0);
    const [barNumber, setBarNumber] = useState(0);
    const [queued, setQueued] = useState(false);

    useEffect(() => {
      return subscribePlayhead((step, bar, hasPending) => {
        setActiveStep(step);
        setBarNumber(bar);
        setQueued(hasPending);
      });
    }, [subscribePlayhead]);

    const stepsRemaining = queued ? 16 - activeStep : 0;

    return (
      <div className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-studio-mono text-[9px] font-bold tracking-wider uppercase text-lime-400">
            {vsT(language, 'BAR', '小節')} {isPlaying ? barNumber + 1 : 1}
          </span>
          {queued && (
            <span className="vs-queued-badge px-2 py-0.5 rounded-full bg-lime-500/25 border border-lime-400/60 font-studio-mono text-[9px] font-bold text-lime-200">
              ⏳ {vsT(language, 'PATCH IN', '次小節まで')} {stepsRemaining}{' '}
              {vsT(language, 'STEPS', 'ステップ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-1 max-w-xl justify-end">
          {Array.from({ length: 16 }, (_, idx) => {
            const isCurrent = isPlaying && activeStep === idx;
            const isDownbeat = idx % 4 === 0;
            return (
              <div
                key={idx}
                className={`h-2 flex-1 rounded-xs transition-transform ${
                  isCurrent
                    ? 'bg-lime-400 scale-y-125 shadow-[0_0_8px_#84CC16]'
                    : isDownbeat
                      ? 'bg-white/25'
                      : 'bg-white/10'
                }`}
              />
            );
          })}
        </div>
      </div>
    );
  }
);

export interface TrackMuteMixerBarProps {
  songState: SongState;
  language: Language;
  subscribePlayhead: (cb: PlayheadListener) => () => void;
  onImmediatePatch: (patch: SongPatch) => void;
}

const CHORD_PRESETS: ReadonlyArray<ChordSynthPreset> = [
  'electricPiano',
  'warmPad',
  'analogBrass',
  'glassPluck',
];

const BASS_PRESETS: ReadonlyArray<BassSynthPreset> = [
  'subBass',
  'acidBass',
  'fmDonk',
  'reeseBass',
];

const LEAD_PRESETS: ReadonlyArray<LeadSynthPreset> = [
  'pluck',
  'syncLead',
  'bellFm',
  'softFlute',
];

export const TrackMuteMixerBar: React.FC<TrackMuteMixerBarProps> = ({
  songState,
  language,
  subscribePlayhead,
  onImmediatePatch,
}) => {
  const { mutes, volumes } = songState.tracks;
  const sd = songState.soundDesign;
  const vis = songState.visuals;

  return (
    <div className="vs-panel shrink-0 border-x-0 border-b-0 flex flex-col">
      <PlayheadStrip
        isPlaying={songState.transport.isPlaying}
        language={language}
        subscribePlayhead={subscribePlayhead}
      />

      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
        {/* 4 Track Strips (Drums, Bass, Chords, Lead) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 min-w-[280px]">
          {/* DRUMS */}
          <div className="vs-card rounded-lg px-2.5 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[10px] font-black tracking-wider text-amber-400">
                {vsT(language, 'DRUMS', 'ドラム')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { drums: !mutes.drums } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[9px] font-bold cursor-pointer border ${
                  mutes.drums
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.drums ? vsT(language, 'MUTED', '消音') : vsT(language, 'ON', 'ON')}
              </button>
            </div>
            <span className="font-studio-mono text-[9px] text-gray-400 truncate">
              {vsT(language, '808/909 Kit (4-Voice)', '808/909 4音キット')}
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volumes.drums}
              aria-label="Drums Volume"
              onChange={(e) =>
                onImmediatePatch({
                  volumes: { drums: parseFloat(e.target.value) },
                })
              }
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* BASSLINE */}
          <div className="vs-card rounded-lg px-2.5 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[10px] font-black tracking-wider text-cyan-400">
                {vsT(language, 'BASS', 'ベース')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { bassline: !mutes.bassline } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[9px] font-bold cursor-pointer border ${
                  mutes.bassline
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.bassline
                  ? vsT(language, 'MUTED', '消音')
                  : vsT(language, 'ON', 'ON')}
              </button>
            </div>
            <select
              value={sd.bassPreset}
              aria-label="Bass Preset"
              onChange={(e) =>
                onImmediatePatch({
                  soundDesign: {
                    bassPreset: e.target.value as BassSynthPreset,
                  },
                })
              }
              className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 font-studio-mono text-[9px] text-gray-200 cursor-pointer"
            >
              {BASS_PRESETS.map((p) => (
                <option key={p} value={p} className="bg-slate-900 text-white">
                  {BASS_PRESET_LABELS[p][language]}
                </option>
              ))}
            </select>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volumes.bassline}
              aria-label="Bass Volume"
              onChange={(e) =>
                onImmediatePatch({
                  volumes: { bassline: parseFloat(e.target.value) },
                })
              }
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* CHORDS */}
          <div className="vs-card rounded-lg px-2.5 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[10px] font-black tracking-wider text-purple-400">
                {vsT(language, 'CHORDS', 'コード')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { chords: !mutes.chords } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[9px] font-bold cursor-pointer border ${
                  mutes.chords
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.chords
                  ? vsT(language, 'MUTED', '消音')
                  : vsT(language, 'ON', 'ON')}
              </button>
            </div>
            <select
              value={sd.chordPreset}
              aria-label="Chord Preset"
              onChange={(e) =>
                onImmediatePatch({
                  soundDesign: {
                    chordPreset: e.target.value as ChordSynthPreset,
                  },
                })
              }
              className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 font-studio-mono text-[9px] text-gray-200 cursor-pointer"
            >
              {CHORD_PRESETS.map((p) => (
                <option key={p} value={p} className="bg-slate-900 text-white">
                  {CHORD_PRESET_LABELS[p][language]}
                </option>
              ))}
            </select>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volumes.chords}
              aria-label="Chords Volume"
              onChange={(e) =>
                onImmediatePatch({
                  volumes: { chords: parseFloat(e.target.value) },
                })
              }
              className="w-full accent-purple-400 cursor-pointer"
            />
          </div>

          {/* LEAD / MELODY */}
          <div className="vs-card rounded-lg px-2.5 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[10px] font-black tracking-wider text-pink-400">
                {vsT(language, 'LEAD', 'リード')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { melody: !mutes.melody } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[9px] font-bold cursor-pointer border ${
                  mutes.melody
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.melody
                  ? vsT(language, 'MUTED', '消音')
                  : vsT(language, 'ON', 'ON')}
              </button>
            </div>
            <select
              value={sd.leadPreset}
              aria-label="Lead Preset"
              onChange={(e) =>
                onImmediatePatch({
                  soundDesign: {
                    leadPreset: e.target.value as LeadSynthPreset,
                  },
                })
              }
              className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 font-studio-mono text-[9px] text-gray-200 cursor-pointer"
            >
              {LEAD_PRESETS.map((p) => (
                <option key={p} value={p} className="bg-slate-900 text-white">
                  {LEAD_PRESET_LABELS[p][language]}
                </option>
              ))}
            </select>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volumes.melody}
              aria-label="Lead Volume"
              onChange={(e) =>
                onImmediatePatch({
                  volumes: { melody: parseFloat(e.target.value) },
                })
              }
              className="w-full accent-pink-400 cursor-pointer"
            />
          </div>
        </div>

        {/* 5 Tactile Macro Knobs (Cutoff, Reso, Delay, Reverb, 3D React) */}
        <div className="flex items-center gap-3 px-2 py-0.5 vs-card rounded-lg">
          <RotaryKnob
            size="sm"
            label={vsT(language, 'CUTOFF', 'フィルター')}
            value={sd.filterCutoff}
            min={180}
            max={14000}
            step={20}
            defaultValue={4600}
            accentColor="#84CC16"
            formatValue={(v) =>
              v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`
            }
            onChange={(val) =>
              onImmediatePatch({ soundDesign: { filterCutoff: val } })
            }
          />
          <RotaryKnob
            size="sm"
            label={vsT(language, 'RESO', 'レゾナンス')}
            value={sd.filterResonance}
            min={0.5}
            max={12}
            step={0.1}
            defaultValue={2.1}
            accentColor="#22D3EE"
            formatValue={(v) => v.toFixed(1)}
            onChange={(val) =>
              onImmediatePatch({ soundDesign: { filterResonance: val } })
            }
          />
          <RotaryKnob
            size="sm"
            label={vsT(language, 'DELAY', 'ディレイ')}
            value={sd.delaySend}
            min={0}
            max={0.75}
            step={0.01}
            defaultValue={0.32}
            accentColor="#38BDF8"
            formatValue={(v) => `${Math.round((v / 0.75) * 100)}%`}
            onChange={(val) =>
              onImmediatePatch({ soundDesign: { delaySend: val } })
            }
          />
          <RotaryKnob
            size="sm"
            label={vsT(language, 'REVERB', 'リバーブ')}
            value={sd.reverbWet}
            min={0}
            max={0.8}
            step={0.01}
            defaultValue={0.34}
            accentColor="#A855F7"
            formatValue={(v) => `${Math.round((v / 0.8) * 100)}%`}
            onChange={(val) =>
              onImmediatePatch({ soundDesign: { reverbWet: val } })
            }
          />
          <RotaryKnob
            size="sm"
            label={vsT(language, '3D REACT', '3D感度')}
            value={vis.reactivity}
            min={0.1}
            max={2.0}
            step={0.05}
            defaultValue={1.15}
            accentColor="#F43F5E"
            formatValue={(v) => `${v.toFixed(2)}×`}
            onChange={(val) =>
              onImmediatePatch({ visuals: { reactivity: val } })
            }
          />
        </div>
      </div>
    </div>
  );
};
