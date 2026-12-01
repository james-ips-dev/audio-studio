/**
 * src/instruments/audio-arranger/components/tabs/MediaBrowserTab.tsx
 *
 * Dual-Source Media & Sample Bank Browser:
 * 1. `SHARED SAMPLE BANK` — Read-only access to `suite_sample-groovebox_db` user samples
 *    via `src/core/sampleStorage.ts` + 6 built-in Studio Factory Loops (120 BPM).
 * 2. `ARRANGER STEMS & TAKES` — Scoped exclusively to `suite_audio-arranger_db` so long
 *    multi-minute stems, full songs, and mic takes never clutter Sampler Box!
 * Supports search, tag pills, tap-to-audition, drag-to-timeline, + Playhead, and + New Track.
 */

import React, { useMemo, useState } from 'react';
import type { StoredSampleBlobRecord } from '../../../../core/sampleStorage';
import { FACTORY_AUDIO_CATEGORIES } from '../../presets/factoryAudioLibrary';
import { SAMPLE_DRAG_MIME } from '../TimelineWorkspace';

export interface MediaBrowserTabProps {
  sharedSamples: StoredSampleBlobRecord[];
  arrangerStems: StoredSampleBlobRecord[];
  onAuditionSample: (sampleId: string) => void;
  onInsertSampleAtPlayhead: (sampleId: string, onNewTrack: boolean) => void;
  onImportAudioFiles: (files: FileList | File[]) => void;
  onDeleteArrangerStem: (sampleId: string) => void;
}

const TAG_FILTERS = [
  'All',
  ...FACTORY_AUDIO_CATEGORIES,
  'Loop',
  'One-Shot',
  'Stem',
  'Recorded',
] as const;

