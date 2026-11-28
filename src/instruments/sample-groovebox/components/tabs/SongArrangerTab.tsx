/**
 * src/instruments/sample-groovebox/components/tabs/SongArrangerTab.tsx
 *
 * 8-Column Song Arrangement Matrix, Live Song Playhead, Saved Song Snapshots,
 * and Master / 8-Stem / MIDI Bounce Controls.
 */

import React, { useEffect, useState } from 'react';
import type { SampleGrooveboxEngine } from '../../audio/SampleGrooveboxEngine';
import { PATTERN_BANK_IDS } from '../../presets/factoryProjects';
import type {
  SamplerGrooveboxProject,
  SavedSongArrangement,
} from '../../types';

export interface SongArrangerTabProps {
  project: SamplerGrooveboxProject;
  engine: SampleGrooveboxEngine;
  isExpanded?: boolean;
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

const COLS = 8;

export const SongArrangerTab: React.FC<SongArrangerTabProps> = ({
  project,
  engine,
  onUpdateSongGrid,
  onSaveSongToProject,
  onLoadSavedSong,
  onDeleteSavedSong,
  onExportMasterWav,
  onExportStemsWav,
  onExportMidi,
}) => {
  const [selectedBrushPat, setSelectedBrushPat] = useState<string>('A1');
  const [playingCell, setPlayingCell] = useState<number | null>(null);
  const [previewPat, setPreviewPat] = useState<string | null>(null);
  const [songName, setSongName] = useState(
    () => `Arrangement ${(project.savedSongs?.length ?? 0) + 1}`
  );

  const rows = project.songGrid?.rows ?? 4;
  const cells = React.useMemo(() => {
    const raw = project.songGrid?.cells ?? [];
    const len = rows * COLS;
    const out = raw.slice(0, len);
    while (out.length < len) out.push(null);
    return out;
  }, [project.songGrid, rows]);

  useEffect(() => {
    const unsubCell = engine.onSongPlayhead((idx) => setPlayingCell(idx));
    const unsubPrev = engine.onSongPreview((pid) => setPreviewPat(pid));
    return () => {
      unsubCell();
      unsubPrev();
    };
  }, [engine]);

  const isSongPlaying = engine.isSongPlaybackActive();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 h-full overflow-hidden font-studio-mono">
      {/* Left 8 Cols: Song Arrangement Grid */}
      <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col gap-2 min-h-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[9.5px] shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (isSongPlaying) engine.stopSongPlayback();
                else void engine.startSongPlayback(cells);
              }}
              className={`h-7 px-3 rounded-md font-bold cursor-pointer ${
                isSongPlaying
                  ? 'bg-rose-500 text-black'
                  : 'bg-emerald-400 text-black'
              }`}
            >
              {isSongPlaying ? '■ STOP SONG' : '▶ PLAY SONG'}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSongGrid(rows + 1, [...cells, ...Array(COLS).fill(null)])
              }
              className="h-7 px-2 rounded bg-white/8 hover:bg-white/15 border border-white/10 text-gray-200 font-bold cursor-pointer"
            >
              + ROW
            </button>

            <button
              type="button"
              onClick={() => onUpdateSongGrid(4, new Array(32).fill(null))}
              className="h-7 px-2 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 text-rose-300 font-bold cursor-pointer"
            >
              CLEAR GRID
            </button>
          </div>

          <span className="text-gray-400">
            Click cell to paint <strong className="text-emerald-300">{selectedBrushPat}</strong> • Right-click to erase
          </span>
        </div>

        {/* Pattern Brush Palette */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 shrink-0 text-[9.5px]">
          {PATTERN_BANK_IDS.map((pid) => (
            <button
              key={pid}
              type="button"
              onClick={() => setSelectedBrushPat(pid)}
              onDoubleClick={() => void engine.previewPatternOnce(pid)}
              className={`h-6 px-2 rounded border font-bold cursor-pointer shrink-0 ${
                selectedBrushPat === pid
                  ? 'bg-emerald-400 text-black border-emerald-300'
                  : previewPat === pid
                    ? 'bg-amber-400 text-black border-amber-300'
                    : 'bg-black/40 text-gray-300 border-white/10 hover:bg-white/10'
              }`}
              title="Click to select brush • Double-click to preview pattern"
            >
              {pid}
            </button>
          ))}
        </div>

        {/* 8-Column Song Cell Matrix */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-8 gap-1.5 content-start">
          {cells.map((cellPat, idx) => {
            const isPlayingHere = playingCell === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  const next = [...cells];
                  next[idx] = next[idx] === selectedBrushPat ? null : selectedBrushPat;
                  onUpdateSongGrid(rows, next);
                  engine.updateSongMatrix(next);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  const next = [...cells];
                  next[idx] = null;
                  onUpdateSongGrid(rows, next);
                  engine.updateSongMatrix(next);
                }}
                className={`h-10 rounded-lg border text-xs font-bold cursor-pointer transition-all ${
                  isPlayingHere
                    ? 'bg-emerald-400 text-black border-white shadow-lg scale-[1.03]'
                    : cellPat
                      ? 'bg-[#1F2638] text-emerald-300 border-emerald-400/45 hover:bg-[#273047]'
                      : 'bg-black/35 text-gray-600 border-white/8 hover:border-white/20'
                }`}
              >
                {cellPat ?? `${idx + 1}`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right 4 Cols: Save/Load Song Arrangements & Stem/WAV/MIDI Exports */}
      <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 text-[10px] overflow-y-auto">
        <div className="flex flex-col gap-2">
          <span className="font-bold text-white">SAVED SONG ARRANGEMENTS</span>
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={songName}
              onChange={(e) => setSongName(e.target.value)}
              className="h-7 flex-1 rounded bg-black/50 border border-white/15 px-2 text-white"
            />
            <button
              type="button"
              onClick={() => onSaveSongToProject(songName, rows, cells)}
              className="h-7 px-2.5 rounded bg-emerald-400 text-black font-bold cursor-pointer"
            >
              SAVE
            </button>
          </div>

          <div className="flex flex-col gap-1 max-h-32 overflow-y-auto">
            {(project.savedSongs ?? []).map((sv) => (
              <div
                key={sv.id}
                className="flex items-center justify-between bg-black/35 rounded px-2 py-1 border border-white/5"
              >
                <span className="text-gray-200 truncate">{sv.name}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onLoadSavedSong(sv)}
                    className="px-2 py-0.5 rounded bg-sky-400 text-black font-bold cursor-pointer"
                  >
                    LOAD
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedSong(sv.id)}
                    className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-black/35 border border-white/10 p-2.5 flex flex-col gap-1.5">
          <span className="font-bold text-white">STUDIO BOUNCE EXPORTS</span>
          <button
            type="button"
            onClick={onExportMasterWav}
            className="h-8 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 font-bold cursor-pointer"
          >
            🔊 EXPORT MASTER PATTERN WAV
          </button>
          <button
            type="button"
            onClick={onExportStemsWav}
            className="h-8 rounded bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/40 text-purple-200 font-bold cursor-pointer"
          >
            🎚️ EXPORT ALL 8 STEMS WAV
          </button>
          <button
            type="button"
            onClick={onExportMidi}
            className="h-8 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
          >
            🎹 EXPORT MULTI-TRACK MIDI
          </button>
        </div>
      </div>
    </div>
  );
};
