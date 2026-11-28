/**
 * src/instruments/groovebox/components/GrooveboxLibraryDrawer.tsx
 *
 * Clean, Touch-Friendly 3-Tab Library & Project Modal/Drawer for Groovebox v4
 * (Matching Sampler Groovebox's `LibraryProjectDrawer` UX):
 * 1. `📁 PROJECTS`        — Project Rename, Save / Save As Copy, Factory Starter Projects & Saved Browser Projects
 * 2. `🎛️ SYNTH PRESETS`   — Searchable 8-Track Synth Preset Browser with Track Filter Pills & Tap-to-Audition
 * 3. `📦 IMPORT / EXPORT` — Drag-and-Drop `.json` Patch Import, `.JSON` Export, Master/8-Stem WAV & `.MID` Bounce
 */

import React, { useMemo, useState } from 'react';
import type { StoredPatchRecord } from '../../../core/types';
import {
  STARTER_PROJECT_SPECS,
  TRACK_PRESET_BANKS,
  type TrackBankPresetItem,
} from '../presets/factoryPresets';
import type { GrooveboxProject } from '../types';
import type {
  GrooveboxSoundCategory,
  StoredGrooveboxSound,
} from '../userSoundsStorage';

export type GrooveboxLibraryTab = 'projects' | 'presets' | 'import';

export interface GrooveboxLibraryDrawerProps {
  open: boolean;
  initialTab?: GrooveboxLibraryTab;
  project: GrooveboxProject;
  focusedTrackIndex: number;
  savedProjects: StoredPatchRecord<GrooveboxProject>[];
  userSounds: StoredGrooveboxSound[];
  onClose: () => void;
  onRenameProject: (nextName: string) => void;
  onLoadStarterProject: (specId: string) => void;
  onSaveProject: (asNewCopy?: boolean) => void;
  onLoadSavedProject: (rec: StoredPatchRecord<GrooveboxProject>) => void;
  onDeleteSavedProject: (id: string) => void;
  onApplyPresetToTrack: (trackIndex: number, preset: TrackBankPresetItem) => void;
  onApplyUserSoundToTrack: (trackIndex: number, sound: StoredGrooveboxSound) => void;
  onRenameUserSound: (id: string, nextName: string) => void;
  onDeleteUserSound: (id: string) => void;
  onAuditionTrack: (trackIndex: number) => void;
  onImportJsonFile: (file: File) => void;
  onExportJson: () => void;
  onExportMasterWav: () => void;
  onExportStemsWav: () => void;
  onExportMidi: () => void;
}

