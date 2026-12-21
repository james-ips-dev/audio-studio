import React, { useState } from 'react';
import {
  getDrumVoiceOptions,
  listSynthModules,
} from '../audio/grooveboxAdapter';
import {
  midiToNoteName,
  PATTERN_SLOT_IDS,
  type ChordType,
  type ModulizerProject,
  type PatternSlotId,
} from '../types';

const CHORD_CYCLE: { id: ChordType; label: string }[] = [
  { id: 'none', label: '—' },
  { id: 'triad', label: 'TRI' },
  { id: '7th', label: '7TH' },
  { id: '5th', label: '5TH' },
  { id: 'oct', label: 'OCT' },
];
import type { SynthEngineId } from '../../groovebox/types';

interface SequencerViewProps {
  project: ModulizerProject;
  selectedTrack: number;
  viewBar: number; // 0..3
  followPlayhead: boolean;
  currentStep: number; // -1 when stopped, else 0..63
  onSelectTrack: (trackIndex: number) => void;
  onViewBarChange: (bar: number) => void;
  onToggleFollow: () => void;
  onSetPatternBars: (bars: 1 | 2 | 3 | 4) => void;
  onToggleStep: (trackIndex: number, stepIndex: number) => void;
  onUpdateStep: (
    trackIndex: number,
    stepIndex: number,
    patch: { gate?: number; pitch?: number; velocity?: number; active?: boolean; chord?: ChordType }
  ) => void;
  onCopyBarNext: (scope: 'track' | 'all') => void;
  onCopyPatternTo: (targetId: PatternSlotId) => void;
  onClearBar: (scope: 'track' | 'all') => void;
  onGenerateBar: (mode: 'arp' | 'rand') => void;
  onChangeTrackEngine: (trackIndex: number, engineId: SynthEngineId) => void;
  onChangeDrumVoice: (trackIndex: number, voiceId: string) => void;
  onToggleMute: (trackIndex: number) => void;
  onToggleSolo: (trackIndex: number) => void;
  onAuditionTrack: (trackIndex: number) => void;
}

const SYNTH_MODULE_LIST = listSynthModules();

