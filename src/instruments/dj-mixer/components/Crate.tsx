import React, { useRef, useState } from 'react';
import type { Language } from '../../../core/useTranslation';
import { djT } from '../i18n';
import {
  type CrateFilter,
  type DeckId,
  type DjTrackRecord,
  formatTimeMMSS,
} from '../types';

export interface CrateProps {
  tracks: DjTrackRecord[];
  loadedDeckA: string | null;
  loadedDeckB: string | null;
  importingCount: number;
  language: Language;
  onLoad: (trackId: string, deckId: DeckId) => void;
  onImportFiles: (files: FileList | File[]) => void;
  onDeleteTrack: (trackId: string) => void;
}

export const Crate: React.FC<CrateProps> = ({
  tracks,
  loadedDeckA,
  loadedDeckB,
  importingCount,
  language,
  onLoad,
  onImportFiles,
  onDeleteTrack,
}) => {
  const [filter, setFilter] = useState<CrateFilter>('all');
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = tracks.filter((t) => {
    if (filter === 'demo') return t.source === 'demo';
    if (filter === 'user') return t.source === 'user';
    return true;
  });

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`dj-panel rounded-lg p-2.5 flex flex-col gap-2 transition-colors ${
        isDragging ? 'border-cyan-400 bg-cyan-500/10' : ''
      }`}
    >
      {/* Header / Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="font-studio-mono text-[10px] font-black tracking-wider text-cyan-400 uppercase">
            {djT(language, 'TRACK CRATE', 'トラック・クレート')} ({filtered.length})
          </span>
          {importingCount > 0 && (
            <span className="font-studio-mono text-[9px] text-amber-300 animate-pulse">
              {djT(language, `ANALYZING ${importingCount}...`, `解析中 ${importingCount}...`)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded bg-black/30 p-0.5 border border-white/10">
            {(['all', 'demo', 'user'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2 py-0.5 rounded font-studio-mono text-[9px] font-bold uppercase cursor-pointer transition-colors ${
                  filter === key
                    ? 'bg-cyan-500/25 text-cyan-300'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {key === 'all'
                  ? djT(language, 'ALL', 'すべて')
                  : key === 'demo'
                    ? djT(language, 'DEMO', 'デモ')
                    : djT(language, 'USER', '追加')}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-studio-mono text-[10px] font-bold cursor-pointer transition-colors"
          >
            + {djT(language, 'IMPORT MP3/WAV', 'MP3/WAV追加')}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.flac,.ogg,audio/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onImportFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
        </div>
      </div>

      {/* Track List */}
      <div className="max-h-44 overflow-y-auto studio-thin-scroll flex flex-col gap-1 pr-0.5">
        {filtered.length === 0 ? (
          <div className="py-5 text-center font-studio-mono text-[10px] text-gray-400 border border-dashed border-white/15 rounded-md">
            {djT(
              language,
              'Drag & drop .mp3 / .wav / .m4a / .flac files here or click Import',
              '.mp3 / .wav / .m4a / .flac をドラッグ＆ドロップ、または「追加」をクリック'
            )}
          </div>
        ) : (
          filtered.map((tr) => {
            const onA = loadedDeckA === tr.id;
            const onB = loadedDeckB === tr.id;
            return (
              <div
                key={tr.id}
                className="dj-card rounded px-2 py-1.5 flex items-center justify-between gap-2 text-[10px]"
              >
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded font-studio-mono text-[8px] font-black uppercase shrink-0 ${
                      tr.source === 'demo'
                        ? 'bg-purple-500/20 text-purple-300 border border-purple-400/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    }`}
                  >
                    {tr.source === 'demo' ? 'DEMO' : 'USER'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-white truncate leading-tight">
                      {tr.title}
                    </div>
                    <div className="font-studio-mono text-[9px] text-gray-400 truncate leading-tight">
                      {tr.artist}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 font-studio-mono">
                  <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-black/30 text-amber-300 text-[9px] font-bold">
                    {tr.bpm.toFixed(1)} BPM
                  </span>
                  <span className="hidden md:inline text-gray-400 text-[9px] w-10 text-right">
                    {formatTimeMMSS(tr.durationSec)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLoad(tr.id, 'A')}
                    className={`px-2 py-1 rounded text-[9px] font-black border cursor-pointer transition-colors ${
                      onA
                        ? 'bg-cyan-500 text-black border-cyan-300'
                        : 'bg-cyan-500/15 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-300'
                    }`}
                  >
                    LOAD A
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoad(tr.id, 'B')}
                    className={`px-2 py-1 rounded text-[9px] font-black border cursor-pointer transition-colors ${
                      onB
                        ? 'bg-orange-500 text-black border-orange-300'
                        : 'bg-orange-500/15 hover:bg-orange-500/30 border-orange-400/50 text-orange-300'
                    }`}
                  >
                    LOAD B
                  </button>
                  {tr.source === 'user' && (
                    <button
                      type="button"
                      onClick={() => onDeleteTrack(tr.id)}
                      title={djT(language, 'Remove track', 'トラックを削除')}
                      className="px-1.5 py-1 rounded bg-white/5 hover:bg-rose-500/30 border border-white/10 text-gray-400 hover:text-rose-300 text-[9px] cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
