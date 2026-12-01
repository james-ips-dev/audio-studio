/**
 * src/instruments/audio-arranger/components/ArrangerLibraryDrawer.tsx
 *
 * Unified 3-Tab Project, Audio Pool & Storage Health Modal Drawer
 * matching Groovebox v4 & Sampler Box v1.0:
 * 1. `📁 PROJECTS`       — Starter Sessions + User Saved Projects in `suite_audio-arranger_db` + JSON Import/Export
 * 2. `🎵 AUDIO POOL`     — Browse & Audition Shared Sample Bank + Scoped Arranger Stems
 * 3. `🧹 STORAGE & GC`   — IndexedDB storage metrics & 1-click "Clean Unused Stems" Garbage Collector
 */

import React, { useMemo, useState } from 'react';
import type {
  SampleStorageMetrics,
  StoredSampleBlobRecord,
} from '../../../core/sampleStorage';
import type { StoredPatchRecord } from '../../../core/types';
import { FACTORY_AUDIO_CATEGORIES } from '../presets/factoryAudioLibrary';
import {
  STARTER_PROJECT_STYLES,
  STARTER_PROJECTS,
  type StarterStyle,
} from '../presets/starterProjects';
import type { ArrangerProject } from '../types';

export interface ArrangerLibraryDrawerProps {
  open: boolean;
  project: ArrangerProject;
  savedProjects: StoredPatchRecord<ArrangerProject>[];
  sharedSamples: StoredSampleBlobRecord[];
  arrangerStems: StoredSampleBlobRecord[];
  storageMetrics: SampleStorageMetrics;
  onClose: () => void;
  onRenameProject: (name: string) => void;
  onSaveProject: (asCopy?: boolean) => void;
  onLoadSavedProject: (rec: StoredPatchRecord<ArrangerProject>) => void;
  onDeleteSavedProject: (id: string) => void;
  onLoadDemoSession: () => void;
  onLoadStarterProject: (starterId: string) => void;
  onNewMultiTrack: () => void;
  onNewSingleClipEditor: () => void;
  onImportProjectJson: (file: File) => void;
  onExportProjectJson: () => void;
  onImportAudioFiles: (files: FileList | File[]) => void;
  onAuditionSample: (sampleId: string) => void;
  onInsertSampleAtPlayhead: (sampleId: string, onNewTrack: boolean) => void;
  onCleanUnusedStems: () => void;
}

