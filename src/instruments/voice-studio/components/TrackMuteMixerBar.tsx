import React, { useEffect, useState } from 'react';
import type { Language } from '../../../core/useTranslation';
import { RotaryKnob } from '../../../shared-ui/RotaryKnob';
import type { PlayheadListener } from '../audio/VoiceStudioAudioEngine';
import {
  DRUM_ENGINE_LABELS,
  MELODIC_ENGINE_LABELS,
  TTS_VOICE_LABELS,
  vsT,
} from '../i18n/translations';
import type {
  ArpMode,
  ArpRate,
  ArpTarget,
  DelayStyle,
  DrumEngineId,
  DrumPercVoice,
  MasterFilterType,
  MelodicEngineId,
  SongPatch,
  SongState,
  TtsVoiceName,
  VocalChopMode,
} from '../state/types';

interface PlayheadStripProps {
  isPlaying: boolean;
  language: Language;
  arpSummary: string | null;
  fxSummary: string | null;
  subscribePlayhead: (cb: PlayheadListener) => () => void;
}

const PlayheadStrip: React.FC<PlayheadStripProps> = React.memo(
  ({ isPlaying, language, arpSummary, fxSummary, subscribePlayhead }) => {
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
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 border-b border-white/10">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-studio-mono text-[9px] font-bold tracking-wider uppercase text-lime-400">
            {vsT(language, 'BAR', '小節')} {isPlaying ? barNumber + 1 : 1}
          </span>
          {arpSummary && (
            <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 font-studio-mono text-[8.5px] font-bold text-cyan-200">
              🎹 {arpSummary}
            </span>
          )}
          {fxSummary && (
            <span className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-400/40 font-studio-mono text-[8.5px] font-bold text-purple-200">
              ⚡ {fxSummary}
            </span>
          )}
          {queued && (
            <span className="vs-queued-badge px-2 py-0.5 rounded-full bg-lime-500/25 border border-lime-400/60 font-studio-mono text-[9px] font-bold text-lime-200">
              ⏳ {vsT(language, 'PATCH IN', '次小節まで')} {stepsRemaining}{' '}
              {vsT(language, 'STEPS', 'ステップ')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-1 min-w-[180px] max-w-lg justify-end">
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

const DRUM_ENGINES: ReadonlyArray<DrumEngineId> = [
  'tr-909',
  'tr-808',
  'linndrum',
  'pro-synth',
];

const MELODIC_ENGINES: ReadonlyArray<MelodicEngineId> = [
  'tb-303',
  'sh-101',
  'minimoog-d',
  'bass-station-2',
  'juno-106',
  'jupiter-8',
  'prophet-5',
  'oberheim-obxa',
  'korg-ms20',
  'korg-ms2000',
  'arp-odyssey',
  'yamaha-dx7',
  'pro-synth',
];

const TTS_VOICES: ReadonlyArray<TtsVoiceName> = [
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
  'Aoede',
  'Zephyr',
];

const VOCAL_RHYTHM_PRESETS: ReadonlyArray<{
  labelEn: string;
  labelJa: string;
  steps: number[];
  mode: VocalChopMode;
}> = [
  {
    labelEn: 'Off',
    labelJa: 'OFF',
    steps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    mode: 'oneshot',
  },
  {
    labelEn: 'Drop (1)',
    labelJa: '1拍目',
    steps: [0.95, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    mode: 'oneshot',
  },
  {
    labelEn: '4-Chop',
    labelJa: '4分割チョップ',
    steps: [0.95, 0, 0, 0.82, 0, 0, 0.88, 0, 0.92, 0, 0, 0, 0.85, 0, 0.76, 0],
    mode: 'sliced',
  },
];

export interface TrackMuteMixerBarProps {
  songState: SongState;
  language: Language;
  isVocalBusy: boolean;
  hasAiVocalCached: boolean;
  subscribePlayhead: (cb: PlayheadListener) => () => void;
  onImmediatePatch: (patch: SongPatch) => void;
  onGenerateAndAuditionVocal: (phrase: string, voice: TtsVoiceName) => void;
}

export const TrackMuteMixerBar: React.FC<TrackMuteMixerBarProps> = ({
  songState,
  language,
  isVocalBusy,
  hasAiVocalCached,
  subscribePlayhead,
  onImmediatePatch,
  onGenerateAndAuditionVocal,
}) => {
  const { mutes, volumes, vocals } = songState.tracks;
  const { engines, synthParams, arp, fx, soundDesign: sd, visuals: vis } = songState;

  const [vocalDraft, setVocalDraft] = useState(vocals.phrase);
  useEffect(() => {
    const nextPhrase = vocals.phrase;
    queueMicrotask(() => setVocalDraft(nextPhrase));
  }, [vocals.phrase]);

  const activeVocalHits = vocals.steps.filter((v) => v > 0.02).length;

  const arpSummary = arp.enabled
    ? `ARP ${arp.target.toUpperCase()} • ${arp.mode} ${arp.rate} (${arp.octaves}oct)`
    : null;

  const activeFxTags: string[] = [];
  if (fx.filterType !== 'lowpass') activeFxTags.push(fx.filterType.toUpperCase());
  if (fx.drive >= 0.02) activeFxTags.push(`DRV ${Math.round(fx.drive * 100)}%`);
  if (fx.bitcrush >= 0.02) activeFxTags.push(`CRUSH ${Math.round(fx.bitcrush * 100)}%`);
  if (fx.phaserWet >= 0.02) activeFxTags.push(`PHASER`);
  if (fx.flangerWet >= 0.02) activeFxTags.push(`FLANGER`);
  if (fx.delayMode === 'tapeEcho') activeFxTags.push(`TAPE ECHO`);
  const fxSummary = activeFxTags.length > 0 ? activeFxTags.join(' • ') : null;

  return (
    <div className="vs-panel shrink-0 border-x-0 border-b-0 flex flex-col">
      <PlayheadStrip
        isPlaying={songState.transport.isPlaying}
        language={language}
        arpSummary={arpSummary}
        fxSummary={fxSummary}
        subscribePlayhead={subscribePlayhead}
      />

      {/* Arp & Insert FX Control Strip */}
      <div className="px-3 py-1 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[9px] font-studio-mono">
        {/* Arpeggiator Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onImmediatePatch({ arp: { enabled: !arp.enabled } })}
            className={`px-2 py-0.5 rounded border font-bold cursor-pointer ${
              arp.enabled
                ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                : 'bg-white/5 border-white/15 opacity-75 hover:opacity-100'
            }`}
          >
            🎹 ARP: {arp.enabled ? 'ON' : 'OFF'}
          </button>
          <select
            value={arp.target}
            aria-label="Arp Target"
            onChange={(e) =>
              onImmediatePatch({ arp: { target: e.target.value as ArpTarget } })
            }
            className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 cursor-pointer"
          >
            <option value="chords" className="bg-slate-900 text-white">
              {vsT(language, 'Chords', 'コード')}
            </option>
            <option value="melody" className="bg-slate-900 text-white">
              {vsT(language, 'Lead', 'リード')}
            </option>
          </select>
          <select
            value={arp.mode}
            aria-label="Arp Mode"
            onChange={(e) =>
              onImmediatePatch({ arp: { mode: e.target.value as ArpMode } })
            }
            className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 cursor-pointer"
          >
            <option value="up" className="bg-slate-900 text-white">Up</option>
            <option value="down" className="bg-slate-900 text-white">Down</option>
            <option value="upDown" className="bg-slate-900 text-white">Up/Down</option>
            <option value="random" className="bg-slate-900 text-white">Random</option>
          </select>
          <select
            value={arp.rate}
            aria-label="Arp Rate"
            onChange={(e) =>
              onImmediatePatch({ arp: { rate: e.target.value as ArpRate } })
            }
            className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 cursor-pointer"
          >
            <option value="8n" className="bg-slate-900 text-white">1/8</option>
            <option value="16n" className="bg-slate-900 text-white">1/16</option>
            <option value="32n" className="bg-slate-900 text-white">1/32</option>
          </select>
          <select
            value={arp.octaves}
            aria-label="Arp Octaves"
            onChange={(e) =>
              onImmediatePatch({
                arp: { octaves: parseInt(e.target.value, 10) as 1 | 2 | 3 },
              })
            }
            className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 cursor-pointer"
          >
            <option value={1} className="bg-slate-900 text-white">1 Oct</option>
            <option value={2} className="bg-slate-900 text-white">2 Oct</option>
            <option value={3} className="bg-slate-900 text-white">3 Oct</option>
          </select>
        </div>

        {/* Filter Mode, Delay Style & Modulation FX Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={fx.filterType}
            aria-label="Filter Type"
            onChange={(e) =>
              onImmediatePatch({
                fx: { filterType: e.target.value as MasterFilterType },
              })
            }
            className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 cursor-pointer"
          >
            <option value="lowpass" className="bg-slate-900 text-white">LPF</option>
            <option value="highpass" className="bg-slate-900 text-white">HPF</option>
            <option value="bandpass" className="bg-slate-900 text-white">BPF</option>
          </select>

          <select
            value={fx.delayMode}
            aria-label="Delay Style"
            onChange={(e) =>
              onImmediatePatch({
                fx: { delayMode: e.target.value as DelayStyle },
              })
            }
            className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 cursor-pointer"
          >
            <option value="pingPong" className="bg-slate-900 text-white">
              Ping-Pong
            </option>
            <option value="tapeEcho" className="bg-slate-900 text-white">
              Tape Echo
            </option>
          </select>

          <button
            type="button"
            onClick={() =>
              onImmediatePatch({
                fx: { phaserWet: fx.phaserWet >= 0.05 ? 0 : 0.36 },
              })
            }
            className={`px-2 py-0.5 rounded border font-bold cursor-pointer ${
              fx.phaserWet >= 0.05
                ? 'bg-purple-500/25 border-purple-400/60 text-purple-200'
                : 'bg-white/5 border-white/15 opacity-75'
            }`}
          >
            PHASER
          </button>

          <button
            type="button"
            onClick={() =>
              onImmediatePatch({
                fx: { flangerWet: fx.flangerWet >= 0.05 ? 0 : 0.34 },
              })
            }
            className={`px-2 py-0.5 rounded border font-bold cursor-pointer ${
              fx.flangerWet >= 0.05
                ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                : 'bg-white/5 border-white/15 opacity-75'
            }`}
          >
            FLANGER
          </button>
        </div>
      </div>

      {/* 5 Hardware Track Strips + 7 Macro Knobs */}
      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 flex-1 min-w-[300px]">
          {/* 1. DRUMS (TR-909, TR-808, LinnDrum, ProSynth) */}
          <div className="vs-card rounded-lg px-2 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[9.5px] font-black tracking-wider text-amber-400">
                {vsT(language, 'DRUMS', 'ドラム')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { drums: !mutes.drums } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[8.5px] font-bold cursor-pointer border ${
                  mutes.drums
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.drums ? vsT(language, 'MUTE', '消音') : 'ON'}
              </button>
            </div>
            <div className="flex items-center gap-1">
              <select
                value={engines.drums}
                aria-label="Drum Machine Engine"
                onChange={(e) =>
                  onImmediatePatch({
                    engines: { drums: e.target.value as DrumEngineId },
                  })
                }
                className="flex-1 min-w-0 bg-black/35 border border-white/10 rounded px-1 py-0.5 font-studio-mono text-[8.5px] cursor-pointer"
              >
                {DRUM_ENGINES.map((eng) => (
                  <option key={eng} value={eng} className="bg-slate-900 text-white">
                    {DRUM_ENGINE_LABELS[eng]}
                  </option>
                ))}
              </select>
              <select
                value={synthParams.drums.percVoice ?? 'cp'}
                aria-label="Percussion Accent Voice"
                title="4th Drum Lane Voice"
                onChange={(e) =>
                  onImmediatePatch({
                    synthParams: {
                      drums: { percVoice: e.target.value as DrumPercVoice },
                    },
                  })
                }
                className="w-12 bg-black/35 border border-white/10 rounded px-1 py-0.5 font-studio-mono text-[8.5px] cursor-pointer"
              >
                <option value="cp" className="bg-slate-900 text-white">CP</option>
                <option value="cb" className="bg-slate-900 text-white">CB</option>
                <option value="rs" className="bg-slate-900 text-white">RS</option>
                <option value="tamb" className="bg-slate-900 text-white">TB</option>
                <option value="rd" className="bg-slate-900 text-white">RD</option>
              </select>
            </div>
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

          {/* 2. BASSLINE (All 13 Groovebox Synths) */}
          <div className="vs-card rounded-lg px-2 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[9.5px] font-black tracking-wider text-cyan-400">
                {vsT(language, 'BASS', 'ベース')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { bassline: !mutes.bassline } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[8.5px] font-bold cursor-pointer border ${
                  mutes.bassline
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.bassline ? vsT(language, 'MUTE', '消音') : 'ON'}
              </button>
            </div>
            <select
              value={engines.bassline}
              aria-label="Bass Synth Engine"
              onChange={(e) =>
                onImmediatePatch({
                  engines: { bassline: e.target.value as MelodicEngineId },
                })
              }
              className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 font-studio-mono text-[8.5px] cursor-pointer"
            >
              {MELODIC_ENGINES.map((eng) => (
                <option key={eng} value={eng} className="bg-slate-900 text-white">
                  {MELODIC_ENGINE_LABELS[eng]}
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

          {/* 3. CHORDS (All 13 Groovebox Synths) */}
          <div className="vs-card rounded-lg px-2 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[9.5px] font-black tracking-wider text-purple-400">
                {vsT(language, 'CHORDS', 'コード')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { chords: !mutes.chords } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[8.5px] font-bold cursor-pointer border ${
                  mutes.chords
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.chords ? vsT(language, 'MUTE', '消音') : 'ON'}
              </button>
            </div>
            <select
              value={engines.chords}
              aria-label="Chords Synth Engine"
              onChange={(e) =>
                onImmediatePatch({
                  engines: { chords: e.target.value as MelodicEngineId },
                })
              }
              className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 font-studio-mono text-[8.5px] cursor-pointer"
            >
              {MELODIC_ENGINES.map((eng) => (
                <option key={eng} value={eng} className="bg-slate-900 text-white">
                  {MELODIC_ENGINE_LABELS[eng]}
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

          {/* 4. LEAD / MELODY (All 13 Groovebox Synths) */}
          <div className="vs-card rounded-lg px-2 py-1.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-studio-mono text-[9.5px] font-black tracking-wider text-pink-400">
                {vsT(language, 'LEAD', 'リード')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onImmediatePatch({ mutes: { melody: !mutes.melody } })
                }
                className={`px-1.5 py-0.5 rounded font-studio-mono text-[8.5px] font-bold cursor-pointer border ${
                  mutes.melody
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                }`}
              >
                {mutes.melody ? vsT(language, 'MUTE', '消音') : 'ON'}
              </button>
            </div>
            <select
              value={engines.melody}
              aria-label="Lead Synth Engine"
              onChange={(e) =>
                onImmediatePatch({
                  engines: { melody: e.target.value as MelodicEngineId },
                })
              }
              className="bg-black/35 border border-white/10 rounded px-1.5 py-0.5 font-studio-mono text-[8.5px] cursor-pointer"
            >
              {MELODIC_ENGINES.map((eng) => (
                <option key={eng} value={eng} className="bg-slate-900 text-white">
                  {MELODIC_ENGINE_LABELS[eng]}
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

          {/* 5. GEMINI TTS VOCAL CHOPS */}
          <div className="vs-card rounded-lg px-2 py-1.5 flex flex-col gap-1 col-span-2 sm:col-span-1 min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className="font-studio-mono text-[9.5px] font-black tracking-wider text-emerald-400 flex items-center gap-1 min-w-0 truncate">
                <span className="truncate">{vsT(language, 'VOCALS', 'ボーカル')}</span>
                <span className="text-[8px] opacity-75 shrink-0">
                  ({hasAiVocalCached ? 'TTS' : 'VOC'}•{activeVocalHits})
                </span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={isVocalBusy}
                  onClick={() =>
                    onGenerateAndAuditionVocal(
                      vocalDraft.trim() || vocals.phrase,
                      vocals.voice
                    )
                  }
                  title={vsT(
                    language,
                    'Generate with Gemini TTS & Audition Vocal Chop',
                    'Gemini TTSで音声生成＆試聴'
                  )}
                  className="px-1.5 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 font-studio-mono text-[8px] font-bold cursor-pointer disabled:opacity-45"
                >
                  {isVocalBusy ? '⏳' : '🔊'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onImmediatePatch({ mutes: { vocals: !mutes.vocals } })
                  }
                  className={`px-1.5 py-0.5 rounded font-studio-mono text-[8px] font-bold cursor-pointer border ${
                    mutes.vocals
                      ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                      : 'bg-lime-500/20 border-lime-400/45 text-lime-300'
                  }`}
                >
                  {mutes.vocals ? vsT(language, 'MUTE', '消音') : 'ON'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 min-w-0">
              <input
                type="text"
                value={vocalDraft}
                onChange={(e) => setVocalDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = vocalDraft.trim();
                  if (trimmed && trimmed !== vocals.phrase) {
                    onImmediatePatch({ vocals: { phrase: trimmed } });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const trimmed = vocalDraft.trim();
                    if (trimmed) {
                      onImmediatePatch({ vocals: { phrase: trimmed } });
                      onGenerateAndAuditionVocal(trimmed, vocals.voice);
                    }
                  }
                }}
                placeholder="Vocal phrase..."
                className="flex-1 min-w-0 bg-black/35 border border-white/10 rounded px-1.5 py-0.5 font-studio-mono text-[8.5px] outline-none focus:border-emerald-400"
              />
              <select
                value={vocals.voice}
                aria-label="Gemini TTS Voice"
                onChange={(e) => {
                  const nextVoice = e.target.value as TtsVoiceName;
                  onImmediatePatch({ vocals: { voice: nextVoice } });
                }}
                className="w-14 shrink-0 bg-black/35 border border-white/10 rounded px-1 py-0.5 font-studio-mono text-[8px] cursor-pointer"
              >
                {TTS_VOICES.map((v) => (
                  <option key={v} value={v} className="bg-slate-900 text-white">
                    {TTS_VOICE_LABELS[v]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {VOCAL_RHYTHM_PRESETS.map((rp) => (
                <button
                  key={rp.labelEn}
                  type="button"
                  onClick={() =>
                    onImmediatePatch({
                      vocals: { steps: rp.steps, chopMode: rp.mode },
                      mutes: { vocals: false },
                    })
                  }
                  className="px-1 py-0.5 rounded bg-white/5 hover:bg-emerald-500/20 border border-white/10 font-studio-mono text-[7.5px] cursor-pointer"
                >
                  {language === 'ja' ? rp.labelJa : rp.labelEn}
                </button>
              ))}
            </div>

            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volumes.vocals}
              aria-label="Vocals Volume"
              onChange={(e) =>
                onImmediatePatch({
                  volumes: { vocals: parseFloat(e.target.value) },
                })
              }
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </div>
        </div>

        {/* 7 Tactile Macro Knobs (Cutoff, Reso, Drive, Crush, Delay, Reverb, 3D React) */}
        <div className="flex flex-wrap items-center gap-2.5 px-2 py-0.5 vs-card rounded-lg">
          <RotaryKnob
            size="sm"
            label={vsT(language, 'CUTOFF', 'フィルター')}
            value={sd.filterCutoff}
            min={180}
            max={14000}
            step={20}
            defaultValue={6800}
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
            defaultValue={1.8}
            accentColor="#22D3EE"
            formatValue={(v) => v.toFixed(1)}
            onChange={(val) =>
              onImmediatePatch({ soundDesign: { filterResonance: val } })
            }
          />
          <RotaryKnob
            size="sm"
            label={vsT(language, 'DRIVE', 'ドライブ')}
            value={fx.drive}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0}
            accentColor="#F97316"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(val) => onImmediatePatch({ fx: { drive: val } })}
          />
          <RotaryKnob
            size="sm"
            label={vsT(language, 'CRUSH', 'クラッシュ')}
            value={fx.bitcrush}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0}
            accentColor="#F59E0B"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(val) => onImmediatePatch({ fx: { bitcrush: val } })}
          />
          <RotaryKnob
            size="sm"
            label={vsT(language, 'DELAY', 'ディレイ')}
            value={sd.delaySend}
            min={0}
            max={0.75}
            step={0.01}
            defaultValue={0.3}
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
