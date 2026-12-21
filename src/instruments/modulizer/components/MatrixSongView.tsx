import React, { useEffect, useState } from 'react';
import type { ModulizerAudioEngine } from '../audio/ModulizerAudioEngine';
import {
  PATTERN_SLOT_IDS,
  type LaunchQuantize,
  type ModulizerProject,
  type PatternSlotId,
  type TrackMixerState,
} from '../types';

interface MatrixSongViewProps {
  project: ModulizerProject;
  engine: ModulizerAudioEngine | null;
  isPlaying: boolean;
  currentSongBlockIndex: number;
  onLaunchPattern: (id: PatternSlotId) => void;
  onLaunchTrackPattern: (trackIndex: number, id: PatternSlotId) => void;
  onSetLaunchQuantize: (q: LaunchQuantize) => void;
  onCopyPatternTo: (src: PatternSlotId, dst: PatternSlotId) => void;
  onClearPattern: (id: PatternSlotId) => void;
  onSetPlaybackMode: (mode: 'pattern' | 'song') => void;
  onToggleSongLoop: () => void;
  onUpdateMixer: (trackIndex: number, patch: Partial<TrackMixerState>) => void;
  onAddSongBlock: (patternId: PatternSlotId) => void;
  onRemoveSongBlock: (index: number) => void;
  onDuplicateSongBlock: (index: number) => void;
  onMoveSongBlock: (index: number, delta: -1 | 1) => void;
  onUpdateSongBlockRepeats: (index: number, repeats: number) => void;
  onToggleSongBlockMute: (index: number, trackIndex: number) => void;
}

const QUANTIZE_OPTIONS: { id: LaunchQuantize; label: string }[] = [
  { id: 'immediate', label: 'NOW' },
  { id: '1-beat', label: '1 BEAT' },
  { id: '1-bar', label: '1 BAR' },
  { id: '2-bars', label: '2 BARS' },
];