export const SequencerView: React.FC<SequencerViewProps> = ({
  project,
  selectedTrack,
  viewBar,
  followPlayhead,
  currentStep,
  onSelectTrack,
  onViewBarChange,
  onToggleFollow,
  onSetPatternBars,
  onToggleStep,
  onUpdateStep,
  onCopyBarNext,
  onCopyPatternTo,
  onClearBar,
  onGenerateBar,
  onChangeTrackEngine,
  onChangeDrumVoice,
  onToggleMute,
  onToggleSolo,
  onAuditionTrack,
}) => {
  const [copyTarget, setCopyTarget] = useState<PatternSlotId>('A2');
  const [activeLane, setActiveLane] = useState<'velocity' | 'pitch' | 'gate' | 'chord'>('velocity');

  const pattern = project.patterns[project.activePatternId];
  const barOffset = viewBar * 16;
  const activeTrack = project.tracks[selectedTrack];
  const activeSeq = pattern.tracks[selectedTrack];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-2.5">
      {/* Sequencer Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#121620] px-2.5 py-1.5">
        {/* Pattern Length & Viewed Bar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <span className="mr-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">
              LEN
            </span>
            {([1, 2, 3, 4] as const).map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => onSetPatternBars(len)}
                className={`font-studio-mono rounded px-2 py-0.5 text-[10px] font-bold transition ${
                  pattern.bars === len
                    ? 'bg-sky-500 text-black'
                    : 'bg-white/5 text-gray-300 hover:bg-white/15'
                }`}
              >
                {len}B
              </button>
            ))}
            {project.playbackMode === 'song' && (
              <span
                className="ml-1 rounded border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300"
                title="Currently playing the Song timeline — switch to LIVE in MATRIX to loop a single pattern"
              >
                SONG
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 border-l border-white/10 pl-3">
            <span className="mr-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">
              VIEW
            </span>
            {[0, 1, 2, 3].map((b) => {
              const disabled = b >= pattern.bars;
              const isPlayingBar = currentStep >= b * 16 && currentStep < (b + 1) * 16;
              return (
                <button
                  key={b}
                  type="button"
                  disabled={disabled}
                  onClick={() => onViewBarChange(b)}
                  className={`font-studio-mono relative rounded px-2 py-0.5 text-[10px] font-bold transition ${
                    viewBar === b
                      ? 'bg-amber-500 text-black'
                      : disabled
                      ? 'cursor-not-allowed bg-white/[0.02] text-gray-600'
                      : 'bg-white/5 text-gray-300 hover:bg-white/15'
                  }`}
                >
                  BAR {b + 1}
                  {isPlayingBar && (
                    <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onToggleFollow}
              title="Automatically follow the playing bar when pattern length > 1 bar"
              className={`ml-1 rounded border px-2 py-0.5 text-[9px] font-bold transition ${
                followPlayhead
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                  : 'border-white/10 bg-white/5 text-gray-400 hover:bg-white/10'
              }`}
            >
              FOLLOW
            </button>
          </div>
        </div>

        {/* Copy / Clear Utilities */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCopyBarNext('track')}
            title="Copy active track's current bar to the next bar"
            className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-gray-200 hover:bg-white/15"
          >
            COPY BAR TRK &gt;
          </button>
          <button
            type="button"
            onClick={() => onCopyBarNext('all')}
            title="Copy all 8 tracks in current bar to the next bar"
            className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20"
          >
            COPY BAR ALL &gt;
          </button>
          <div className="flex items-center gap-1 border-l border-white/10 pl-2">
            <select
              value={copyTarget}
              onChange={(e) => setCopyTarget(e.target.value as PatternSlotId)}
              className="font-studio-mono rounded border border-white/15 bg-black/40 px-1 py-0.5 text-[10px] text-gray-200"
            >
              {PATTERN_SLOT_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onCopyPatternTo(copyTarget)}
              className="rounded border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25"
            >
              COPY PAT
            </button>
          </div>
          <button
            type="button"
            onClick={() => onGenerateBar('arp')}
            title="Fill active track's current bar with a musical arp / rhythm"
            className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            ARP
          </button>
          <button
            type="button"
            onClick={() => onGenerateBar('rand')}
            title="Randomize active track's current bar"
            className="rounded border border-purple-500/35 bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-300 hover:bg-purple-500/25"
          >
            RAND
          </button>
          <button
            type="button"
            onClick={() => onClearBar('track')}
            className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/20"
          >
            CLR BAR
          </button>
        </div>
      </div>

      {/* 8-Track Gate Grid */}
      <div className="studio-thin-scroll shrink-0 overflow-auto rounded-lg border border-white/10 bg-[#0E121A] p-2">
        {/* Step Ruler */}
        <div className="mb-1 grid grid-cols-[270px_repeat(16,minmax(26px,1fr))] items-center gap-1">
          <div className="px-1 text-[9px] font-semibold uppercase tracking-wider text-gray-500">
            Track / Engine / Voice
          </div>
          {Array.from({ length: 16 }, (_, i) => {
            const absStep = barOffset + i;
            const isBeat = i % 4 === 0;
            const isPlayhead = currentStep === absStep;
            return (
              <div
                key={i}
                className={`font-studio-mono text-center text-[9px] font-bold ${
                  isPlayhead
                    ? 'text-emerald-300'
                    : isBeat
                    ? 'text-amber-300'
                    : 'text-gray-500'
                }`}
              >
                {absStep + 1}
              </div>
            );
          })}
        </div>

        {/* 8 Track Rows */}
        <div className="flex flex-col gap-1">
          {project.tracks.map((track) => {
            const seq = pattern.tracks[track.index];
            const isSelected = track.index === selectedTrack;
            const drumVoices = getDrumVoiceOptions(track.engineId);
            const currentDrumVoice =
              typeof track.moduleParams[track.engineId]?.voice === 'string'
                ? (track.moduleParams[track.engineId].voice as string)
                : drumVoices?.[0]?.id ?? '';

            return (
              <div
                key={track.index}
                className={`grid grid-cols-[270px_repeat(16,minmax(26px,1fr))] items-center gap-1 rounded-md px-1 py-1 transition ${
                  isSelected
                    ? 'bg-white/[0.06] ring-1 ring-amber-400/50'
                    : 'hover:bg-white/[0.03]'
                }`}
              >
                {/* Track Header */}
                <div className="flex items-center gap-1.5 pr-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTrack(track.index);
                      onAuditionTrack(track.index);
                    }}
                    title="Select & audition track"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold text-black shadow-sm"
                    style={{ backgroundColor: track.color }}
                  >
                    {track.index + 1}
                  </button>

                  <select
                    value={track.engineId}
                    onChange={(e) =>
                      onChangeTrackEngine(track.index, e.target.value as SynthEngineId)
                    }
                    className="font-studio-mono h-6 min-w-0 flex-1 rounded border border-white/15 bg-black/50 px-1 text-[10px] text-gray-100 focus:outline-none"
                  >
                    {SYNTH_MODULE_LIST.map((mod) => (
                      <option key={mod.id} value={mod.id}>
                        {mod.shortName}
                      </option>
                    ))}
                  </select>

                  {drumVoices && (
                    <select
                      value={currentDrumVoice}
                      onChange={(e) => onChangeDrumVoice(track.index, e.target.value)}
                      title="Drum voice"
                      className="font-studio-mono h-6 w-12 shrink-0 rounded border border-amber-500/30 bg-black/50 px-1 text-[10px] text-amber-300 focus:outline-none"
                    >
                      {drumVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.code}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleMute(track.index)}
                    className={`h-6 w-5 shrink-0 rounded text-[9px] font-bold ${
                      track.mixer.mute
                        ? 'bg-rose-500 text-black'
                        : 'bg-white/10 text-gray-400 hover:bg-white/20'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSolo(track.index)}
                    className={`h-6 w-5 shrink-0 rounded text-[9px] font-bold ${
                      track.mixer.solo
                        ? 'bg-amber-400 text-black'
                        : 'bg-white/10 text-gray-400 hover:bg-white/20'
                    }`}
                  >
                    S
                  </button>
                </div>

                {/* 16 Step Pads */}
                {Array.from({ length: 16 }, (_, i) => {
                  const absStep = barOffset + i;
                  const cell = seq?.steps[absStep];
                  const active = cell?.active ?? false;
                  const isPlayhead = currentStep === absStep;
                  const beatGroupShade = Math.floor(i / 4) % 2 === 1;

                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        onSelectTrack(track.index);
                        onToggleStep(track.index, absStep);
                      }}
                      className={`relative h-7 rounded border transition ${
                        isPlayhead
                          ? 'ring-2 ring-emerald-400 ring-offset-1 ring-offset-[#0E121A]'
                          : ''
                      } ${
                        active
                          ? 'border-white/50 shadow-inner'
                          : beatGroupShade
                          ? 'border-white/10 bg-[#1B202B] hover:bg-[#252C3A]'
                          : 'border-white/10 bg-[#151923] hover:bg-[#202633]'
                      }`}
                      style={
                        active
                          ? {
                              backgroundColor: track.color,
                              opacity: 0.4 + (cell?.velocity ?? 0.8) * 0.6,
                            }
                          : undefined
                      }
                      title={`T${track.index + 1} Step ${absStep + 1} • ${midiToNoteName(
                        cell?.pitch ?? track.defaultPitch
                      )} • Vel ${Math.round((cell?.velocity ?? 0) * 100)}% • Gate ${(
                        cell?.gate ?? 0
                      ).toFixed(2)}`}
                    >
                      {active && (
                        <span className="font-studio-mono block text-[8px] font-bold text-black/80">
                          {track.isDrum ? '●' : midiToNoteName(cell.pitch)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Per-Track Lane Editor (Velocity / Pitch / Gate) — aligned 1:1 with step grid */}
      <div className="shrink-0 overflow-x-auto rounded-lg border border-white/10 bg-[#121620] px-2 py-2.5">
        <div className="grid min-w-[700px] grid-cols-[270px_repeat(16,minmax(26px,1fr))] items-center gap-1">
          {/* Left Header aligned with Track Header column */}
          <div className="flex flex-col gap-2 pr-2">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: activeTrack.color }}
              />
              <span className="font-studio-mono truncate text-[11px] font-bold text-white">
                T{activeTrack.index + 1} {activeTrack.name} — B{viewBar + 1}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {([
                { id: 'velocity', label: 'VEL' },
                { id: 'pitch', label: 'PITCH' },
                { id: 'gate', label: 'GATE' },
                { id: 'chord', label: 'CHORD' },
              ] as const).map((lane) => (
                <button
                  key={lane.id}
                  type="button"
                  onClick={() => setActiveLane(lane.id)}
                  className={`rounded px-1 py-0.5 text-center text-[9px] font-bold uppercase tracking-wider transition ${
                    activeLane === lane.id
                      ? 'bg-amber-500 text-black'
                      : 'bg-white/5 text-gray-300 hover:bg-white/15'
                  }`}
                >
                  {lane.label}
                </button>
              ))}
            </div>
          </div>

          {Array.from({ length: 16 }, (_, i) => {
            const absStep = barOffset + i;
            const cell = activeSeq?.steps[absStep];
            if (!cell) return null;
            const isPlayhead = currentStep === absStep;

            return (
              <div
                key={i}
                className={`flex flex-col items-center gap-1 rounded border p-1 ${
                  isPlayhead
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : cell.active
                    ? 'border-white/15 bg-black/30'
                    : 'border-white/5 bg-black/15 opacity-50'
                }`}
              >
                {activeLane === 'velocity' && (
                  <>
                    <div className="relative h-14 w-full overflow-hidden rounded bg-black/50">
                      <div
                        className="absolute bottom-0 left-0 right-0 transition-all"
                        style={{
                          height: `${Math.round(cell.velocity * 100)}%`,
                          backgroundColor: activeTrack.color,
                        }}
                      />
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.01}
                        value={cell.velocity}
                        onChange={(e) =>
                          onUpdateStep(selectedTrack, absStep, {
                            velocity: Number(e.target.value),
                            active: true,
                          })
                        }
                        className="absolute inset-0 h-full w-full cursor-ns-resize opacity-0"
                        title={`Step ${absStep + 1} Velocity: ${Math.round(cell.velocity * 100)}%`}
                      />
                    </div>
                    <span className="font-studio-mono text-[9px] text-gray-300">
                      {Math.round(cell.velocity * 100)}
                    </span>
                  </>
                )}

                {activeLane === 'pitch' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStep(selectedTrack, absStep, {
                          pitch: Math.min(96, cell.pitch + 1),
                          active: true,
                        })
                      }
                      className="w-full rounded bg-white/10 py-0.5 text-[9px] font-bold text-gray-200 hover:bg-white/20"
                    >
                      +
                    </button>
                    <span
                      className="font-studio-mono py-1 text-[10px] font-bold"
                      style={{ color: activeTrack.color }}
                    >
                      {midiToNoteName(cell.pitch)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStep(selectedTrack, absStep, {
                          pitch: Math.max(12, cell.pitch - 1),
                          active: true,
                        })
                      }
                      className="w-full rounded bg-white/10 py-0.5 text-[9px] font-bold text-gray-200 hover:bg-white/20"
                    >
                      -
                    </button>
                  </>
                )}

                {activeLane === 'gate' && (
                  <>
                    <div className="relative h-14 w-full overflow-hidden rounded bg-black/50">
                      <div
                        className="absolute bottom-0 left-0 right-0 transition-all"
                        style={{
                          height: `${Math.min(100, Math.round((cell.gate / 4) * 100))}%`,
                          backgroundColor: '#38BDF8',
                        }}
                      />
                      <input
                        type="range"
                        min={0.1}
                        max={4}
                        step={0.05}
                        value={cell.gate}
                        onChange={(e) =>
                          onUpdateStep(selectedTrack, absStep, {
                            gate: Number(e.target.value),
                            active: true,
                          })
                        }
                        className="absolute inset-0 h-full w-full cursor-ns-resize opacity-0"
                        title={`Step ${absStep + 1} Gate: ${cell.gate.toFixed(2)} steps`}
                      />
                    </div>
                    <span className="font-studio-mono text-[9px] text-sky-300">
                      {cell.gate.toFixed(1)}
                    </span>
                  </>
                )}

                {activeLane === 'chord' && (() => {
                  const currentId = cell.chord ?? 'none';
                  const idx = CHORD_CYCLE.findIndex((c) => c.id === currentId);
                  const meta = CHORD_CYCLE[idx >= 0 ? idx : 0];
                  const nextMeta = CHORD_CYCLE[(idx + 1) % CHORD_CYCLE.length];
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStep(selectedTrack, absStep, {
                          chord: nextMeta.id,
                          active: true,
                        })
                      }
                      className={`font-studio-mono h-14 w-full rounded text-[10px] font-bold transition ${
                        currentId !== 'none'
                          ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50'
                          : 'bg-black/40 text-gray-500 hover:bg-white/10'
                      }`}
                      title={`Click to cycle chord (current: ${meta.label})`}
                    >
                      {meta.label}
                    </button>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
