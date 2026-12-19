import React, { useEffect, useRef, useState } from 'react';
import type { GrooveboxAudioEngine } from '../../audio/GrooveboxAudioEngine';
import { PATTERN_BANK_IDS } from '../../presets/factoryPresets';
import type { GrooveboxProject, SavedSongArrangement } from '../../types';

export interface SongArrangerTabProps {
  project: GrooveboxProject;
  engine: GrooveboxAudioEngine;
  isExpanded?: boolean;
  selectedCellIdx?: number | null;
  onSelectSection?: (patternId: string, cellIndex: number | null) => void;
  onUpdateSongGrid: (rows: number, cells: (string | null)[]) => void;
  onSaveSongToProject: (
    name: string,
    rows: number,
    cells: (string | null)[]
  ) => void;
  onLoadSavedSong: (saved: SavedSongArrangement) => void;
  onDeleteSavedSong: (songId: string) => void;
  onExportMasterWav: () => void;
  onExportStemsWav: () => void;
  onExportMidi: () => void;
}

const PATTERN_DESCRIPTIONS: Record<string, { name: string; color: string }> = {
  A1: { name: 'Core Groove', color: '#F43F5E' },
  A2: { name: 'Sync Bounce', color: '#FB7185' },
  A3: { name: 'Deep Pocket', color: '#E11D48' },
  A4: { name: 'Fill Turn', color: '#FDA4AF' },
  B1: { name: 'Breakdown', color: '#38BDF8' },
  B2: { name: 'Float Pulse', color: '#0EA5E9' },
  B3: { name: 'Tension Rise', color: '#60A5FA' },
  B4: { name: 'Drop Roll', color: '#7DD3FC' },
  C1: { name: 'Peak Drop', color: '#F59E0B' },
  C2: { name: 'Drive 2×', color: '#FBBF24' },
  C3: { name: 'Strobe Stab', color: '#D97706' },
  C4: { name: 'Climax', color: '#FCD34D' },
  D1: { name: 'Tresillo', color: '#A855F7' },
  D2: { name: 'Acid 16th', color: '#C084FC' },
  D3: { name: 'Breakbeat', color: '#9333EA' },
  D4: { name: 'Finale', color: '#E879F9' },
};

const COLS = 8;

type DragPayload =
  | { source: 'bank'; patternId: string }
  | { source: 'grid'; index: number; patternId: string };

