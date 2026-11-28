/**
 * src/instruments/sample-groovebox/components/LibraryProjectDrawer.tsx
 *
 * Clean, Touch-Friendly 3-Tab Library & Project Modal/Drawer:
 * 1. `📁 PROJECTS`        — Starter Demo Projects + User Saved Projects (Save, Save As, Duplicate, Delete)
 * 2. `🥁 KITS & SAMPLES`  — 8-Track Kits, Single Samples (with Tag Filter Pills, Search & Tap-to-Preview),
 *                           and On-Demand CC0 Sample Packs!
 * 3. `📦 IMPORT & STORAGE`— Multi-file Audio / `.zip` Pack / `.sgb.zip` Bundle Import & Export,
 *                           WAV/Stem/MIDI Bounce, Storage Health Meter & "Clean Unused Samples" GC!
 */

import React, { useMemo, useState } from 'react';
import type {
  SampleStorageMetrics,
  StoredSampleBlobRecord,
  StoredSampleKitRecord,
  StoredSamplePresetRecord,
} from '../../../core/sampleStorage';
import type { StoredPatchRecord } from '../../../core/types';
import { STARTER_PROJECT_SPECS } from '../presets/factoryProjects';
import { DEFAULT_CC0_ONLINE_PACKS } from '../presets/factorySampleGenerator';
import type {
  SampleCategoryTag,
  SampleEngineConfig,
  SamplerGrooveboxProject,
} from '../types';

export type LibraryDrawerTab = 'projects' | 'kits' | 'import';

export interface LibraryProjectDrawerProps {
  open: boolean;
  initialTab?: LibraryDrawerTab;
  project: SamplerGrooveboxProject;
  focusedTrackIndex: number;
  savedProjects: StoredPatchRecord<SamplerGrooveboxProject>[];
  sampleBlobs: StoredSampleBlobRecord[];
  sampleKits: StoredSampleKitRecord<SampleEngineConfig>[];
  userSamplePresets: StoredSamplePresetRecord<SampleEngineConfig>[];
  storageMetrics: SampleStorageMetrics;
  onClose: () => void;
  onRenameProject: (nextName: string) => void;
  onLoadStarterProject: (specId: string) => void;
  onSaveProject: (asNewCopy?: boolean) => void;
  onLoadSavedProject: (rec: StoredPatchRecord<SamplerGrooveboxProject>) => void;
  onDeleteSavedProject: (id: string) => void;
  onLoadKit: (kit: StoredSampleKitRecord<SampleEngineConfig>) => void;
  onSaveCurrentAsKit: (kitName: string) => void;
  onDeleteUserKit: (kitId: string) => void;
  onLoadUserSamplePreset: (
    trackIndex: number,
    preset: StoredSamplePresetRecord<SampleEngineConfig>
  ) => void;
  onRenameUserSamplePreset: (presetId: string, nextName: string) => void;
  onDeleteUserSamplePreset: (presetId: string) => void;
  onAuditionSample: (sampleId: string) => void;
  onAssignSampleToTrack: (trackIndex: number, sampleId: string) => void;
  onImportFiles: (files: FileList | File[]) => void;
  onExportZipBundle: () => void;
  onExportJson: () => void;
  onExportMasterWav: () => void;
  onExportStemsWav: () => void;
  onExportMidi: () => void;
  onCleanUnusedSamples: () => void;
}

const FILTER_TAGS: ('All' | SampleCategoryTag)[] = [
  'All',
  'Factory',
  'User',
  'Drums',
  'Percussion',
  'Bass',
  'Chord',
  'Loop',
  'FX',
  'Resampled',
];