export const MatrixSongView: React.FC<MatrixSongViewProps> = ({
  project,
  engine,
  isPlaying,
  currentSongBlockIndex,
  onLaunchPattern,
  onLaunchTrackPattern,
  onSetLaunchQuantize,
  onCopyPatternTo,
  onClearPattern,
  onSetPlaybackMode,
  onToggleSongLoop,
  onUpdateMixer,
  onAddSongBlock,
  onRemoveSongBlock,
  onDuplicateSongBlock,
  onMoveSongBlock,
  onUpdateSongBlockRepeats,
  onToggleSongBlockMute,
}) => {
  const [copySource, setCopySource] = useState<PatternSlotId | null>(null);
  const [addSlotId, setAddSlotId] = useState<PatternSlotId>('A1');
  const [levels, setLevels] = useState<number[]>(() => Array(8).fill(0));

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      if (engine) {
        setLevels(engine.getTrackLevels());
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [engine]);

  const countActiveSteps = (id: PatternSlotId): number => {
    const pat = project.patterns[id];
    if (!pat) return 0;
    let total = 0;
    const limit = pat.bars * 16;
    for (const t of pat.tracks) {
      for (let i = 0; i < limit; i++) {
        if (t.steps[i]?.active) total++;
      }
    }
    return total;
  };

  const handleSlotClick = (id: PatternSlotId) => {
    if (copySource) {
      onCopyPatternTo(copySource, id);
      setCopySource(null);
      return;
    }
    onLaunchPattern(id);
  };

  const isSongMode = project.playbackMode === 'song';

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden p-2.5">
      {/* Pattern Matrix (top in PATTERN mode, bottom palette in SONG mode) */}
      <div
        className={`flex min-h-0 flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0E121A] p-3 ${
          isSongMode ? 'order-2 shrink-0 max-h-[44%]' : 'order-1 flex-1'
        }`}
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-studio-mono text-[11px] font-bold tracking-wider text-amber-400">
              PATTERN MATRIX (A1–D4)
            </span>
            {copySource && (
              <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                Select target slot to paste {copySource}...
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded border border-white/10 bg-black/40 p-0.5">
              <span className="px-1.5 text-[9px] font-bold uppercase text-gray-400">
                QUANT
              </span>
              {QUANTIZE_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onSetLaunchQuantize(q.id)}
                  className={`rounded px-2 py-0.5 text-[9px] font-bold transition ${
                    project.launchQuantize === q.id
                      ? 'bg-amber-500 text-black'
                      : 'text-gray-300 hover:bg-white/10'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setCopySource(copySource ? null : project.activePatternId)
              }
              className={`rounded border px-2.5 py-1 text-[10px] font-bold transition ${
                copySource
                  ? 'border-sky-400 bg-sky-500 text-black'
                  : 'border-sky-500/35 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
              }`}
            >
              {copySource ? 'CANCEL COPY' : `COPY ${project.activePatternId}`}
            </button>

            <button
              type="button"
              onClick={() => onClearPattern(project.activePatternId)}
              className="rounded border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20"
            >
              CLEAR {project.activePatternId}
            </button>
          </div>
        </div>

        {/* Pattern Grid (per-track Live clip launcher in LIVE mode, compact 8x2 palette in SONG mode) */}
        {!isSongMode ? (
          <div className="studio-thin-scroll flex-1 min-h-0 overflow-auto pr-0.5">
            {/* Column Headers: T1..T8 */}
            <div className="mb-1 grid grid-cols-[64px_repeat(8,minmax(56px,1fr))] items-center gap-1">
              <div className="font-studio-mono text-center text-[9px] font-bold text-gray-500">
                SCENE
              </div>
              {project.tracks.map((t) => (
                <div
                  key={t.index}
                  className="truncate rounded bg-black/40 px-1 py-1 text-center font-studio-mono text-[9px] font-bold"
                  style={{ color: t.color }}
                  title={t.name}
                >
                  T{t.index + 1} {t.name.split(' ')[0]}
                </div>
              ))}
            </div>

            {/* Rows: A1..D4 */}
            <div className="flex flex-col gap-1">
              {PATTERN_SLOT_IDS.map((id) => {
                const pat = project.patterns[id];
                const isSceneActive = project.activePatternId === id;
                const isQueued = project.queuedPatternId === id;

                return (
                  <div
                    key={id}
                    className="grid grid-cols-[64px_repeat(8,minmax(56px,1fr))] items-center gap-1"
                  >
                    {/* Launch Full Scene (all 8 tracks from this pattern) */}
                    <button
                      type="button"
                      onClick={() => handleSlotClick(id)}
                      className={`font-studio-mono flex h-7 items-center justify-center rounded border text-[10px] font-bold transition ${
                        isSceneActive && isPlaying
                          ? 'border-emerald-400 bg-emerald-500/25 text-emerald-300'
                          : isSceneActive
                          ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                          : isQueued
                          ? 'border-amber-300 bg-amber-500/15 text-amber-200'
                          : 'border-white/15 bg-[#151A25] text-gray-300 hover:border-amber-400/60 hover:text-white'
                      }`}
                      title={`Launch all 8 tracks from ${id}`}
                    >
                      {id}
                    </button>

                    {/* Individual Track Part Cells */}
                    {project.tracks.map((t) => {
                      const assigned =
                        project.activeTrackPatterns !== undefined
                          ? project.activeTrackPatterns[t.index]
                          : project.activePatternId;
                      const activeForTrack = assigned === id;
                      const limit = pat.bars * 16;
                      let hits = 0;
                      const seq = pat.tracks[t.index];
                      if (seq) {
                        for (let s = 0; s < limit; s++) {
                          if (seq.steps[s]?.active) hits++;
                        }
                      }

                      return (
                        <button
                          key={t.index}
                          type="button"
                          onClick={() => onLaunchTrackPattern(t.index, id)}
                          className={`font-studio-mono h-7 rounded border text-[9px] font-bold transition ${
                            activeForTrack
                              ? 'border-white/70 text-black shadow-inner'
                              : hits > 0
                              ? 'border-white/10 bg-[#151A25] text-gray-300 hover:border-white/35'
                              : 'border-white/5 bg-black/25 text-gray-600 hover:border-white/20'
                          }`}
                          style={
                            activeForTrack
                              ? { backgroundColor: t.color }
                              : undefined
                          }
                          title={`Play T${t.index + 1} (${t.name}) from ${id} (${hits} hits)`}
                        >
                          {activeForTrack ? (isPlaying ? '▶' : '●') : hits > 0 ? '●' : ''}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
        <div className="studio-thin-scroll grid min-h-0 grid-cols-4 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-8">
          {PATTERN_SLOT_IDS.map((id) => {
            const pat = project.patterns[id];
            const activeSteps = countActiveSteps(id);
            const isActive = project.activePatternId === id;

            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSlotClick(id)}
                className={`group relative flex flex-col justify-between rounded-lg border p-1.5 text-left transition ${
                  isActive && isPlaying
                    ? 'border-emerald-400 bg-emerald-500/15'
                    : isActive
                    ? 'border-amber-400 bg-amber-500/15'
                    : activeSteps > 0
                    ? 'border-white/15 bg-[#151A25] hover:border-amber-400/60 hover:bg-[#1D2432]'
                    : 'border-white/5 bg-black/30 opacity-70 hover:border-white/20 hover:opacity-100'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className={`font-studio-mono text-[11px] font-bold ${
                      isActive ? 'text-white' : activeSteps > 0 ? 'text-amber-300' : 'text-gray-500'
                    }`}
                  >
                    {id}
                  </span>
                  <span
                    role="button"
                    tabIndex={0}
                    title={`Add ${id} to Song timeline`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddSongBlock(id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        onAddSongBlock(id);
                      }
                    }}
                    className="rounded border border-sky-400/40 bg-sky-500/20 px-1 py-0.5 text-[8px] font-bold text-sky-300 hover:bg-sky-500 hover:text-black"
                  >
                    +
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-studio-mono text-[8px] text-gray-400">
                    {pat.bars}B
                  </span>
                  <span className="font-studio-mono text-[8px] text-gray-300">
                    {activeSteps > 0 ? `${activeSteps}` : '—'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* Bottom Mode Strip + Live Mixer (in LIVE mode) */}
      <div className="relative z-10 order-3 shrink-0 rounded-lg border border-white/10 bg-[#121620] p-2.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-studio-mono text-[11px] font-bold tracking-wider text-sky-400">
              {isSongMode ? 'SONG ARRANGER' : 'LIVE MIXER'}
            </span>
            <div className="flex rounded border border-white/15 bg-black/40 p-0.5">
              <button
                type="button"
                onClick={() => onSetPlaybackMode('pattern')}
                className={`rounded px-2.5 py-0.5 text-[9px] font-bold ${
                  project.playbackMode === 'pattern'
                    ? 'bg-amber-500 text-black'
                    : 'text-gray-300 hover:bg-white/10'
                }`}
              >
                LIVE
              </button>
              <button
                type="button"
                onClick={() => onSetPlaybackMode('song')}
                className={`rounded px-2.5 py-0.5 text-[9px] font-bold ${
                  project.playbackMode === 'song'
                    ? 'bg-emerald-500 text-black'
                    : 'text-gray-300 hover:bg-white/10'
                }`}
              >
                SONG
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleSongLoop}
              className={`rounded border px-2 py-0.5 text-[9px] font-bold ${
                project.songLoop
                  ? 'border-sky-400 bg-sky-500/20 text-sky-300'
                  : 'border-white/10 bg-white/5 text-gray-400'
              }`}
            >
              LOOP {project.songLoop ? 'ON' : 'OFF'}
            </button>
          </div>

          {isSongMode && (
            <div className="flex items-center gap-1.5">
              <select
                value={addSlotId}
                onChange={(e) => setAddSlotId(e.target.value as PatternSlotId)}
                className="font-studio-mono rounded border border-white/15 bg-black/50 px-1.5 py-1 text-[10px] text-amber-300"
              >
                {PATTERN_SLOT_IDS.map((id) => (
                  <option key={id} value={id}>
                    {id} ({project.patterns[id].bars}B)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onAddSongBlock(addSlotId)}
                className="rounded bg-sky-500 px-2.5 py-1 text-[10px] font-bold text-black hover:bg-sky-400"
              >
                + ADD BLOCK
              </button>
            </div>
          )}
        </div>

        {/* In LIVE mode: aligned 8-channel compact mixer directly under T1..T8 */}
        {!isSongMode && (
          <div className="grid grid-cols-[64px_repeat(8,minmax(56px,1fr))] items-stretch gap-1 pr-0.5">
            <div className="flex flex-col items-center justify-center rounded border border-white/5 bg-black/25 px-1 py-1 text-center font-studio-mono text-[8px] font-bold text-gray-500">
              <span>VOL</span>
              <span className="mt-1">M / S</span>
            </div>
            {project.tracks.map((t) => (
              <div
                key={t.index}
                className="flex flex-col items-center gap-1.5 rounded border border-white/10 bg-black/30 px-1.5 py-1.5"
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className="font-studio-mono text-[9px] font-bold"
                    style={{ color: t.color }}
                  >
                    T{t.index + 1}
                  </span>
                  <span className="font-studio-mono text-[9px] text-gray-300">
                    {Math.round(t.mixer.volume * 100)}
                  </span>
                </div>
                {/* Live VU Meter */}
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/70">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.round(Math.min(1, levels[t.index] ?? 0) * 100)}%`,
                      backgroundColor:
                        (levels[t.index] ?? 0) > 0.85
                          ? '#F43F5E'
                          : (levels[t.index] ?? 0) > 0.6
                          ? '#F59E0B'
                          : '#10B981',
                    }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.4}
                  step={0.01}
                  value={t.mixer.volume}
                  onChange={(e) =>
                    onUpdateMixer(t.index, { volume: Number(e.target.value) })
                  }
                  className="h-1.5 w-full accent-amber-400"
                  title={`T${t.index + 1} Volume`}
                />
                <div className="flex w-full gap-1">
                  <button
                    type="button"
                    onClick={() => onUpdateMixer(t.index, { mute: !t.mixer.mute })}
                    className={`flex-1 rounded py-0.5 text-[8px] font-bold ${
                      t.mixer.mute
                        ? 'bg-rose-500 text-black'
                        : 'bg-white/10 text-gray-300 hover:bg-white/20'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateMixer(t.index, { solo: !t.mixer.solo })}
                    className={`flex-1 rounded py-0.5 text-[8px] font-bold ${
                      t.mixer.solo
                        ? 'bg-amber-400 text-black'
                        : 'bg-white/10 text-gray-300 hover:bg-white/20'
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Song Arranger Grid (only shown in SONG mode, positioned at top) */}
      {isSongMode && (
      <div className="relative z-10 order-1 flex flex-1 min-h-0 flex-col overflow-auto rounded-lg border border-white/10 bg-[#121620] p-3">
        <div
          className="studio-thin-scroll grid flex-1 min-h-0 auto-rows-min grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
        >
          {project.songTimeline.length === 0 ? (
            <div className={`${isSongMode ? 'col-span-full' : 'w-full'} rounded border border-dashed border-white/10 py-6 text-center text-xs text-gray-500`}>
              Song timeline is empty. Click + on any pattern below to add it here.
            </div>
          ) : (
            project.songTimeline.map((block, idx) => {
              const isPlayingBlock =
                project.playbackMode === 'song' &&
                isPlaying &&
                currentSongBlockIndex === idx;
              const pat = project.patterns[block.patternId];

              return (
                <div
                  key={block.id}
                  className={`flex flex-col gap-2 rounded-lg border p-2.5 transition ${
                    isSongMode ? 'w-full' : 'w-44 shrink-0'
                  } ${
                    isPlayingBlock
                      ? 'song-cell-playing-glow bg-emerald-500/15'
                      : 'border-white/15 bg-[#171C28]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="font-studio-mono text-[9px] text-gray-400">
                        #{idx + 1}
                      </span>
                      <span className="font-studio-mono text-xs font-bold text-amber-300">
                        {block.patternId}
                      </span>
                      <span className="font-studio-mono text-[9px] text-gray-400">
                        {pat?.bars ?? 1}B
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveSongBlock(idx, -1)}
                        className="rounded bg-white/10 px-1 text-[9px] text-gray-200 disabled:opacity-30"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        disabled={idx === project.songTimeline.length - 1}
                        onClick={() => onMoveSongBlock(idx, 1)}
                        className="rounded bg-white/10 px-1 text-[9px] text-gray-200 disabled:opacity-30"
                      >
                        →
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateSongBlock(idx)}
                        className="rounded bg-white/10 px-1 text-[9px] text-sky-300"
                        title="Duplicate block"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveSongBlock(idx)}
                        className="rounded bg-rose-500/20 px-1 text-[9px] text-rose-300"
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  {/* Repeats */}
                  <div className="flex items-center justify-between text-[9px] text-gray-300">
                    <span>REPEATS</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSongBlockRepeats(idx, Math.max(1, block.repeats - 1))
                        }
                        className="rounded bg-white/10 px-1.5 font-bold"
                      >
                        -
                      </button>
                      <span className="font-studio-mono w-5 text-center font-bold text-white">
                        ×{block.repeats}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSongBlockRepeats(idx, Math.min(16, block.repeats + 1))
                        }
                        className="rounded bg-white/10 px-1.5 font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Track Mutes */}
                  <div className="grid grid-cols-8 gap-0.5">
                    {project.tracks.map((t) => {
                      const isMuted = block.mutedTracks.includes(t.index);
                      return (
                        <button
                          key={t.index}
                          type="button"
                          onClick={() => onToggleSongBlockMute(idx, t.index)}
                          title={`Toggle T${t.index + 1} mute for block #${idx + 1}`}
                          className={`rounded py-0.5 font-studio-mono text-[8px] font-bold ${
                            isMuted
                              ? 'bg-rose-500/35 text-rose-200 line-through'
                              : 'text-black'
                          }`}
                          style={isMuted ? undefined : { backgroundColor: t.color }}
                        >
                          {t.index + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      )}
    </div>
  );
};