export const SongArrangerTab: React.FC<SongArrangerTabProps> = ({
  project,
  engine,
  isExpanded = false,
  selectedCellIdx = null,
  onSelectSection,
  onUpdateSongGrid,
  onSaveSongToProject,
  onLoadSavedSong,
  onDeleteSavedSong,
  onExportMasterWav,
  onExportStemsWav,
  onExportMidi,
}) => {
  const rows = project.songGrid?.rows ?? 4;
  const cells: (string | null)[] = React.useMemo(() => {
    const raw = project.songGrid?.cells ?? [];
    const targetLen = rows * COLS;
    const padded = raw.slice(0, targetLen);
    while (padded.length < targetLen) padded.push(null);
    return padded;
  }, [project.songGrid, rows]);

  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [isSongPlaying, setIsSongPlaying] = useState<boolean>(() =>
    engine.isSongPlaybackActive()
  );
  const [playingCellIdx, setPlayingCellIdx] = useState<number | null>(null);
  const [previewingPatId, setPreviewingPatId] = useState<string | null>(null);
  const [songTitle, setSongTitle] = useState<string>(
    () => `Song ${(project.savedSongs?.length ?? 0) + 1}`
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Long-click (350ms) Duplicate-Drag & Replace/Switch Conflict Prompt
  const [dupDrag, setDupDrag] = useState<{
    srcIdx: number;
    patternId: string;
    hoverIdx: number | null;
  } | null>(null);
  const [conflictPrompt, setConflictPrompt] = useState<{
    srcIdx: number;
    dstIdx: number;
    srcPatId: string;
    dstPatId: string;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const dupDragRef = useRef<{
    srcIdx: number;
    patternId: string;
    hoverIdx: number | null;
  } | null>(null);
  useEffect(() => {
    dupDragRef.current = dupDrag;
  }, [dupDrag]);

  useEffect(() => {
    const cancelTimer = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const cur = dupDragRef.current;
      if (!cur) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cellEl = el?.closest?.('[data-song-cell-idx]') as HTMLElement | null;
      const nextHover = cellEl
        ? Number(cellEl.getAttribute('data-song-cell-idx'))
        : null;
      if (nextHover !== cur.hoverIdx) {
        setDupDrag((prev) => (prev ? { ...prev, hoverIdx: nextHover } : null));
      }
    };

    const onPointerUp = () => {
      cancelTimer();
      const cur = dupDragRef.current;
      if (!cur) return;
      setDupDrag(null);
      if (cur.hoverIdx === null || cur.hoverIdx === cur.srcIdx) return;

      const dstPat = cells[cur.hoverIdx];
      if (!dstPat) {
        const nextCells = [...cells];
        nextCells[cur.hoverIdx] = cur.patternId;
        onUpdateSongGrid(rows, nextCells);
        onSelectSection?.(cur.patternId, cur.hoverIdx);
      } else {
        setConflictPrompt({
          srcIdx: cur.srcIdx,
          dstIdx: cur.hoverIdx,
          srcPatId: cur.patternId,
          dstPatId: dstPat,
        });
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      cancelTimer();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [cells, onSelectSection, onUpdateSongGrid, rows]);

  // Measure the pattern bank cell size so arranging matrix cells are the exact same size
  const bankCellSampleRef = useRef<HTMLDivElement | null>(null);
  const [bankCellSize, setBankCellSize] = useState<{
    w: number;
    h: number;
  } | null>(null);

  useEffect(() => {
    const el = bankCellSampleRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        setBankCellSize({
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    };
    updateSize();
    const obs = new ResizeObserver(updateSize);
    obs.observe(el);
    return () => obs.disconnect();
  }, [isExpanded]);

  // Sync isolated Song Arranger playhead & live cell highlights
  useEffect(() => {
    return engine.onSongPlayhead((cellIdx) => {
      setPlayingCellIdx(cellIdx);
      setIsSongPlaying(engine.isSongPlaybackActive());
    });
  }, [engine]);

  // Sync 1-cycle pattern preview indicator
  useEffect(() => {
    return engine.onSongPreview((patId) => {
      setPreviewingPatId(patId);
    });
  }, [engine]);

  // Keep engine's live Song Arranger queue synced whenever cells change
  useEffect(() => {
    if (engine.isSongPlaybackActive()) {
      engine.updateSongMatrix(cells);
    }
  }, [engine, cells]);

  const handleToggleSongPlay = async () => {
    if (isSongPlaying) {
      engine.stopSongPlayback();
      setIsSongPlaying(false);
      setPlayingCellIdx(null);
      return;
    }
    const started = await engine.startSongPlayback(cells);
    setIsSongPlaying(started);
  };

  const handleAddRow = () => {
    const nextRows = rows + 1;
    const nextCells = [...cells, ...Array<string | null>(COLS).fill(null)];
    onUpdateSongGrid(nextRows, nextCells);
  };

  const handleClearMatrix = () => {
    if (isSongPlaying) {
      engine.stopSongPlayback();
      setIsSongPlaying(false);
      setPlayingCellIdx(null);
    }
    onUpdateSongGrid(rows, Array<string | null>(rows * COLS).fill(null));
  };

  const handleRemoveCell = (idx: number) => {
    if (!cells[idx]) return;
    const nextCells = [...cells];
    nextCells[idx] = null;
    onUpdateSongGrid(rows, nextCells);
  };

  const handleCellClick = (idx: number) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const patId = cells[idx];
    if (!patId) return;
    onSelectSection?.(patId, idx);
  };

  const handleDropOnCell = (
    e: React.DragEvent<HTMLDivElement>,
    targetIdx: number
  ) => {
    e.preventDefault();
    setDragOverIdx(null);
    const rawJson = e.dataTransfer.getData('application/json');
    if (!rawJson) return;

    let payload: DragPayload | null = null;
    try {
      payload = JSON.parse(rawJson) as DragPayload;
    } catch {
      return;
    }
    if (!payload) return;

    const nextCells = [...cells];
    if (payload.source === 'bank') {
      nextCells[targetIdx] = payload.patternId;
      onUpdateSongGrid(rows, nextCells);
      onSelectSection?.(payload.patternId, targetIdx);
    } else if (payload.source === 'grid') {
      const srcIdx = payload.index;
      if (srcIdx === targetIdx) return;
      const targetExisting = nextCells[targetIdx];
      nextCells[targetIdx] = payload.patternId;
      // If target was populated, swap the two cells; otherwise clear source
      nextCells[srcIdx] = targetExisting ?? null;
      onUpdateSongGrid(rows, nextCells);
      onSelectSection?.(payload.patternId, targetIdx);
    }
  };

  const handleSaveSong = () => {
    const cleanName =
      songTitle.trim() || `Song ${(project.savedSongs?.length ?? 0) + 1}`;
    onSaveSongToProject(cleanName, rows, cells);
    setSaveNotice(`Saved "${cleanName}" to project`);
    window.setTimeout(() => setSaveNotice(null), 2000);
  };

  const populatedCount = cells.filter(Boolean).length;
  const savedSongs = project.savedSongs ?? [];
  const activeStepsByPattern = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const patId of PATTERN_BANK_IDS) {
      const pat = project.patterns[patId];
      let sum = 0;
      if (pat) {
        for (const trk of pat.tracks) {
          for (const st of trk.steps) {
            if (st.active) sum++;
          }
        }
      }
      counts[patId] = sum;
    }
    return counts;
  }, [project.patterns]);

  return (
    <div className="flex flex-col md:flex-row gap-3 h-full min-h-0">
      {/* LEFT (30% Width): 4×4 Bank of Available Patterns */}
      <div className="studio-module-seq w-full md:w-[30%] shrink-0 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 h-full min-h-0">

        <div className="grid grid-cols-4 grid-rows-4 gap-1.5 flex-1 min-h-0">
          {PATTERN_BANK_IDS.map((patId, idx) => {
            const meta = PATTERN_DESCRIPTIONS[patId] ?? {
              name: patId,
              color: '#94A3B8',
            };
            const activeStepsCount = activeStepsByPattern[patId] ?? 0;
            const isPreviewing = previewingPatId === patId;

            return (
              <div
                key={patId}
                ref={idx === 0 ? bankCellSampleRef : undefined}
                draggable
                onClick={() => {
                  onSelectSection?.(patId, null);
                  if (!isSongPlaying) {
                    void engine.previewPatternOnce(patId);
                  }
                }}
                onDragStart={(e) => {
                  const payload: DragPayload = {
                    source: 'bank',
                    patternId: patId,
                  };
                  e.dataTransfer.setData(
                    'application/json',
                    JSON.stringify(payload)
                  );
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                style={{
                  borderColor: isPreviewing ? '#FFFFFF' : `${meta.color}66`,
                  backgroundColor: isPreviewing
                    ? `${meta.color}48`
                    : `${meta.color}1C`,
                }}
                title={
                  isSongPlaying
                    ? `Drag ${patId} (${meta.name}) into the Song Matrix`
                    : `Click to preview ${patId} (${meta.name}) for 1 cycle, or drag into the Song Matrix`
                }
                className={`rounded-lg border p-1.5 flex flex-col justify-between cursor-pointer active:cursor-grabbing hover:brightness-125 transition-colors select-none min-h-0 ${
                  isPreviewing ? 'song-cell-playing-glow' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    style={{ color: isPreviewing ? '#FFFFFF' : meta.color }}
                    className="font-studio-mono text-[11px] font-bold leading-none"
                  >
                    {patId}
                  </span>
                  <span className="font-studio-mono text-[8px] text-gray-400">
                    {isPreviewing
                      ? '♪'
                      : activeStepsCount > 0
                        ? `${activeStepsCount}st`
                        : 'EMPTY'}
                  </span>
                </div>
                <div className="font-studio-mono text-[9px] font-bold text-gray-200 truncate">
                  {meta.name}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* RIGHT (~70% Width): 8×4+ Interactive Song Matrix + Isolated Song Play + Save & Export */}
      <div className="studio-module-mod flex-1 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 h-full min-h-0 min-w-0">
        {/* Top Bar: Song Play Control, Add Row, Save Song, & Audio/MIDI Export */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5 shrink-0">
          <div className="flex items-center gap-1.5 font-studio-mono text-[10px]">
            <button
              type="button"
              disabled={populatedCount === 0 && !isSongPlaying}
              onClick={() => void handleToggleSongPlay()}
              title="Play/Stop only the Song Arranger matrix sequence"
              className={`inline-grid place-items-center h-5 px-2.5 rounded border font-bold leading-none cursor-pointer transition-all ${
                isSongPlaying
                  ? 'bg-rose-500 border-rose-400 text-black shadow-[0_0_12px_rgba(244,63,94,0.5)] animate-pulse'
                  : populatedCount === 0
                    ? 'bg-white/5 border-transparent text-gray-500 cursor-not-allowed'
                    : 'bg-emerald-400 hover:bg-emerald-300 border-emerald-300 text-black shadow'
              }`}
            >
              <span
                aria-hidden={!isSongPlaying}
                className={`col-start-1 row-start-1 ${
                  isSongPlaying ? '' : 'invisible pointer-events-none select-none'
                }`}
              >
                ■ STOP SONG
              </span>
              <span
                aria-hidden={isSongPlaying}
                className={`col-start-1 row-start-1 ${
                  !isSongPlaying ? '' : 'invisible pointer-events-none select-none'
                }`}
              >
                ▶ PLAY SONG
              </span>
            </button>

            <button
              type="button"
              onClick={handleAddRow}
              className="h-5 px-2 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold leading-none cursor-pointer"
            >
              + ADD ROW ({rows})
            </button>

            <button
              type="button"
              onClick={handleClearMatrix}
              className="h-5 px-2 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 font-bold leading-none cursor-pointer"
            >
              CLEAR
            </button>
          </div>

          {/* Save Song to Project + Audio & MIDI Export */}
          <div className="flex flex-wrap items-center gap-1.5 font-studio-mono text-[9.5px]">
            <input
              type="text"
              aria-label="Song Arrangement Name"
              value={songTitle}
              onChange={(e) => setSongTitle(e.target.value)}
              placeholder="Song Name..."
              className="w-28 h-5 px-1.5 rounded bg-black/60 border border-white/15 text-white text-[9.5px]"
            />
            <button
              type="button"
              onClick={handleSaveSong}
              className="h-5 px-2.5 rounded bg-amber-400 hover:bg-amber-300 text-black font-bold cursor-pointer shadow"
            >
              💾 SAVE SONG
            </button>
            {saveNotice && (
              <span className="text-emerald-300 font-bold">{saveNotice}</span>
            )}

            <button
              type="button"
              onClick={onExportMasterWav}
              className="h-5 px-2 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-emerald-200 font-bold cursor-pointer"
            >
              🔊 .WAV
            </button>
            <button
              type="button"
              onClick={onExportStemsWav}
              className="h-5 px-2 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-200 font-bold cursor-pointer"
            >
              🎚️ STEMS
            </button>
            <button
              type="button"
              onClick={onExportMidi}
              className="h-5 px-2 rounded bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-500/40 text-indigo-200 font-bold cursor-pointer"
            >
              🎹 .MID
            </button>
          </div>
        </div>

        {/* 8-Column Song Arrangement Matrix (Expands to fill full right container width) */}
        <div className="flex-1 min-h-0 overflow-auto studio-thin-scroll py-0.5 relative">
          <div
            ref={gridRef}
            style={{
              gridAutoRows: isExpanded
                ? `${Math.max(52, bankCellSize?.h ?? 56)}px`
                : `${Math.max(36, Math.round((bankCellSize?.h ?? 48) * 0.68))}px`,
            }}
            className="grid w-full grid-cols-8 gap-1.5"
          >
            {cells.map((patId, idx) => {
              const meta = patId ? PATTERN_DESCRIPTIONS[patId] : null;
              const isPlayingThisCell = playingCellIdx === idx;
              const isSelectedThisCell =
                Boolean(patId) && selectedCellIdx === idx && !isPlayingThisCell;
              const isDragTarget = dragOverIdx === idx;
              const isDupSource = dupDrag?.srcIdx === idx;
              const isDupHover =
                dupDrag !== null &&
                dupDrag.hoverIdx === idx &&
                dupDrag.srcIdx !== idx;

              return (
                <div
                  key={idx}
                  data-song-cell-idx={idx}
                  draggable={Boolean(patId) && dupDrag === null}
                  onPointerDown={() => {
                    if (!patId) return;
                    if (longPressTimerRef.current !== null) {
                      window.clearTimeout(longPressTimerRef.current);
                    }
                    longPressTimerRef.current = window.setTimeout(() => {
                      longPressTimerRef.current = null;
                      suppressNextClickRef.current = true;
                      setDupDrag({
                        srcIdx: idx,
                        patternId: patId,
                        hoverIdx: idx,
                      });
                    }, 350);
                  }}
                  onPointerUp={() => {
                    if (longPressTimerRef.current !== null) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  onDragStart={(e) => {
                    if (longPressTimerRef.current !== null) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                    if (!patId || dupDragRef.current) {
                      e.preventDefault();
                      return;
                    }
                    const payload: DragPayload = {
                      source: 'grid',
                      index: idx,
                      patternId: patId,
                    };
                    e.dataTransfer.setData(
                      'application/json',
                      JSON.stringify(payload)
                    );
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverIdx !== idx) setDragOverIdx(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIdx === idx) setDragOverIdx(null);
                  }}
                  onDrop={(e) => handleDropOnCell(e, idx)}
                  onClick={() => handleCellClick(idx)}
                  onContextMenu={(e) => {
                    if (!patId) return;
                    e.preventDefault();
                    handleRemoveCell(idx);
                  }}
                  style={{
                    borderColor: isDupHover
                      ? '#34D399'
                      : isDupSource
                        ? '#FACC15'
                        : isPlayingThisCell || isSelectedThisCell
                          ? '#FFFFFF'
                          : isDragTarget
                            ? '#38BDF8'
                            : meta
                              ? meta.color
                              : 'rgba(255,255,255,0.12)',
                    backgroundColor: isDupHover
                      ? 'rgba(52,211,153,0.24)'
                      : isPlayingThisCell && meta
                        ? `${meta.color}55`
                        : isSelectedThisCell && meta
                          ? `${meta.color}3D`
                          : meta
                            ? `${meta.color}24`
                            : isDragTarget
                              ? 'rgba(56,189,248,0.18)'
                              : 'rgba(0,0,0,0.28)',
                  }}
                  title={
                    patId
                      ? `Slot ${idx + 1}: ${patId} (${meta?.name ?? ''}) — Click to view in Sequencer • ✕ or Right-click to remove • Drag to move • Long-click to duplicate`
                      : `Slot ${idx + 1} (Empty) — Drop a pattern here`
                  }
                  className={`rounded-lg border flex flex-col justify-between transition-colors select-none overflow-hidden ${
                    isExpanded ? 'p-1.5' : 'p-1'
                  } ${
                    patId ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
                  } ${isPlayingThisCell ? 'song-cell-playing-glow' : ''} ${
                    isSelectedThisCell ? 'ring-1 ring-white/80' : ''
                  } ${
                    isDupSource ? 'ring-2 ring-amber-400 animate-pulse' : ''
                  } ${isDupHover ? 'ring-2 ring-emerald-400' : ''}`}
                >
                  {patId ? (
                    <>
                      <div className="flex items-center justify-between gap-1 font-studio-mono">
                        <span
                          style={{
                            color: isPlayingThisCell ? '#FFFFFF' : meta?.color,
                          }}
                          className="text-[11px] font-bold leading-none"
                        >
                          {patId}
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="text-[8px] text-gray-400">
                            {isPlayingThisCell ? '▶' : `#${idx + 1}`}
                          </span>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveCell(idx);
                            }}
                            title={`Remove ${patId} from slot #${idx + 1}`}
                            className="w-3.5 h-3.5 rounded bg-black/35 hover:bg-rose-500/80 text-gray-300 hover:text-black text-[8px] leading-none flex items-center justify-center cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="font-studio-mono text-[9px] font-bold text-gray-200 truncate">
                        {meta?.name ?? patId}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between font-studio-mono text-[8px]">
                        <span className="text-gray-500">#{idx + 1}</span>
                      </div>
                      <div className="font-studio-mono text-[8px] text-gray-600 text-center my-auto">
                        EMPTY
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Occupied Cell Duplicate Conflict Prompt: Replace vs Switch */}
        {conflictPrompt && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
            onClick={() => setConflictPrompt(null)}
          >
            <div
              className="w-full max-w-sm rounded-xl border border-white/15 bg-[#12151E] p-4 shadow-2xl font-studio-mono"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-xs font-bold text-white mb-1.5">
                Slot #{conflictPrompt.dstIdx + 1} is already occupied ({conflictPrompt.dstPatId})
              </div>
              <p className="text-[11px] text-gray-300 mb-4">
                Duplicate <strong className="text-emerald-300">{conflictPrompt.srcPatId}</strong> from #{conflictPrompt.srcIdx + 1}: choose whether to replace #{conflictPrompt.dstIdx + 1} or switch both slots.
              </p>
              <div className="flex items-center justify-end gap-2 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setConflictPrompt(null)}
                  className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-gray-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextCells = [...cells];
                    nextCells[conflictPrompt.dstIdx] = conflictPrompt.srcPatId;
                    onUpdateSongGrid(rows, nextCells);
                    setConflictPrompt(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-black font-bold cursor-pointer"
                >
                  REPLACE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextCells = [...cells];
                    nextCells[conflictPrompt.dstIdx] = conflictPrompt.srcPatId;
                    nextCells[conflictPrompt.srcIdx] = conflictPrompt.dstPatId;
                    onUpdateSongGrid(rows, nextCells);
                    setConflictPrompt(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-black font-bold cursor-pointer"
                >
                  SWITCH
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Bar: Saved Songs Inside Project */}
        {savedSongs.length > 0 && (
          <div className="flex items-center gap-1.5 pt-1 border-t border-white/10 overflow-x-auto font-studio-mono text-[9px] shrink-0">
            <span className="text-amber-300 font-bold shrink-0">
              SAVED SONGS IN PROJECT:
            </span>
            {savedSongs.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/45 border border-white/15 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => onLoadSavedSong(s)}
                  className="text-gray-200 hover:text-amber-300 font-bold cursor-pointer"
                  title="Load this saved song into the matrix"
                >
                  🎼 {s.name} ({s.cells.filter(Boolean).length})
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSavedSong(s.id)}
                  className="text-gray-500 hover:text-rose-400 font-bold cursor-pointer pl-0.5"
                  title="Remove saved song from project"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