export const LibraryProjectDrawer: React.FC<LibraryProjectDrawerProps> = ({
  open,
  initialTab = 'projects',
  project,
  focusedTrackIndex,
  savedProjects,
  sampleBlobs,
  sampleKits,
  userSamplePresets,
  storageMetrics,
  onClose,
  onRenameProject,
  onLoadStarterProject,
  onSaveProject,
  onLoadSavedProject,
  onDeleteSavedProject,
  onLoadKit,
  onSaveCurrentAsKit,
  onDeleteUserKit,
  onLoadUserSamplePreset,
  onRenameUserSamplePreset,
  onDeleteUserSamplePreset,
  onAuditionSample,
  onAssignSampleToTrack,
  onImportFiles,
  onExportZipBundle,
  onExportJson,
  onExportMasterWav,
  onExportStemsWav,
  onExportMidi,
  onCleanUnusedSamples,
}) => {
  const [tab, setTab] = useState<LibraryDrawerTab>(initialTab);
  const [projectSubView, setProjectSubView] = useState<'my' | 'presets'>('my');
  const [kitSubView, setKitSubView] = useState<'kits' | 'samples' | 'mySounds' | 'cc0'>('kits');
  const [selectedTag, setSelectedTag] = useState<'All' | SampleCategoryTag>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [newKitName, setNewKitName] = useState(() => `${project.name} Kit`);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editingPresetName, setEditingPresetName] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const filteredSamples = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sampleBlobs.filter((s) => {
      if (selectedTag === 'Factory' && !s.isFactory) return false;
      if (selectedTag === 'User' && s.isFactory) return false;
      if (
        selectedTag !== 'All' &&
        selectedTag !== 'Factory' &&
        selectedTag !== 'User' &&
        !s.tags.includes(selectedTag)
      ) {
        return false;
      }
      if (q && !s.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sampleBlobs, selectedTag, searchQuery]);

  const filteredKits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sampleKits.filter((k) => {
      if (selectedTag === 'Factory' && !k.isFactory) return false;
      if (selectedTag === 'User' && k.isFactory) return false;
      if (q && !k.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sampleKits, selectedTag, searchQuery]);

  if (!open) return null;

  const focusedTrack = project.tracks[focusedTrackIndex];
  const usedMb = (storageMetrics.totalBytes / (1024 * 1024)).toFixed(2);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[84vh] max-h-[680px] rounded-2xl border border-white/15 bg-[#12151E] shadow-2xl flex flex-col overflow-hidden text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header & 3-Tab Switcher */}
        <div className="px-4 py-3 border-b border-white/10 bg-[#161A26] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-studio-mono text-[10px] font-bold">
              SAMPLER LIBRARY
            </span>
            <div className="flex items-center gap-1 bg-black/45 p-1 rounded-lg border border-white/10 font-studio-mono text-[10.5px]">
              {(
                [
                  { id: 'projects', label: '📁 PROJECTS' },
                  { id: 'kits', label: '🥁 KITS & SOUNDS' },
                  { id: 'import', label: '📦 IMPORT / EXPORT & STORAGE' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`h-8 px-3 rounded-md font-bold cursor-pointer transition-all ${
                    tab === t.id
                      ? 'bg-emerald-400 text-black shadow'
                      : 'text-gray-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 font-studio-mono text-xs font-bold text-gray-200 cursor-pointer"
          >
            ✕ CLOSE
          </button>
        </div>

        {/* ===================================================================
            TAB 1: PROJECTS (My Projects vs Preset Projects)
            =================================================================== */}
        {tab === 'projects' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3">
            {/* Segmented Sub-Switch: My Projects | Preset Projects */}
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 bg-black/45 p-1 rounded-lg border border-white/10 font-studio-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setProjectSubView('my')}
                  className={`h-7 px-3 rounded font-bold cursor-pointer transition-all ${
                    projectSubView === 'my'
                      ? 'bg-sky-400 text-black'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  👤 MY PROJECTS ({savedProjects.length})
                </button>
                <button
                  type="button"
                  onClick={() => setProjectSubView('presets')}
                  className={`h-7 px-3 rounded font-bold cursor-pointer transition-all ${
                    projectSubView === 'presets'
                      ? 'bg-emerald-400 text-black'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  ★ PRESET PROJECTS ({STARTER_PROJECT_SPECS.length})
                </button>
              </div>
            </div>

            {projectSubView === 'my' && (
              <>
                {/* Active Project Save Bar */}
                <div className="rounded-xl bg-[#191E2C] border border-white/10 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <span className="font-studio-mono text-[10px] text-gray-400 font-bold">
                      PROJECT NAME:
                    </span>
                    <input
                      type="text"
                      value={project.name}
                      onChange={(e) => onRenameProject(e.target.value)}
                      className="h-8 flex-1 rounded-lg bg-black/50 border border-white/15 px-2.5 font-studio-mono text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center gap-2 font-studio-mono text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => onSaveProject(false)}
                      className="h-8 px-3.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-black font-bold cursor-pointer"
                    >
                      💾 SAVE PROJECT
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveProject(true)}
                      className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold cursor-pointer"
                    >
                      ➕ SAVE AS COPY
                    </button>
                  </div>
                </div>

                {savedProjects.length === 0 ? (
                  <div className="rounded-xl bg-black/30 border border-white/5 p-6 text-center font-studio-mono text-xs text-gray-400">
                    No user projects saved yet. Click "SAVE PROJECT" above to snapshot your song.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {savedProjects.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl bg-[#161A26] border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-studio-mono text-xs font-bold text-white">
                            {rec.name}
                          </div>
                          <div className="font-studio-mono text-[10px] text-gray-400">
                            Updated {new Date(rec.updatedAt).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 font-studio-mono text-[10px]">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadSavedProject(rec);
                              onClose();
                            }}
                            className="h-8 px-3 rounded-lg bg-sky-400 text-black font-bold cursor-pointer"
                          >
                            LOAD
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSavedProject(rec.id)}
                            className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/40 text-rose-300 font-bold cursor-pointer"
                          >
                            DELETE
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {projectSubView === 'presets' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROJECT_SPECS.map((sp) => (
                  <div
                    key={sp.id}
                    className="rounded-xl bg-[#161A26] border border-white/10 p-3 flex items-center justify-between gap-3 hover:border-emerald-400/40 transition-all"
                  >
                    <div>
                      <div className="font-studio-mono text-xs font-bold text-white">
                        {sp.name}{' '}
                        <span className="text-emerald-400">({sp.bpm} BPM)</span>
                      </div>
                      <div className="text-[11px] text-gray-400 mt-0.5">
                        {sp.tagline}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onLoadStarterProject(sp.id);
                        onClose();
                      }}
                      className="h-8 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-400 hover:text-black border border-emerald-400/40 text-emerald-300 font-studio-mono text-[10px] font-bold cursor-pointer shrink-0 transition-all"
                    >
                      LOAD
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================
            TAB 2: KITS, SINGLE SAMPLES & ON-DEMAND CC0 PACKS
            =================================================================== */}
        {tab === 'kits' && (
          <div className="flex-1 min-h-0 flex flex-col p-4 gap-3 overflow-hidden">
            {/* Sub-view + Search + Category Filter Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 bg-black/45 p-1 rounded-lg border border-white/10 font-studio-mono text-[10px]">
                {(
                  [
                    { id: 'kits', label: `🥁 8-TRACK KITS (${sampleKits.length})` },
                    { id: 'samples', label: `🔊 SINGLE SAMPLES (${sampleBlobs.length})` },
                    { id: 'mySounds', label: `💾 MY SOUNDS (${userSamplePresets.length})` },
                    { id: 'cc0', label: '🌐 CC0 ONLINE PACKS' },
                  ] as const
                ).map((sv) => (
                  <button
                    key={sv.id}
                    type="button"
                    onClick={() => setKitSubView(sv.id)}
                    className={`h-7 px-2.5 rounded font-bold cursor-pointer ${
                      kitSubView === sv.id
                        ? 'bg-sky-400 text-black'
                        : 'text-gray-300 hover:text-white'
                    }`}
                  >
                    {sv.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                placeholder="Search kits or samples…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 w-52 rounded-lg bg-black/50 border border-white/15 px-2.5 font-studio-mono text-xs text-white"
              />
            </div>

            {kitSubView !== 'cc0' && (
              <div className="flex items-center gap-1 flex-wrap shrink-0 font-studio-mono text-[9.5px]">
                {FILTER_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                    className={`px-2.5 py-1 rounded-full border font-bold cursor-pointer transition-all ${
                      selectedTag === tag
                        ? 'bg-emerald-400 text-black border-emerald-300'
                        : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            {/* 8-Track Kits List */}
            {kitSubView === 'kits' && (
              <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5">
                <div className="rounded-xl bg-[#191E2C] border border-white/10 p-2.5 flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={newKitName}
                    onChange={(e) => setNewKitName(e.target.value)}
                    placeholder="Custom 8-Track Kit Name…"
                    className="h-8 flex-1 rounded-lg bg-black/50 border border-white/15 px-2.5 font-studio-mono text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => onSaveCurrentAsKit(newKitName)}
                    className="h-8 px-3 rounded-lg bg-emerald-400 text-black font-studio-mono text-[10px] font-bold cursor-pointer shrink-0"
                  >
                    💾 SAVE CURRENT 8 TRACKS AS KIT
                  </button>
                </div>

                {filteredKits.map((kit) => (
                  <div
                    key={kit.kitId}
                    className="rounded-xl bg-[#161A26] border border-white/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-studio-mono text-xs font-bold text-white">
                          {kit.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-studio-mono font-bold ${
                            kit.isFactory
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {kit.isFactory ? 'FACTORY' : 'USER KIT'}
                        </span>
                      </div>
                      {kit.description && (
                        <div className="text-[11px] text-gray-400 mt-0.5">
                          {kit.description}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 font-studio-mono text-[10px] shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadKit(kit);
                          onClose();
                        }}
                        className="h-8 px-3 rounded-lg bg-emerald-400 text-black font-bold cursor-pointer"
                      >
                        LOAD 8 SLOTS
                      </button>
                      {!kit.isFactory && (
                        <button
                          type="button"
                          onClick={() => onDeleteUserKit(kit.kitId)}
                          className="h-8 px-2.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-400/40 font-bold cursor-pointer"
                        >
                          DEL
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Single Samples Browser with Tap-to-Audition */}
            {kitSubView === 'samples' && (
              <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 content-start">
                {filteredSamples.map((s) => (
                  <div
                    key={s.sampleId}
                    className="rounded-xl bg-[#161A26] border border-white/10 p-2.5 flex items-center justify-between gap-2 hover:border-white/25"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-studio-mono text-xs font-bold text-white truncate">
                        {s.name}
                      </div>
                      <div className="font-studio-mono text-[9.5px] text-gray-400 flex items-center gap-1.5 mt-0.5">
                        <span>{s.durationSec.toFixed(2)}s</span>
                        <span>•</span>
                        <span>{s.channels === 1 ? 'Mono' : 'Stereo'}</span>
                        <span>•</span>
                        <span className="text-emerald-400">
                          {s.tags.slice(0, 2).join(', ')}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-studio-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => onAuditionSample(s.sampleId)}
                        className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                        title="Tap to Audition Preview"
                      >
                        ▶
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAssignSampleToTrack(focusedTrackIndex, s.sampleId);
                          onClose();
                        }}
                        style={{
                          borderColor: `${focusedTrack?.color ?? '#10B981'}88`,
                        }}
                        className="h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-400 hover:text-black border text-emerald-200 font-bold cursor-pointer transition-all"
                      >
                        → TRK {focusedTrackIndex + 1}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* User-Saved My Sounds (Sample + Slice/FX Settings) */}
            {kitSubView === 'mySounds' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                {userSamplePresets.length === 0 ? (
                  <div className="rounded-xl bg-black/30 border border-white/5 p-6 text-center font-studio-mono text-xs text-gray-400">
                    No custom sounds saved yet. Click <span className="text-emerald-300 font-bold">💾 SAVE</span> in the Sample tab to save any track&apos;s sample &amp; slice/filter settings here!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 content-start">
                    {userSamplePresets
                      .filter((p) => {
                        if (
                          selectedTag !== 'All' &&
                          selectedTag !== 'Factory' &&
                          selectedTag !== 'User' &&
                          !p.tags.includes(selectedTag)
                        ) {
                          return false;
                        }
                        const q = searchQuery.trim().toLowerCase();
                        if (q && !p.name.toLowerCase().includes(q)) return false;
                        return true;
                      })
                      .map((p) => (
                        <div
                          key={p.presetId}
                          className="rounded-xl bg-[#161A26] border border-white/10 p-2.5 flex items-center justify-between gap-2 hover:border-sky-400/40"
                        >
                          <div className="min-w-0 flex-1">
                            {editingPresetId === p.presetId ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingPresetName}
                                  onChange={(e) => setEditingPresetName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && editingPresetName.trim()) {
                                      onRenameUserSamplePreset(
                                        p.presetId,
                                        editingPresetName.trim()
                                      );
                                      setEditingPresetId(null);
                                    } else if (e.key === 'Escape') {
                                      setEditingPresetId(null);
                                    }
                                  }}
                                  className="h-7 flex-1 min-w-0 rounded bg-black/60 border border-sky-400/50 px-2 font-studio-mono text-xs text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingPresetName.trim()) {
                                      onRenameUserSamplePreset(
                                        p.presetId,
                                        editingPresetName.trim()
                                      );
                                    }
                                    setEditingPresetId(null);
                                  }}
                                  className="h-7 px-2 rounded bg-sky-400 text-black font-studio-mono text-[10px] font-bold cursor-pointer"
                                >
                                  OK
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="font-studio-mono text-xs font-bold text-white truncate flex items-center gap-1.5">
                                  <span className="truncate">{p.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPresetId(p.presetId);
                                      setEditingPresetName(p.name);
                                    }}
                                    className="text-[10px] text-gray-400 hover:text-sky-300 cursor-pointer shrink-0"
                                    title="Rename sound"
                                  >
                                    ✎
                                  </button>
                                </div>
                                <div className="font-studio-mono text-[9.5px] text-gray-400 flex items-center gap-1.5 mt-0.5">
                                  <span className="text-sky-300 font-bold">
                                    {p.tags.slice(0, 2).join(', ') || 'User'}
                                  </span>
                                  <span>•</span>
                                  <span className="truncate">
                                    {p.config.playbackMode}
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0 font-studio-mono text-[10px]">
                            {p.sampleId && (
                              <button
                                type="button"
                                onClick={() => onAuditionSample(p.sampleId!)}
                                className="h-8 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                                title="Audition sample"
                              >
                                ▶
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onLoadUserSamplePreset(focusedTrackIndex, p);
                                onClose();
                              }}
                              style={{
                                borderColor: `${focusedTrack?.color ?? '#10B981'}88`,
                              }}
                              className="h-8 px-2 rounded-lg bg-sky-500/20 hover:bg-sky-400 hover:text-black border text-sky-200 font-bold cursor-pointer transition-all"
                            >
                              → TRK {focusedTrackIndex + 1}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteUserSamplePreset(p.presetId)}
                              className="h-8 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/40 text-rose-300 font-bold cursor-pointer"
                              title="Delete saved sound"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* On-Demand CC0 Packs */}
            {kitSubView === 'cc0' && (
              <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-3 font-studio-mono text-[11px] text-emerald-200">
                  Royalty-free <strong>CC0 / Public Domain</strong> sample packs ready for instant 1-click loading—zero API keys or CORS friction. You can also drag-and-drop any downloaded `.zip` sample pack in the Import tab!
                </div>
                {DEFAULT_CC0_ONLINE_PACKS.map((pack) => (
                  <div
                    key={pack.packId}
                    className="rounded-xl bg-[#161A26] border border-white/10 p-3 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-studio-mono text-xs font-bold text-white">
                          {pack.name}
                        </span>
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-studio-mono text-[9px] font-bold">
                          {pack.license}
                        </span>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {pack.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {pack.samples.map((ps) => (
                        <button
                          key={ps.sampleId}
                          type="button"
                          onClick={() => onAuditionSample(ps.sampleId)}
                          onDoubleClick={() => {
                            onAssignSampleToTrack(focusedTrackIndex, ps.sampleId);
                            onClose();
                          }}
                          className="px-2 py-1 rounded bg-black/45 hover:bg-white/10 border border-white/10 font-studio-mono text-[9.5px] text-gray-200 cursor-pointer"
                          title="Click to audition • Double-click to load onto focused track"
                        >
                          ▶ {ps.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================
            TAB 3: IMPORT / EXPORT (.sgb.zip, .zip Packs, WAV Stems) & GC
            =================================================================== */}
        {tab === 'import' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
            {/* Drag-and-Drop Universal Importer */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                if (e.dataTransfer.files?.length) {
                  onImportFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
                isDragOver
                  ? 'border-emerald-400 bg-emerald-500/15'
                  : 'border-white/20 bg-[#161A26] hover:border-emerald-400/50'
              }`}
            >
              <div className="font-studio-mono text-sm font-bold text-white mb-1">
                📥 DROP AUDIO FILES, `.ZIP` SAMPLE PACKS, OR `.SGB.ZIP` PROJECT BUNDLES
              </div>
              <div className="font-studio-mono text-[11px] text-gray-400">
                Supports `.wav`, `.mp3`, `.ogg`, `.flac`, `.zip` packs & `.json` patches • Auto-normalizes to 44.1 kHz (30s cap) & deduplicates by SHA-256
              </div>
              <input
                type="file"
                multiple
                accept="audio/*,.wav,.mp3,.ogg,.flac,.zip,.json"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) onImportFiles(e.target.files);
                  e.currentTarget.value = '';
                }}
              />
            </label>

            {/* Export Actions */}
            <div className="rounded-xl bg-[#161A26] border border-white/10 p-3.5">
              <h4 className="font-studio-mono text-[10.5px] font-bold text-white uppercase mb-2.5">
                📤 Project Bundle & Studio Stem Exports
              </h4>
              <div className="flex flex-wrap gap-2 font-studio-mono text-[10.5px]">
                <button
                  type="button"
                  onClick={onExportZipBundle}
                  className="h-9 px-3.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-black font-bold cursor-pointer"
                >
                  📦 EXPORT `.SGB.ZIP` BUNDLE (PROJECT + WAVS)
                </button>
                <button
                  type="button"
                  onClick={onExportJson}
                  className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold cursor-pointer"
                >
                  📄 EXPORT `.JSON` PATCH
                </button>
                <button
                  type="button"
                  onClick={onExportMasterWav}
                  className="h-9 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold cursor-pointer"
                >
                  🔊 RENDER MASTER WAV
                </button>
                <button
                  type="button"
                  onClick={onExportStemsWav}
                  className="h-9 px-3 rounded-lg bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/40 text-purple-200 font-bold cursor-pointer"
                >
                  🎚️ EXPORT ALL 8 STEMS WAV
                </button>
                <button
                  type="button"
                  onClick={onExportMidi}
                  className="h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
                >
                  🎹 EXPORT `.MID`
                </button>
              </div>
            </div>

            {/* Browser IndexedDB Storage Health & Garbage Collection */}
            <div className="rounded-xl bg-[#161A26] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-studio-mono text-xs font-bold text-white">
                  🧹 IndexedDB Deduplicated Sample Pool (`suite_sample_groovebox_db`)
                </h4>
                <div className="font-studio-mono text-[11px] text-gray-400 mt-0.5">
                  User Samples: <strong className="text-white">{storageMetrics.userSampleCount}</strong> • Disk Used: <strong className="text-emerald-400">{usedMb} MB</strong> • Saved Projects: <strong className="text-white">{storageMetrics.projectCount}</strong> • User Kits: <strong className="text-white">{storageMetrics.kitCount}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={onCleanUnusedSamples}
                className="h-9 px-3.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 font-studio-mono text-[10.5px] font-bold cursor-pointer"
              >
                🗑️ CLEAN UNUSED SAMPLES
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