export const MediaBrowserTab: React.FC<MediaBrowserTabProps> = ({
  sharedSamples,
  arrangerStems,
  onAuditionSample,
  onInsertSampleAtPlayhead,
  onImportAudioFiles,
  onDeleteArrangerStem,
}) => {
  const [sourceTab, setSourceTab] = useState<'factory' | 'shared' | 'arranger'>('factory');
  const [activeTag, setActiveTag] = useState<string>('All');
  const [query, setQuery] = useState<string>('');

  const factorySamples = useMemo(
    () => sharedSamples.filter((s) => s.isFactory),
    [sharedSamples]
  );
  const userSharedSamples = useMemo(
    () => sharedSamples.filter((s) => !s.isFactory),
    [sharedSamples]
  );

  const activeList =
    sourceTab === 'factory'
      ? factorySamples
      : sourceTab === 'shared'
        ? userSharedSamples
        : arrangerStems;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeList.filter((item) => {
      if (
        activeTag !== 'All' &&
        !item.tags.some((t) => t.toLowerCase() === activeTag.toLowerCase())
      ) {
        return false;
      }
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.tags.some((t) => t.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [activeList, activeTag, query]);

  return (
    <div className="rounded-xl border border-white/10 studio-module-bio p-2 flex flex-col gap-1.5 h-full min-h-0">
      {/* Top Toolbar: Source Switcher, Search & File Import */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-black/50 p-0.5 rounded-lg border border-white/15 font-studio-mono text-[9.5px]">
          <button
            type="button"
            onClick={() => setSourceTab('factory')}
            className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-all ${
              sourceTab === 'factory'
                ? 'bg-emerald-400 text-black shadow'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            🏭 FACTORY ({factorySamples.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('shared')}
            className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-all ${
              sourceTab === 'shared'
                ? 'bg-cyan-400 text-black shadow'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            🥁 SAMPLE BANK ({userSharedSamples.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('arranger')}
            className={`px-2.5 py-1 rounded font-bold cursor-pointer transition-all ${
              sourceTab === 'arranger'
                ? 'bg-purple-400 text-black shadow'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            🎙️ ARRANGER STEMS ({arrangerStems.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-studio-mono text-[9.5px]">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search loops, stems, samples..."
            className="h-7 w-44 sm:w-56 rounded-md bg-black/50 border border-white/15 px-2 text-white placeholder:text-gray-500 focus:outline-none focus:border-purple-400"
          />

          <label className="h-7 px-2.5 rounded-md bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/50 text-purple-200 font-bold flex items-center cursor-pointer">
            <span>+ IMPORT AUDIO</span>
            <input
              type="file"
              accept="audio/*,.wav,.mp3,.ogg,.flac,.webm,.m4a"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onImportAudioFiles(e.target.files);
                  setSourceTab('arranger');
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Category Tag Filter Pills */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5 font-studio-mono text-[8.5px]">
        {TAG_FILTERS.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => setActiveTag(tag)}
            className={`px-2 py-0.5 rounded-full font-bold border shrink-0 cursor-pointer ${
              activeTag === tag
                ? 'bg-cyan-400 text-black border-cyan-200'
                : 'bg-black/40 text-gray-300 border-white/10 hover:bg-white/10'
            }`}
          >
            {tag.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Draggable Sample / Stem Cards Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-thin-scroll grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-1.5 pr-1">
        {filtered.length === 0 ? (
          <div className="col-span-full py-6 text-center font-studio-mono text-[10px] text-gray-400">
            {sourceTab === 'arranger'
              ? 'No arranger stems or mic recordings yet — click "+ IMPORT AUDIO" or drag WAV/MP3 files onto the timeline!'
              : 'No matching samples found for this filter.'}
          </div>
        ) : (
          filtered.map((item) => {
            const peaks = item.peaks ?? [];
            return (
              <div
                key={item.sampleId}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(SAMPLE_DRAG_MIME, item.sampleId);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                title="Drag onto any track in the timeline, or click + PLAYHEAD / + NEW TRK"
                className="rounded-lg border border-white/10 bg-black/45 hover:bg-black/65 hover:border-purple-400/45 p-2 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition-all"
              >
                {/* Audition Play Button + Mini Peak Bars */}
                <button
                  type="button"
                  onClick={() => onAuditionSample(item.sampleId)}
                  title="Preview Audio"
                  className="w-7 h-7 rounded-md bg-white/10 hover:bg-purple-500/35 border border-white/15 text-white font-studio-mono text-[10px] font-bold shrink-0 cursor-pointer"
                >
                  ▶
                </button>

                <div className="min-w-0 flex-1">
                  <div className="font-studio-mono text-[10px] font-bold text-white truncate">
                    {item.name}
                  </div>
                  <div className="flex items-center gap-1.5 font-studio-mono text-[8px] text-gray-400">
                    <span>{item.durationSec.toFixed(2)}s</span>
                    <span>•</span>
                    <span>{item.channels === 2 ? 'STEREO' : 'MONO'}</span>
                    {item.isFactory && (
                      <span className="text-emerald-300 font-bold">FACTORY</span>
                    )}
                  </div>
                  {peaks.length > 0 && (
                    <div className="h-3 mt-1 flex items-end gap-[1px] opacity-80">
                      {peaks.slice(0, 40).map((pk, idx) => (
                        <span
                          key={idx}
                          className="flex-1 bg-cyan-400/80 rounded-t-[1px]"
                          style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick Timeline Placement Actions */}
                <div className="flex items-center gap-1 shrink-0 font-studio-mono text-[8.5px]">
                  <button
                    type="button"
                    onClick={() => onInsertSampleAtPlayhead(item.sampleId, false)}
                    title="Insert clip on Focused Track at Playhead"
                    className="px-2 py-1 rounded bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/45 text-purple-200 font-bold cursor-pointer"
                  >
                    + TRK
                  </button>
                  <button
                    type="button"
                    onClick={() => onInsertSampleAtPlayhead(item.sampleId, true)}
                    title="Create a New Track and place this clip at Playhead"
                    className="px-1.5 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold cursor-pointer"
                  >
                    + NEW
                  </button>
                  {sourceTab === 'arranger' && !item.isFactory && (
                    <button
                      type="button"
                      onClick={() => onDeleteArrangerStem(item.sampleId)}
                      title="Delete from Arranger Library"
                      className="px-1.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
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