export const ArrangerLibraryDrawer: React.FC<ArrangerLibraryDrawerProps> = ({
  open,
  project,
  savedProjects,
  sharedSamples,
  arrangerStems,
  storageMetrics,
  onClose,
  onRenameProject,
  onSaveProject,
  onLoadSavedProject,
  onDeleteSavedProject,
  onLoadStarterProject,
  onNewMultiTrack,
  onNewSingleClipEditor,
  onImportProjectJson,
  onExportProjectJson,
  onImportAudioFiles,
  onAuditionSample,
  onInsertSampleAtPlayhead,
  onCleanUnusedStems,
}) => {
  const [tab, setTab] = useState<'projects' | 'pool' | 'storage'>('projects');
  const [starterStyle, setStarterStyle] = useState<StarterStyle>('All');
  const [starterQuery, setStarterQuery] = useState('');
  const [poolSource, setPoolSource] = useState<'all' | 'factory' | 'shared' | 'arranger'>('all');
  const [poolCategory, setPoolCategory] = useState<string>('All');
  const [poolQuery, setPoolQuery] = useState('');

  const filteredStarters = useMemo(() => {
    const q = starterQuery.trim().toLowerCase();
    return STARTER_PROJECTS.filter((sp) => {
      if (starterStyle !== 'All' && sp.style !== starterStyle) return false;
      if (
        q &&
        !sp.name.toLowerCase().includes(q) &&
        !sp.style.toLowerCase().includes(q) &&
        !sp.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [starterStyle, starterQuery]);

  const filteredPool = useMemo(() => {
    const q = poolQuery.trim().toLowerCase();
    const factoryItems = sharedSamples.filter((s) => s.isFactory);
    const userShared = sharedSamples.filter((s) => !s.isFactory);
    const baseList =
      poolSource === 'factory'
        ? factoryItems
        : poolSource === 'shared'
          ? userShared
          : poolSource === 'arranger'
            ? arrangerStems
            : [...factoryItems, ...arrangerStems, ...userShared];

    return baseList.filter((s) => {
      if (
        poolCategory !== 'All' &&
        !s.tags.some((t) => t.toLowerCase() === poolCategory.toLowerCase())
      ) {
        return false;
      }
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.tags.some((t) => t.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [sharedSamples, arrangerStems, poolSource, poolCategory, poolQuery]);

  if (!open) return null;

  const usedMb = (storageMetrics.totalBytes / (1024 * 1024)).toFixed(2);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[82vh] max-h-[660px] rounded-2xl border border-white/15 bg-[#12151E] shadow-2xl flex flex-col overflow-hidden text-left font-studio-mono"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-4 py-3 border-b border-white/10 bg-[#0E1118] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shadow-[0_0_8px_#A855F7]" />
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              AUDIO ARRANGER // PROJECT & MEDIA LIBRARY
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[10px]">
            {(
              [
                { id: 'projects', label: '📁 PROJECTS' },
                { id: 'pool', label: '🎵 AUDIO POOL' },
                { id: 'storage', label: '🧹 STORAGE & GC' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-2.5 py-1 rounded-md font-bold border cursor-pointer ${
                  tab === t.id
                    ? 'bg-purple-400 text-black border-purple-200'
                    : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                }`}
              >
                {t.label}
              </button>
            ))}

            <button
              type="button"
              onClick={onClose}
              className="ml-2 px-2 py-1 rounded bg-white/5 hover:bg-white/15 text-gray-300 text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 studio-thin-scroll">
          {tab === 'projects' && (
            <>
              {/* Current Active Session Save Bar */}
              <div className="rounded-xl border border-purple-400/35 bg-black/40 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <span className="text-[10px] text-gray-400 font-bold">
                    PROJECT NAME:
                  </span>
                  <input
                    type="text"
                    value={project.name}
                    onChange={(e) => onRenameProject(e.target.value)}
                    className="flex-1 bg-[#161A24] border border-white/15 rounded px-2.5 py-1 text-xs font-bold text-white"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onSaveProject(false)}
                    className="px-3 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-black font-bold cursor-pointer"
                  >
                    💾 SAVE
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveProject(true)}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold cursor-pointer"
                  >
                    SAVE COPY
                  </button>
                  <button
                    type="button"
                    onClick={onExportProjectJson}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold cursor-pointer"
                  >
                    EXPORT .JSON
                  </button>
                  <label className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold cursor-pointer">
                    IMPORT .JSON
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          onImportProjectJson(f);
                          e.target.value = '';
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Blank Templates */}
              <div>
                <div className="text-[10px] font-bold text-gray-400 uppercase mb-2">
                  BLANK WORKFLOW TEMPLATES
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      onNewSingleClipEditor();
                      onClose();
                    }}
                    className="p-2.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-left cursor-pointer"
                  >
                    <div className="font-bold text-emerald-200">
                      🎙️ Single-Clip Editor (Audacity Style)
                    </div>
                    <div className="text-[9px] text-gray-400 mt-0.5">
                      1 tall stereo track with timecode & automation line for editing one file
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onNewMultiTrack();
                      onClose();
                    }}
                    className="p-2.5 rounded-xl border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 text-left cursor-pointer"
                  >
                    <div className="font-bold text-sky-200">
                      📄 Blank 4-Track DAW Session
                    </div>
                    <div className="text-[9px] text-gray-400 mt-0.5">
                      Clean multi-track arrangement ready for stems, loops, and mic takes
                    </div>
                  </button>
                </div>
              </div>

              {/* Starter Projects Browser */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] font-bold text-gray-400 uppercase">
                    STARTER PROJECTS ({filteredStarters.length} / {STARTER_PROJECTS.length})
                  </div>
                  <input
                    type="text"
                    value={starterQuery}
                    onChange={(e) => setStarterQuery(e.target.value)}
                    placeholder="Search starter styles..."
                    className="h-7 w-48 rounded-md bg-black/50 border border-white/15 px-2 text-[10px] text-white placeholder:text-gray-500 focus:outline-none focus:border-purple-400"
                  />
                </div>

                <div className="flex items-center gap-1 overflow-x-auto pb-1">
                  {STARTER_PROJECT_STYLES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStarterStyle(st)}
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold border shrink-0 cursor-pointer ${
                        starterStyle === st
                          ? 'bg-purple-400 text-black border-purple-200'
                          : 'bg-black/40 text-gray-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {st.toUpperCase()}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[10px]">
                  {filteredStarters.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        onLoadStarterProject(sp.id);
                        onClose();
                      }}
                      className="p-2.5 rounded-xl border border-white/15 bg-black/40 hover:bg-white/10 hover:border-purple-400/50 text-left cursor-pointer transition-all flex flex-col justify-between gap-1.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-bold text-white truncate">
                            {sp.name}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[8px] font-bold text-black shrink-0"
                            style={{ backgroundColor: sp.accentColor }}
                          >
                            {sp.style.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-[9px] text-gray-400 mt-1 line-clamp-2">
                          {sp.description}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[8.5px] text-gray-300 font-bold pt-1 border-t border-white/5">
                        <span>{sp.bpm} BPM</span>
                        <span>•</span>
                        <span>{sp.trackCount} TRACKS</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* User Saved Projects */}
              <div>
                <div className="text-[10px] font-bold text-gray-400 uppercase mb-2">
                  SAVED PROJECTS ({savedProjects.length})
                </div>
                {savedProjects.length === 0 ? (
                  <div className="p-5 rounded-xl border border-white/10 bg-black/30 text-center text-[10px] text-gray-400">
                    No saved projects yet. Click SAVE above to store your arrangement in IndexedDB.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {savedProjects.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-lg border border-white/10 bg-black/40 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-white">
                            {rec.name}
                          </div>
                          <div className="text-[9px] text-gray-400">
                            Updated {new Date(rec.updatedAt).toLocaleString()} •{' '}
                            {rec.payload.tracks.length} tracks •{' '}
                            {rec.payload.clips.length} clips
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadSavedProject(rec);
                              onClose();
                            }}
                            className="px-3 py-1 rounded bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/50 text-purple-200 font-bold cursor-pointer"
                          >
                            LOAD
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSavedProject(rec.id)}
                            className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 text-rose-300 cursor-pointer"
                          >
                            DELETE
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'pool' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-black/50 p-0.5 rounded-lg border border-white/15 text-[9.5px]">
                  {(
                    [
                      { id: 'all', label: 'ALL SOURCES' },
                      { id: 'factory', label: '🏭 FACTORY LIBRARY' },
                      { id: 'shared', label: '🥁 SAMPLE BANK' },
                      { id: 'arranger', label: '🎙️ ARRANGER STEMS' },
                    ] as const
                  ).map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setPoolSource(src.id)}
                      className={`px-2 py-1 rounded font-bold cursor-pointer ${
                        poolSource === src.id
                          ? 'bg-emerald-400 text-black'
                          : 'text-gray-300 hover:text-white'
                      }`}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={poolQuery}
                    onChange={(e) => setPoolQuery(e.target.value)}
                    placeholder="Search audio by name or tag..."
                    className="h-7 w-44 rounded-md bg-black/50 border border-white/15 px-2 text-[10px] text-white placeholder:text-gray-500 focus:outline-none focus:border-purple-400"
                  />
                  <label className="px-3 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-400 text-black text-[10px] font-bold cursor-pointer">
                    + IMPORT AUDIO
                    <input
                      type="file"
                      accept="audio/*,.wav,.mp3,.ogg,.flac,.webm,.m4a"
                      multiple
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          onImportAudioFiles(e.target.files);
                          e.target.value = '';
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Part Category Filter Pills */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {['All', ...FACTORY_AUDIO_CATEGORIES, 'Recorded'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPoolCategory(cat)}
                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold border shrink-0 cursor-pointer ${
                      poolCategory === cat
                        ? 'bg-cyan-400 text-black border-cyan-200'
                        : 'bg-black/40 text-gray-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {cat.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredPool.map((s) => (
                  <div
                    key={s.sampleId}
                    className="rounded-lg border border-white/10 bg-black/40 p-2 flex items-center justify-between gap-2 text-[10px]"
                  >
                    <button
                      type="button"
                      onClick={() => onAuditionSample(s.sampleId)}
                      className="w-7 h-7 rounded bg-white/10 hover:bg-purple-500/35 text-white font-bold shrink-0 cursor-pointer"
                    >
                      ▶
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white truncate">
                        {s.name}
                      </div>
                      <div className="text-[8.5px] text-gray-400 flex items-center gap-1.5">
                        <span>{s.durationSec.toFixed(2)}s</span>
                        <span>•</span>
                        <span>{(s.sizeBytes / 1024).toFixed(0)} KB</span>
                        {s.tags[1] && (
                          <span className="text-cyan-300 font-bold">
                            {s.tags[1].toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onInsertSampleAtPlayhead(s.sampleId, false);
                          onClose();
                        }}
                        className="px-2 py-1 rounded bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/45 text-purple-200 font-bold cursor-pointer"
                      >
                        + TRK
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onInsertSampleAtPlayhead(s.sampleId, true);
                          onClose();
                        }}
                        className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold cursor-pointer"
                      >
                        + NEW
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'storage' && (
            <div className="rounded-xl border border-white/10 bg-black/40 p-4 space-y-3 text-xs">
              <div className="font-bold text-white">
                ISOLATED DATABASE: `suite_audio-arranger_db`
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px]">
                <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                  <div className="text-gray-400">SAVED PROJECTS</div>
                  <div className="text-base font-bold text-purple-300 mt-1">
                    {storageMetrics.projectCount}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                  <div className="text-gray-400">ARRANGER STEMS</div>
                  <div className="text-base font-bold text-sky-300 mt-1">
                    {storageMetrics.userSampleCount}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                  <div className="text-gray-400">AUDIO STORAGE USED</div>
                  <div className="text-base font-bold text-emerald-300 mt-1">
                    {usedMb} MB
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-gray-400">
                Shared Sample Bank items are read non-destructively from `suite_sample-groovebox_db` without modifying Sampler Box. Cleaning unused stems only removes unreferenced audio files inside `suite_audio-arranger_db`.
              </p>
              <button
                type="button"
                onClick={onCleanUnusedStems}
                className="px-3.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 text-amber-200 text-[10px] font-bold cursor-pointer"
              >
                🧹 CLEAN UNUSED ARRANGER AUDIO BLOBS
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