export const GrooveboxLibraryDrawer: React.FC<GrooveboxLibraryDrawerProps> = ({
  open,
  initialTab = 'projects',
  project,
  focusedTrackIndex,
  savedProjects,
  userSounds,
  onClose,
  onRenameProject,
  onLoadStarterProject,
  onSaveProject,
  onLoadSavedProject,
  onDeleteSavedProject,
  onApplyPresetToTrack,
  onApplyUserSoundToTrack,
  onRenameUserSound,
  onDeleteUserSound,
  onAuditionTrack,
  onImportJsonFile,
  onExportJson,
  onExportMasterWav,
  onExportStemsWav,
  onExportMidi,
}) => {
  const [tab, setTab] = useState<GrooveboxLibraryTab>(initialTab);
  const [projectSubView, setProjectSubView] = useState<'my' | 'presets'>('my');
  const [soundSubView, setSoundSubView] = useState<'factory' | 'my'>('factory');
  const [selectedTrackFilter, setSelectedTrackFilter] = useState<number | 'all'>(
    'all'
  );
  const [userCatFilter, setUserCatFilter] = useState<'All' | GrooveboxSoundCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingSoundId, setEditingSoundId] = useState<string | null>(null);
  const [editingSoundName, setEditingSoundName] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const allPresets = useMemo(() => {
    const out: { trackIndex: number; trackName: string; color: string; preset: TrackBankPresetItem }[] = [];
    for (const trk of project.tracks) {
      const bank = TRACK_PRESET_BANKS[trk.index] ?? [];
      for (const preset of bank) {
        out.push({
          trackIndex: trk.index,
          trackName: trk.name,
          color: trk.color,
          preset,
        });
      }
    }
    return out;
  }, [project.tracks]);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPresets.filter((item) => {
      if (selectedTrackFilter !== 'all' && item.trackIndex !== selectedTrackFilter) {
        return false;
      }
      if (
        q &&
        !item.preset.name.toLowerCase().includes(q) &&
        !item.trackName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allPresets, selectedTrackFilter, searchQuery]);

  if (!open) return null;

  const focusedTrack = project.tracks[focusedTrackIndex] ?? project.tracks[0];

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
            <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-300 font-studio-mono text-[10px] font-bold">
              GROOVEBOX LIBRARY
            </span>
            <div className="flex items-center gap-1 bg-black/45 p-1 rounded-lg border border-white/10 font-studio-mono text-[10.5px]">
              {(
                [
                  { id: 'projects', label: '📁 PROJECTS' },
                  { id: 'presets', label: '🎛️ SOUNDS' },
                  { id: 'import', label: '📦 IMPORT / EXPORT' },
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

        {/* TAB 1: PROJECTS (My Projects vs Preset Projects) */}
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
                        {sp.subtitle}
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

        {/* TAB 2: SOUNDS (Factory Presets vs My Sounds) */}
        {tab === 'presets' && (
          <div className="flex-1 min-h-0 flex flex-col p-4 gap-3 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 bg-black/45 p-1 rounded-lg border border-white/10 font-studio-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => setSoundSubView('factory')}
                  className={`h-7 px-3 rounded font-bold cursor-pointer transition-all ${
                    soundSubView === 'factory'
                      ? 'bg-emerald-400 text-black'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  🎛️ FACTORY PRESETS ({allPresets.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSoundSubView('my')}
                  className={`h-7 px-3 rounded font-bold cursor-pointer transition-all ${
                    soundSubView === 'my'
                      ? 'bg-sky-400 text-black'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  💾 MY SOUNDS ({userSounds.length})
                </button>
              </div>

              <input
                type="search"
                placeholder={
                  soundSubView === 'my'
                    ? 'Search my sounds…'
                    : 'Search synth presets…'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 w-52 rounded-lg bg-black/50 border border-white/15 px-2.5 font-studio-mono text-xs text-white"
              />
            </div>

            {soundSubView === 'factory' && (
              <>
                <div className="flex items-center gap-1 flex-wrap font-studio-mono text-[9.5px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedTrackFilter('all')}
                    className={`px-2.5 py-1 rounded-full border font-bold cursor-pointer ${
                      selectedTrackFilter === 'all'
                        ? 'bg-emerald-400 text-black border-emerald-300'
                        : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    All ({allPresets.length})
                  </button>
                  {project.tracks.map((t) => (
                    <button
                      key={t.index}
                      type="button"
                      onClick={() => setSelectedTrackFilter(t.index)}
                      className={`px-2.5 py-1 rounded-full border font-bold cursor-pointer ${
                        selectedTrackFilter === t.index
                          ? 'bg-emerald-400 text-black border-emerald-300'
                          : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {t.index + 1}.{t.name}
                    </button>
                  ))}
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 content-start">
                  {filteredPresets.map((item) => (
                    <div
                      key={`${item.trackIndex}-${item.preset.name}`}
                      className="rounded-xl bg-[#161A26] border border-white/10 p-2.5 flex items-center justify-between gap-2 hover:border-white/25"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-studio-mono text-xs font-bold text-white truncate">
                          {item.preset.name}
                        </div>
                        <div className="font-studio-mono text-[9.5px] text-gray-400 flex items-center gap-1.5 mt-0.5">
                          <span style={{ color: item.color }} className="font-bold">
                            {item.trackIndex + 1}.{item.trackName}
                          </span>
                          <span>•</span>
                          <span>{item.preset.osc1Wave ?? 'synth'}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 font-studio-mono text-[10px]">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPresetToTrack(item.trackIndex, item.preset);
                            onAuditionTrack(item.trackIndex);
                          }}
                          className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                          title={`Apply & Audition on Track ${item.trackIndex + 1}`}
                        >
                          ▶
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPresetToTrack(focusedTrackIndex, item.preset);
                            onAuditionTrack(focusedTrackIndex);
                            onClose();
                          }}
                          style={{
                            borderColor: `${focusedTrack.color}88`,
                          }}
                          className="h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-400 hover:text-black border text-emerald-200 font-bold cursor-pointer transition-all"
                        >
                          → TRK {focusedTrackIndex + 1}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {soundSubView === 'my' && (
              <>
                <div className="flex items-center gap-1 flex-wrap font-studio-mono text-[9.5px] shrink-0">
                  {(
                    [
                      'All',
                      'Drum',
                      'Bass',
                      'Lead',
                      'Pad',
                      'Chord',
                      'FX',
                      'Custom',
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setUserCatFilter(cat)}
                      className={`px-2.5 py-1 rounded-full border font-bold cursor-pointer ${
                        userCatFilter === cat
                          ? 'bg-sky-400 text-black border-sky-300'
                          : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {userSounds.length === 0 ? (
                  <div className="rounded-xl bg-black/30 border border-white/5 p-6 text-center font-studio-mono text-xs text-gray-400">
                    No custom sounds saved yet. Click <span className="text-emerald-300 font-bold">💾 SAVE</span> in the Synth tab to save any track patch here!
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 content-start">
                    {userSounds
                      .filter((snd) => {
                        if (userCatFilter !== 'All' && snd.category !== userCatFilter)
                          return false;
                        const q = searchQuery.trim().toLowerCase();
                        if (q && !snd.name.toLowerCase().includes(q)) return false;
                        return true;
                      })
                      .map((snd) => (
                        <div
                          key={snd.id}
                          className="rounded-xl bg-[#161A26] border border-white/10 p-2.5 flex items-center justify-between gap-2 hover:border-sky-400/40"
                        >
                          <div className="min-w-0 flex-1">
                            {editingSoundId === snd.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingSoundName}
                                  onChange={(e) => setEditingSoundName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && editingSoundName.trim()) {
                                      onRenameUserSound(snd.id, editingSoundName.trim());
                                      setEditingSoundId(null);
                                    } else if (e.key === 'Escape') {
                                      setEditingSoundId(null);
                                    }
                                  }}
                                  className="h-7 flex-1 min-w-0 rounded bg-black/60 border border-sky-400/50 px-2 font-studio-mono text-xs text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingSoundName.trim()) {
                                      onRenameUserSound(snd.id, editingSoundName.trim());
                                    }
                                    setEditingSoundId(null);
                                  }}
                                  className="h-7 px-2 rounded bg-sky-400 text-black font-studio-mono text-[10px] font-bold cursor-pointer"
                                >
                                  OK
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="font-studio-mono text-xs font-bold text-white truncate flex items-center gap-1.5">
                                  <span className="truncate">{snd.name}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSoundId(snd.id);
                                      setEditingSoundName(snd.name);
                                    }}
                                    className="text-[10px] text-gray-400 hover:text-sky-300 cursor-pointer shrink-0"
                                    title="Rename sound"
                                  >
                                    ✎
                                  </button>
                                </div>
                                <div className="font-studio-mono text-[9.5px] text-gray-400 flex items-center gap-1.5 mt-0.5">
                                  <span className="text-sky-300 font-bold">
                                    {snd.category}
                                  </span>
                                  <span>•</span>
                                  <span>
                                    {snd.engineId && snd.engineId !== 'pro-synth'
                                      ? snd.engineId.toUpperCase()
                                      : snd.synth.osc1.wave}
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0 font-studio-mono text-[10px]">
                            <button
                              type="button"
                              onClick={() => {
                                onApplyUserSoundToTrack(focusedTrackIndex, snd);
                                onAuditionTrack(focusedTrackIndex);
                              }}
                              className="h-8 w-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                              title={`Audition on Track ${focusedTrackIndex + 1}`}
                            >
                              ▶
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onApplyUserSoundToTrack(focusedTrackIndex, snd);
                                onAuditionTrack(focusedTrackIndex);
                                onClose();
                              }}
                              style={{
                                borderColor: `${focusedTrack.color}88`,
                              }}
                              className="h-8 px-2 rounded-lg bg-sky-500/20 hover:bg-sky-400 hover:text-black border text-sky-200 font-bold cursor-pointer transition-all"
                            >
                              → TRK {focusedTrackIndex + 1}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteUserSound(snd.id)}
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
              </>
            )}
          </div>
        )}

        {/* TAB 3: IMPORT / EXPORT */}
        {tab === 'import' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  onImportJsonFile(file);
                  onClose();
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
                isDragOver
                  ? 'border-emerald-400 bg-emerald-500/15'
                  : 'border-white/20 bg-[#161A26] hover:border-emerald-400/50'
              }`}
            >
              <div className="font-studio-mono text-sm font-bold text-white mb-1">
                📥 DROP `.JSON` GROOVEBOX PROJECT PATCH FILE
              </div>
              <div className="font-studio-mono text-[11px] text-gray-400">
                Or click here to browse for a saved `.json` Groovebox project
              </div>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportJsonFile(f);
                    onClose();
                  }
                  e.currentTarget.value = '';
                }}
              />
            </label>

            <div className="rounded-xl bg-[#161A26] border border-white/10 p-3.5">
              <h4 className="font-studio-mono text-[10.5px] font-bold text-white uppercase mb-2.5">
                📤 Project &amp; Studio Stem Exports
              </h4>
              <div className="flex flex-wrap gap-2 font-studio-mono text-[10.5px]">
                <button
                  type="button"
                  onClick={onExportJson}
                  className="h-9 px-3.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-black font-bold cursor-pointer"
                >
                  📄 EXPORT `.JSON` PATCH
                </button>
                <button
                  type="button"
                  onClick={onExportMasterWav}
                  className="h-9 px-3.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold cursor-pointer"
                >
                  🔊 RENDER MASTER WAV
                </button>
                <button
                  type="button"
                  onClick={onExportStemsWav}
                  className="h-9 px-3.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/40 text-purple-200 font-bold cursor-pointer"
                >
                  🎚️ EXPORT ALL 8 STEMS WAV
                </button>
                <button
                  type="button"
                  onClick={onExportMidi}
                  className="h-9 px-3.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
                >
                  🎹 EXPORT `.MID`
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
