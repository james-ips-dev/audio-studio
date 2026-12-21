import React, { useCallback, useEffect, useState } from 'react';
import type { InstrumentStorage, StoredPatchRecord } from '../../../core/types';
import { listSynthModules, MODULE_PRESETS } from '../audio/grooveboxAdapter';
import { SAMPLE_SONGS } from '../presets/sampleSongs';
import type {
  ModulizerInsertFxUnit,
  ModulizerProject,
  ModulizerTrack,
} from '../types';
import type { SynthEngineId } from '../../groovebox/types';

export interface SavedTrackPatch {
  name: string;
  engineId: SynthEngineId;
  moduleParams: Record<string, Record<string, unknown>>;
  insertFx: ModulizerInsertFxUnit[];
  defaultPitch: number;
  isDrum: boolean;
}

interface LibraryDrawerProps {
  open: boolean;
  onClose: () => void;
  project: ModulizerProject;
  selectedTrack: ModulizerTrack;
  projectStorage: InstrumentStorage<ModulizerProject>;
  patchStorage: InstrumentStorage<SavedTrackPatch>;
  onLoadProject: (project: ModulizerProject) => void;
  onLoadTrackPatch: (trackIndex: number, patch: SavedTrackPatch) => void;
}

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  open,
  onClose,
  project,
  selectedTrack,
  projectStorage,
  patchStorage,
  onLoadProject,
  onLoadTrackPatch,
}) => {
  const [tab, setTab] = useState<'songs' | 'samples' | 'patches'>('samples');
  const [savedProjects, setSavedProjects] = useState<StoredPatchRecord<ModulizerProject>[]>([]);
  const [savedPatches, setSavedPatches] = useState<StoredPatchRecord<SavedTrackPatch>[]>([]);
  const [songName, setSongName] = useState('');
  const [patchName, setPatchName] = useState('');
  const [factoryEngineFilter, setFactoryEngineFilter] = useState<string>('all');
  const [toast, setToast] = useState<string | null>(null);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 1800);
  };

  const refreshLists = useCallback(async () => {
    const [projs, ptchs] = await Promise.all([
      projectStorage.listPatches(),
      patchStorage.listPatches(),
    ]);
    setSavedProjects(projs);
    setSavedPatches(ptchs);
  }, [patchStorage, projectStorage]);

  useEffect(() => {
    if (open) {
      void refreshLists();
      setSongName(project.name || 'Untitled Song');
      setPatchName(selectedTrack.name || 'Track Patch');
    }
  }, [open, project.name, refreshLists, selectedTrack.name]);

  if (!open) return null;

  const handleSaveSong = async () => {
    const name = songName.trim() || 'Untitled Song';
    const id = `song-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`;
    await projectStorage.savePatch(id, name, { ...project, name, updatedAt: Date.now() });
    await refreshLists();
    flashToast(`Saved "${name}"`);
  };

  const handleDeleteSong = async (id: string) => {
    await projectStorage.deletePatch(id);
    await refreshLists();
    flashToast('Song deleted');
  };

  const handleSavePatch = async () => {
    const name = patchName.trim() || `${selectedTrack.name} Patch`;
    const id = `patch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const payload: SavedTrackPatch = {
      name,
      engineId: selectedTrack.engineId,
      moduleParams: selectedTrack.moduleParams,
      insertFx: selectedTrack.insertFx,
      defaultPitch: selectedTrack.defaultPitch,
      isDrum: selectedTrack.isDrum,
    };
    await patchStorage.savePatch(id, name, payload);
    await refreshLists();
    flashToast(`Saved patch "${name}"`);
  };

  const allModules = listSynthModules();
  const factoryPatchOptions = allModules.flatMap((mod) =>
    (MODULE_PRESETS[mod.id] ?? []).map((preset) => ({
      engineId: mod.id,
      engineShort: mod.shortName,
      name: preset.name,
      patch: preset.patch,
    }))
  );
  const filteredFactoryPatches =
    factoryEngineFilter === 'all'
      ? factoryPatchOptions
      : factoryPatchOptions.filter((p) => p.engineId === factoryEngineFilter);

  const handleDeletePatch = async (id: string) => {
    await patchStorage.deletePatch(id);
    await refreshLists();
    flashToast('Patch deleted');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/15 bg-[#10141D] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <div className="font-studio-mono text-[10px] font-bold tracking-widest text-amber-400">
              MODULIZER LIBRARY
            </div>
            <div className="text-xs text-gray-400">
              Songs, Factory Samples & Track Patches
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-bold text-gray-300 hover:bg-white/15"
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-white/10 p-2">
          {([
            { id: 'songs', label: `SAVED (${savedProjects.length})` },
            { id: 'samples', label: `SAMPLES (${SAMPLE_SONGS.length})` },
            { id: 'patches', label: `PATCHES (${savedPatches.length})` },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded py-1.5 font-studio-mono text-[10px] font-bold transition ${
                tab === t.id
                  ? 'bg-amber-500 text-black'
                  : 'bg-white/5 text-gray-300 hover:bg-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {toast && (
          <div className="mx-3 mt-2 rounded border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-center text-[11px] font-semibold text-emerald-300">
            {toast}
          </div>
        )}

        {/* Body */}
        <div className="studio-thin-scroll flex-1 min-h-0 overflow-y-auto p-3">
          {tab === 'songs' && (
            <div className="flex flex-col gap-3">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={songName}
                  onChange={(e) => setSongName(e.target.value)}
                  placeholder="Song name..."
                  className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveSong()}
                  className="rounded bg-amber-500 px-3 py-1.5 text-[10px] font-bold text-black hover:bg-amber-400"
                >
                  SAVE
                </button>
              </div>

              {savedProjects.length === 0 ? (
                <div className="rounded border border-dashed border-white/10 py-8 text-center text-xs text-gray-500">
                  No saved tracks yet. Enter a name above and hit SAVE.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {savedProjects.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#151A25] p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {rec.name}
                        </div>
                        <div className="font-studio-mono text-[9px] text-gray-400">
                          {rec.payload.bpm} BPM • {new Date(rec.updatedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadProject(rec.payload);
                            flashToast(`Loaded "${rec.name}"`);
                            onClose();
                          }}
                          className="rounded bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-black"
                        >
                          LOAD
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSong(rec.id)}
                          className="rounded bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/35"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'samples' && (
            <div className="flex flex-col gap-2.5">
              {SAMPLE_SONGS.map((song) => (
                <div
                  key={song.id}
                  className="flex flex-col gap-2 rounded-lg border border-white/10 bg-[#151A25] p-3 hover:border-amber-400/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white">{song.name}</div>
                      <div className="font-studio-mono text-[9px] text-amber-300">
                        {song.genre} • {song.bpm} BPM • {song.keyLabel}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onLoadProject(song.build());
                        flashToast(`Loaded "${song.name}"`);
                        onClose();
                      }}
                      className="rounded bg-sky-500 px-3 py-1 text-[10px] font-bold text-black hover:bg-sky-400"
                    >
                      LOAD
                    </button>
                  </div>
                  <p className="text-[11px] leading-relaxed text-gray-400">
                    {song.description}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === 'patches' && (
            <div className="flex flex-col gap-3">
              <div className="rounded border border-white/10 bg-black/30 px-2.5 py-2 text-[10px] text-gray-300">
                Active target:{' '}
                <span className="font-bold" style={{ color: selectedTrack.color }}>
                  T{selectedTrack.index + 1} {selectedTrack.name}
                </span>{' '}
                <span className="font-studio-mono text-gray-400">({selectedTrack.engineId})</span>
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={patchName}
                  onChange={(e) => setPatchName(e.target.value)}
                  placeholder="Patch name..."
                  className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleSavePatch()}
                  className="rounded bg-amber-500 px-3 py-1.5 text-[10px] font-bold text-black hover:bg-amber-400"
                >
                  SAVE
                </button>
              </div>

              {savedPatches.length === 0 ? (
                <div className="rounded border border-dashed border-white/10 py-8 text-center text-xs text-gray-500">
                  No track patches saved yet. Save your current T{selectedTrack.index + 1} sound above!
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {savedPatches.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#151A25] p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">
                          {rec.name}
                        </div>
                        <div className="font-studio-mono text-[9px] text-sky-300">
                          {rec.payload.engineId} • {rec.payload.insertFx.length} FX
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadTrackPatch(selectedTrack.index, rec.payload);
                            flashToast(`Loaded onto T${selectedTrack.index + 1}`);
                          }}
                          className="rounded bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-black"
                        >
                          → T{selectedTrack.index + 1}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePatch(rec.id)}
                          className="rounded bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/35"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {/* Factory Patch Library with Engine Filter Dropdown */}
              <div className="mt-2 border-t border-white/10 pt-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-studio-mono text-[10px] font-bold tracking-wider text-sky-400">
                    FACTORY PATCHES ({filteredFactoryPatches.length})
                  </span>
                  <select
                    value={factoryEngineFilter}
                    onChange={(e) => setFactoryEngineFilter(e.target.value)}
                    className="font-studio-mono rounded border border-white/15 bg-black/50 px-1.5 py-0.5 text-[10px] text-amber-300"
                  >
                    <option value="all">All Engines</option>
                    {allModules
                      .filter((m) => (MODULE_PRESETS[m.id]?.length ?? 0) > 0)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortName}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  {filteredFactoryPatches.map((fp) => (
                    <div
                      key={`${fp.engineId}-${fp.name}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#151A25] px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">
                          {fp.name}
                        </div>
                        <div className="font-studio-mono text-[9px] text-gray-400">
                          {fp.engineShort}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onLoadTrackPatch(selectedTrack.index, {
                            name: fp.name,
                            engineId: fp.engineId,
                            moduleParams: {
                              [fp.engineId]: { ...fp.patch },
                            },
                            insertFx: [],
                            defaultPitch: selectedTrack.defaultPitch,
                            isDrum:
                              fp.engineId === 'tr-808' ||
                              fp.engineId === 'tr-909' ||
                              fp.engineId === 'linndrum',
                          });
                          flashToast(`Loaded "${fp.name}" → T${selectedTrack.index + 1}`);
                        }}
                        className="shrink-0 rounded bg-sky-500/20 px-2.5 py-1 text-[10px] font-bold text-sky-300 hover:bg-sky-500 hover:text-black"
                      >
                        → T{selectedTrack.index + 1}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
