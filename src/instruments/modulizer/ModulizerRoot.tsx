import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createInstrumentStorage } from '../../core/storageFactory';
import type { InstrumentComponentProps } from '../../core/types';
import type { SynthEngineId } from '../groovebox/types';
import {
  createDefaultModuleParamsForTrack,
  getDrumVoiceOptions,
  getSynthModule,
} from './audio/grooveboxAdapter';
import { createInsertFxUnit } from './audio/insertFx';
import { ModulationEngine } from './audio/ModulationEngine';
import { ModularScheduler } from './audio/ModularScheduler';
import { ModulizerAudioEngine } from './audio/ModulizerAudioEngine';
import { LibraryDrawer, type SavedTrackPatch } from './components/LibraryDrawer';
import { MatrixSongView } from './components/MatrixSongView';
import { MixerFxView } from './components/MixerFxView';
import { PatchbayView } from './components/PatchbayView';
import { SequencerView } from './components/SequencerView';
import { SynthRackView } from './components/SynthRackView';
import { TopBar } from './components/TopBar';
import { createDefaultModulizerProject, createEmptyPattern } from './presets/defaultProject';
import {
  getScaleIntervals,
  isDrumEngine,
  snapMidiToScale,
  type ChordType,
  type GlobalFxState,
  type LaunchQuantize,
  type LfoState,
  type ModulizerInsertFxType,
  type ModulizerProject,
  type ModulizerTab,
  type PatchCable,
  type PatternSlotId,
  type TrackMixerState,
} from './types';
import './modulizer.css';

export const ModulizerRoot: React.FC<InstrumentComponentProps> = ({
  registerHandle,
  storageNamespace,
}) => {
  const storage = useMemo(
    () => createInstrumentStorage<ModulizerProject>(storageNamespace, 'modulizer', 'v1.0'),
    [storageNamespace]
  );
  const patchStorage = useMemo(
    () => createInstrumentStorage<SavedTrackPatch>(`${storageNamespace}_patches`, 'modulizer-patch', 'v1.0'),
    [storageNamespace]
  );

  const [project, setProject] = useState<ModulizerProject>(() =>
    createDefaultModulizerProject()
  );
  const [activeTab, setActiveTab] = useState<ModulizerTab>('seq');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState(0);
  const [viewBar, setViewBar] = useState(0);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [currentSongBlockIndex, setCurrentSongBlockIndex] = useState(-1);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');

  const projectRef = useRef(project);
  projectRef.current = project;

  const engineRef = useRef<ModulizerAudioEngine | null>(null);
  const modEngineRef = useRef<ModulationEngine | null>(null);
  const schedulerRef = useRef<ModularScheduler | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  // Initialize engine and scheduler once
  useEffect(() => {
    const engine = new ModulizerAudioEngine();
    engine.setProjectRef(projectRef.current);
    engineRef.current = engine;

    const modEngine = new ModulationEngine();
    modEngineRef.current = modEngine;

    const scheduler = new ModularScheduler(
      engine,
      () => projectRef.current,
      {
        onStepChange: (step) => setCurrentStep(step),
        onPatternCommit: (patternId) => {
          setProject((prev) => ({
            ...prev,
            activePatternId: patternId,
            queuedPatternId: null,
          }));
        },
        onSongBlockChange: (blockIndex) => setCurrentSongBlockIndex(blockIndex),
        onPlaybackEnd: () => {
          setIsPlaying(false);
          setCurrentStep(-1);
          setCurrentSongBlockIndex(-1);
        },
      },
      modEngine
    );
    schedulerRef.current = scheduler;

    // Load autosave if present
    let cancelled = false;
    void storage.loadAutosave<ModulizerProject>().then((saved) => {
      if (cancelled || !saved || !saved.tracks || !saved.patterns) return;
      setProject(saved);
      engine.setProjectRef(saved);
    });

    registerHandle({
      suspendAndCleanup: async () => {
        scheduler.stop();
        setIsPlaying(false);
        setCurrentStep(-1);
        if (autosaveTimerRef.current !== null) {
          window.clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = null;
        }
        await engine.suspendAndCleanup();
      },
      isAudioActive: () => engine.isActive(),
      panic: () => {
        scheduler.stop();
        setIsPlaying(false);
        setCurrentStep(-1);
        engine.panic();
      },
    });

    return () => {
      cancelled = true;
      scheduler.stop();
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      void engine.suspendAndCleanup();
    };
  }, [registerHandle, storage]);

  // Keep engine synced & debounce autosave
  useEffect(() => {
    engineRef.current?.setProjectRef(project);

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    setSaveStatus('saving');
    autosaveTimerRef.current = window.setTimeout(() => {
      void storage.saveAutosave({ ...project, updatedAt: Date.now() }).then(() => {
        setSaveStatus('saved');
      });
    }, 600);
  }, [project, storage]);

  const handleTogglePlay = useCallback(() => {
    const scheduler = schedulerRef.current;
    if (!scheduler) return;
    if (scheduler.playing) {
      scheduler.stop();
      setIsPlaying(false);
      setCurrentStep(-1);
    } else {
      void scheduler.start().then(() => setIsPlaying(true));
    }
  }, []);

  // Spacebar play/stop shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handlePanic = useCallback(() => {
    schedulerRef.current?.stop();
    setIsPlaying(false);
    setCurrentStep(-1);
    engineRef.current?.panic();
  }, []);

  const handleSelectPattern = useCallback((id: PatternSlotId) => {
    setProject((prev) => {
      const nextBars = prev.patterns[id]?.bars ?? 1;
      setViewBar((b) => Math.min(b, nextBars - 1));
      return { ...prev, activePatternId: id, queuedPatternId: null };
    });
  }, []);

  const handleSetPatternBars = useCallback((bars: 1 | 2 | 3 | 4) => {
    setProject((prev) => {
      const pat = prev.patterns[prev.activePatternId];
      if (!pat) return prev;
      const next: ModulizerProject = {
        ...prev,
        patterns: {
          ...prev.patterns,
          [prev.activePatternId]: { ...pat, bars },
        },
      };
      // Sync ref immediately so scheduler wraps bar length without lag
      projectRef.current = next;
      return next;
    });
    schedulerRef.current?.clampStep(bars * 16);
    setViewBar((b) => Math.min(b, bars - 1));
  }, []);

  // Automatically follow the active playing bar when FOLLOW is enabled
  useEffect(() => {
    if (!isPlaying || !followPlayhead || currentStep < 0) return;
    const pat = projectRef.current.patterns[projectRef.current.activePatternId];
    if (!pat) return;
    const playingBar = Math.min(pat.bars - 1, Math.floor(currentStep / 16));
    setViewBar((prev) => (prev === playingBar ? prev : playingBar));
  }, [currentStep, followPlayhead, isPlaying]);

  const handleToggleStep = useCallback((trackIndex: number, stepIndex: number) => {
    setProject((prev) => {
      const pat = prev.patterns[prev.activePatternId];
      const seq = pat?.tracks[trackIndex];
      const cell = seq?.steps[stepIndex];
      if (!pat || !seq || !cell) return prev;

      const nextSteps = [...seq.steps];
      nextSteps[stepIndex] = { ...cell, active: !cell.active };
      const nextTracks = [...pat.tracks];
      nextTracks[trackIndex] = { ...seq, steps: nextSteps };

      return {
        ...prev,
        patterns: {
          ...prev.patterns,
          [prev.activePatternId]: { ...pat, tracks: nextTracks },
        },
      };
    });
  }, []);

  const handleUpdateStep = useCallback(
    (
      trackIndex: number,
      stepIndex: number,
      patch: { gate?: number; pitch?: number; velocity?: number; active?: boolean; chord?: ChordType }
    ) => {
      setProject((prev) => {
        const pat = prev.patterns[prev.activePatternId];
        const seq = pat?.tracks[trackIndex];
        const cell = seq?.steps[stepIndex];
        if (!pat || !seq || !cell) return prev;

        const nextSteps = [...seq.steps];
        const nextPatch = { ...patch };
        const track = prev.tracks[trackIndex];
        if (nextPatch.pitch !== undefined && track && !track.isDrum) {
          nextPatch.pitch = snapMidiToScale(
            nextPatch.pitch,
            prev.rootNote ?? 0,
            prev.scaleId ?? 'minor'
          );
        }
        nextSteps[stepIndex] = { ...cell, ...nextPatch };
        const nextTracks = [...pat.tracks];
        nextTracks[trackIndex] = { ...seq, steps: nextSteps };

        return {
          ...prev,
          patterns: {
            ...prev.patterns,
            [prev.activePatternId]: { ...pat, tracks: nextTracks },
          },
        };
      });
    },
    []
  );

  const handleCopyBarNext = useCallback(
    (scope: 'track' | 'all') => {
      setProject((prev) => {
        const pat = prev.patterns[prev.activePatternId];
        if (!pat) return prev;

        const targetBar = (viewBar + 1) % 4;
        const neededBars = Math.max(pat.bars, targetBar + 1) as 1 | 2 | 3 | 4;
        const srcStart = viewBar * 16;
        const dstStart = targetBar * 16;

        const nextTracks = pat.tracks.map((seq) => {
          if (scope === 'track' && seq.trackIndex !== selectedTrack) return seq;
          const nextSteps = [...seq.steps];
          for (let i = 0; i < 16; i++) {
            nextSteps[dstStart + i] = { ...seq.steps[srcStart + i] };
          }
          return { ...seq, steps: nextSteps };
        });

        setViewBar(targetBar);
        return {
          ...prev,
          patterns: {
            ...prev.patterns,
            [prev.activePatternId]: {
              ...pat,
              bars: neededBars,
              tracks: nextTracks,
            },
          },
        };
      });
    },
    [selectedTrack, viewBar]
  );

  const handleCopyPatternTo = useCallback((targetId: PatternSlotId) => {
    setProject((prev) => {
      const src = prev.patterns[prev.activePatternId];
      if (!src) return prev;
      const clonedTracks = src.tracks.map((seq) => ({
        trackIndex: seq.trackIndex,
        steps: seq.steps.map((s) => ({ ...s })),
      }));
      return {
        ...prev,
        patterns: {
          ...prev.patterns,
          [targetId]: {
            id: targetId,
            name: `Pattern ${targetId}`,
            bars: src.bars,
            tracks: clonedTracks,
          },
        },
      };
    });
  }, []);

  const handleClearBar = useCallback(
    (scope: 'track' | 'all') => {
      setProject((prev) => {
        const pat = prev.patterns[prev.activePatternId];
        if (!pat) return prev;
        const start = viewBar * 16;
        const nextTracks = pat.tracks.map((seq) => {
          if (scope === 'track' && seq.trackIndex !== selectedTrack) return seq;
          const nextSteps = [...seq.steps];
          for (let i = 0; i < 16; i++) {
            nextSteps[start + i] = { ...nextSteps[start + i], active: false };
          }
          return { ...seq, steps: nextSteps };
        });
        return {
          ...prev,
          patterns: {
            ...prev.patterns,
            [prev.activePatternId]: { ...pat, tracks: nextTracks },
          },
        };
      });
    },
    [selectedTrack, viewBar]
  );

  const handleGenerateBar = useCallback(
    (mode: 'arp' | 'rand') => {
      setProject((prev) => {
        const pat = prev.patterns[prev.activePatternId];
        const track = prev.tracks[selectedTrack];
        if (!pat || !track) return prev;

        const start = viewBar * 16;
        const rootNote = prev.rootNote ?? 0;
        const scaleId = prev.scaleId ?? 'minor';
        const intervals = getScaleIntervals(scaleId);
        const octaveBase = Math.max(24, Math.min(72, Math.floor(track.defaultPitch / 12) * 12));
        const root = octaveBase + rootNote;
        const scaleNotes = [
          ...intervals.map((iv) => root + iv),
          root + 12,
          ...intervals.slice(0, 2).map((iv) => root + 12 + iv),
        ].filter((n) => n >= 24 && n <= 84);

        const nextTracks = pat.tracks.map((seq) => {
          if (seq.trackIndex !== selectedTrack) return seq;
          const nextSteps = [...seq.steps];

          if (mode === 'arp') {
            if (track.isDrum) {
              // Syncopated rhythmic groove for drums
              const patternMask = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0];
              for (let i = 0; i < 16; i++) {
                nextSteps[start + i] = {
                  active: patternMask[i] === 1,
                  pitch: track.defaultPitch,
                  velocity: i % 4 === 0 ? 0.92 : 0.65 + Math.random() * 0.2,
                  gate: 0.45,
                };
              }
            } else {
              // Up-down scale-locked arp
              const upDown = [0, 1, 2, 3, 4, 3, 2, 1];
              for (let i = 0; i < 16; i++) {
                const pitch = scaleNotes[upDown[i % upDown.length] % scaleNotes.length] ?? root;
                nextSteps[start + i] = {
                  active: i % 2 === 0 || Math.random() > 0.45,
                  pitch,
                  velocity: i % 4 === 0 ? 0.9 : 0.6 + Math.random() * 0.25,
                  gate: 0.65,
                };
              }
            }
          } else {
            // Musical randomizer
            const density = track.isDrum ? 0.35 : 0.45;
            for (let i = 0; i < 16; i++) {
              const hit = Math.random() < density;
              const pitch = track.isDrum
                ? track.defaultPitch
                : scaleNotes[Math.floor(Math.random() * scaleNotes.length)] ?? root;
              nextSteps[start + i] = {
                active: hit,
                pitch,
                velocity: Number((0.45 + Math.random() * 0.52).toFixed(2)),
                gate: track.isDrum
                  ? 0.45
                  : Number((0.35 + Math.random() * 1.1).toFixed(2)),
              };
            }
          }

          return { ...seq, steps: nextSteps };
        });

        return {
          ...prev,
          patterns: {
            ...prev.patterns,
            [prev.activePatternId]: { ...pat, tracks: nextTracks },
          },
        };
      });
    },
    [selectedTrack, viewBar]
  );

  const handleChangeTrackEngine = useCallback(
    (trackIndex: number, engineId: SynthEngineId) => {
      setProject((prev) => {
        const nextTracks = prev.tracks.map((t) => {
          if (t.index !== trackIndex) return t;
          const mod = getSynthModule(engineId);
          const existingParams = t.moduleParams[engineId];
          const params =
            existingParams && Object.keys(existingParams).length > 0
              ? existingParams
              : createDefaultModuleParamsForTrack(engineId, t);
          return {
            ...t,
            engineId,
            isDrum: isDrumEngine(engineId),
            name: mod.shortName,
            moduleParams: {
              ...t.moduleParams,
              [engineId]: params,
            },
          };
        });
        return { ...prev, tracks: nextTracks };
      });
    },
    []
  );

  const handleChangeDrumVoice = useCallback((trackIndex: number, voiceId: string) => {
    setProject((prev) => {
      const nextTracks = prev.tracks.map((t) => {
        if (t.index !== trackIndex) return t;
        const currentParams = t.moduleParams[t.engineId] ?? {};
        const mod = getSynthModule(t.engineId);
        const voiceMeta = getDrumVoiceOptions(t.engineId)?.find((v) => v.id === voiceId);
        const nextName = voiceMeta ? `${mod.shortName} ${voiceMeta.code}` : t.name;
        return {
          ...t,
          name: nextName,
          moduleParams: {
            ...t.moduleParams,
            [t.engineId]: { ...currentParams, voice: voiceId },
          },
        };
      });
      return { ...prev, tracks: nextTracks };
    });
  }, []);

  const handleToggleMute = useCallback((trackIndex: number) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.index === trackIndex
          ? { ...t, mixer: { ...t.mixer, mute: !t.mixer.mute } }
          : t
      ),
    }));
  }, []);

  const handleToggleSolo = useCallback((trackIndex: number) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.index === trackIndex
          ? { ...t, mixer: { ...t.mixer, solo: !t.mixer.solo } }
          : t
      ),
    }));
  }, []);

  const handleAuditionTrack = useCallback((trackIndex: number) => {
    const track = projectRef.current.tracks[trackIndex];
    if (!track) return;
    engineRef.current?.triggerLiveNote(trackIndex, track.defaultPitch, 0.9, 0.28);
  }, []);

  const handleUpdateModuleParams = useCallback(
    (
      trackIndex: number,
      engineId: SynthEngineId,
      updater: (prev: Record<string, unknown>) => Record<string, unknown>
    ) => {
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => {
          if (t.index !== trackIndex) return t;
          const prevParams = t.moduleParams[engineId] ?? {};
          return {
            ...t,
            moduleParams: {
              ...t.moduleParams,
              [engineId]: updater(prevParams),
            },
          };
        }),
      }));
    },
    []
  );

  const handleUpdateMixer = useCallback(
    (trackIndex: number, patch: Partial<TrackMixerState>) => {
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.index === trackIndex
            ? { ...t, mixer: { ...t.mixer, ...patch } }
            : t
        ),
      }));
    },
    []
  );

  const handleUpdateGlobalFx = useCallback((patch: Partial<GlobalFxState>) => {
    setProject((prev) => ({
      ...prev,
      globalFx: { ...prev.globalFx, ...patch },
    }));
  }, []);

  const handleAddInsertFx = useCallback(
    (trackIndex: number, type: ModulizerInsertFxType) => {
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.index === trackIndex && t.insertFx.length < 4
            ? { ...t, insertFx: [...t.insertFx, createInsertFxUnit(type)] }
            : t
        ),
      }));
    },
    []
  );

  const handleRemoveInsertFx = useCallback((trackIndex: number, fxIndex: number) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.index === trackIndex
          ? { ...t, insertFx: t.insertFx.filter((_, idx) => idx !== fxIndex) }
          : t
      ),
    }));
  }, []);

  const handleToggleInsertFx = useCallback((trackIndex: number, fxIndex: number) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.index === trackIndex
          ? {
              ...t,
              insertFx: t.insertFx.map((fx, idx) =>
                idx === fxIndex ? { ...fx, enabled: !fx.enabled } : fx
              ),
            }
          : t
      ),
    }));
  }, []);

  const handleUpdateInsertFxParam = useCallback(
    (trackIndex: number, fxIndex: number, key: string, value: number) => {
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.index === trackIndex
            ? {
                ...t,
                insertFx: t.insertFx.map((fx, idx) =>
                  idx === fxIndex
                    ? { ...fx, params: { ...fx.params, [key]: value } }
                    : fx
                ),
              }
            : t
        ),
      }));
    },
    []
  );

  const handleUpdateSidechainSource = useCallback(
    (trackIndex: number, fxIndex: number, sourceTrack: number) => {
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.index === trackIndex
            ? {
                ...t,
                insertFx: t.insertFx.map((fx, idx) =>
                  idx === fxIndex
                    ? { ...fx, sidechainSourceTrack: sourceTrack }
                    : fx
                ),
              }
            : t
        ),
      }));
    },
    []
  );

  const handleAddCable = useCallback((cable: PatchCable) => {
    setProject((prev) => ({ ...prev, patchCables: [...prev.patchCables, cable] }));
  }, []);

  const handleUpdateCable = useCallback((id: string, patch: Partial<PatchCable>) => {
    setProject((prev) => ({
      ...prev,
      patchCables: prev.patchCables.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }, []);

  const handleRemoveCable = useCallback((id: string) => {
    setProject((prev) => ({
      ...prev,
      patchCables: prev.patchCables.filter((c) => c.id !== id),
    }));
  }, []);

  const handleClearCables = useCallback(() => {
    setProject((prev) => ({ ...prev, patchCables: [] }));
  }, []);

  const handleUpdateLfo = useCallback(
    (which: 'lfo1' | 'lfo2', patch: Partial<LfoState>) => {
      setProject((prev) => ({
        ...prev,
        lfos: {
          ...prev.lfos,
          [which]: { ...prev.lfos[which], ...patch },
        },
      }));
    },
    []
  );

  const handleUpdateMacro = useCallback((which: 'macro1' | 'macro2', value: number) => {
    setProject((prev) => ({
      ...prev,
      macros: { ...prev.macros, [which]: value },
    }));
  }, []);

  const handleCopySlotTo = useCallback((srcId: PatternSlotId, targetId: PatternSlotId) => {
    setProject((prev) => {
      const src = prev.patterns[srcId];
      if (!src) return prev;
      return {
        ...prev,
        patterns: {
          ...prev.patterns,
          [targetId]: {
            id: targetId,
            name: `Pattern ${targetId}`,
            bars: src.bars,
            tracks: src.tracks.map((seq) => ({
              trackIndex: seq.trackIndex,
              steps: seq.steps.map((s) => ({ ...s })),
            })),
          },
        },
      };
    });
  }, []);

  const handleClearPattern = useCallback((id: PatternSlotId) => {
    setProject((prev) => ({
      ...prev,
      patterns: {
        ...prev.patterns,
        [id]: createEmptyPattern(id, prev.tracks, prev.patterns[id]?.bars ?? 1),
      },
    }));
  }, []);

  const handleLaunchPattern = useCallback(
    (id: PatternSlotId) => {
      if (!isPlaying || projectRef.current.launchQuantize === 'immediate') {
        handleSelectPattern(id);
        setProject((prev) => ({
          ...prev,
          activeTrackPatterns: Array(8).fill(id) as PatternSlotId[],
        }));
      } else {
        setProject((prev) => ({
          ...prev,
          queuedPatternId: id === prev.activePatternId ? null : id,
        }));
      }
    },
    [handleSelectPattern, isPlaying]
  );

  const handleLaunchTrackPattern = useCallback(
    (trackIndex: number, id: PatternSlotId) => {
      setProject((prev) => {
        const current =
          prev.activeTrackPatterns && prev.activeTrackPatterns.length === 8
            ? [...prev.activeTrackPatterns]
            : (Array(8).fill(prev.activePatternId) as (PatternSlotId | null)[]);
        // Clicking the currently active part pauses/stops that track
        current[trackIndex] = current[trackIndex] === id ? null : id;
        return {
          ...prev,
          activeTrackPatterns: current,
        };
      });
    },
    []
  );

  const handleExportJson = useCallback(() => {
    storage.exportPatchToJsonFile(
      `modulizer-${projectRef.current.name.toLowerCase().replace(/\s+/g, '-')}.json`,
      projectRef.current,
      projectRef.current.name
    );
  }, [storage]);

  const handleImportJson = useCallback(
    (file: File) => {
      void storage
        .importPatchFromFile(file)
        .then((envelope) => {
          if (envelope.data && envelope.data.tracks && envelope.data.patterns) {
            setProject(envelope.data);
            setViewBar(0);
          }
        })
        .catch((err: unknown) => {
          alert(err instanceof Error ? err.message : 'Failed to import MODULIZER patch.');
        });
    },
    [storage]
  );

  const handleLoadProject = useCallback((loaded: ModulizerProject) => {
    setProject(loaded);
    setViewBar(0);
    setCurrentSongBlockIndex(-1);
  }, []);

  const handleLoadTrackPatch = useCallback(
    (trackIndex: number, patch: SavedTrackPatch) => {
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.index === trackIndex
            ? {
                ...t,
                name: patch.name,
                engineId: patch.engineId,
                isDrum: patch.isDrum,
                defaultPitch: patch.defaultPitch,
                moduleParams: {
                  ...t.moduleParams,
                  ...patch.moduleParams,
                },
                insertFx: patch.insertFx.map((fx) => ({
                  ...fx,
                  params: { ...fx.params },
                })),
              }
            : t
        ),
      }));
    },
    []
  );

  const handleQuickSavePatch = useCallback(
    (trackIndex: number) => {
      const track = projectRef.current.tracks[trackIndex];
      if (!track) return;
      const defaultName = `${track.name} Patch`;
      const input = window.prompt('Save patch to library as:', defaultName);
      if (!input || !input.trim()) return;
      const name = input.trim();
      const id = `patch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      void patchStorage.savePatch(id, name, {
        name,
        engineId: track.engineId,
        moduleParams: track.moduleParams,
        insertFx: track.insertFx,
        defaultPitch: track.defaultPitch,
        isDrum: track.isDrum,
      });
    },
    [patchStorage]
  );

  const handleResetProject = useCallback(() => {
    const fresh = createDefaultModulizerProject();
    setProject(fresh);
    setViewBar(0);
    setSelectedTrack(0);
    void storage.clearAutosave();
  }, [storage]);

  return (
    <div className="inst-modulizer flex h-full w-full flex-col overflow-hidden">
      <TopBar
        project={project}
        isPlaying={isPlaying}
        activeTab={activeTab}
        saveStatus={saveStatus}
        onTogglePlay={handleTogglePlay}
        onPanic={handlePanic}
        onTabChange={setActiveTab}
        onBpmChange={(bpm) => setProject((p) => ({ ...p, bpm }))}
        onSwingChange={(swing) => setProject((p) => ({ ...p, swing }))}
        onKeyChange={(rootNote, scaleId) =>
          setProject((p) => ({ ...p, rootNote, scaleId }))
        }
        onMasterVolumeChange={(masterVolume) =>
          setProject((p) => ({
            ...p,
            globalFx: { ...p.globalFx, masterVolume },
          }))
        }
        onSelectPattern={handleSelectPattern}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onOpenLibrary={() => setLibraryOpen(true)}
        onResetProject={handleResetProject}
      />

      <main className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'seq' && (
          <SequencerView
            project={project}
            selectedTrack={selectedTrack}
            viewBar={viewBar}
            followPlayhead={followPlayhead}
            currentStep={currentStep}
            onSelectTrack={setSelectedTrack}
            onViewBarChange={(b) => {
              setFollowPlayhead(false);
              setViewBar(b);
            }}
            onToggleFollow={() => setFollowPlayhead((f) => !f)}
            onSetPatternBars={handleSetPatternBars}
            onToggleStep={handleToggleStep}
            onUpdateStep={handleUpdateStep}
            onCopyBarNext={handleCopyBarNext}
            onCopyPatternTo={handleCopyPatternTo}
            onClearBar={handleClearBar}
            onGenerateBar={handleGenerateBar}
            onChangeTrackEngine={handleChangeTrackEngine}
            onChangeDrumVoice={handleChangeDrumVoice}
            onToggleMute={handleToggleMute}
            onToggleSolo={handleToggleSolo}
            onAuditionTrack={handleAuditionTrack}
          />
        )}

        {activeTab === 'rack' && (
          <SynthRackView
            project={project}
            engine={engineRef.current}
            selectedTrack={selectedTrack}
            onSelectTrack={setSelectedTrack}
            onChangeTrackEngine={handleChangeTrackEngine}
            onChangeDrumVoice={handleChangeDrumVoice}
            onUpdateModuleParams={handleUpdateModuleParams}
            onQuickSavePatch={handleQuickSavePatch}
            onAuditionTrack={handleAuditionTrack}
          />
        )}

        {activeTab === 'mix' && (
          <MixerFxView
            project={project}
            engine={engineRef.current}
            selectedTrack={selectedTrack}
            onSelectTrack={setSelectedTrack}
            onUpdateMixer={handleUpdateMixer}
            onUpdateGlobalFx={handleUpdateGlobalFx}
            onAddInsertFx={handleAddInsertFx}
            onRemoveInsertFx={handleRemoveInsertFx}
            onToggleInsertFx={handleToggleInsertFx}
            onUpdateInsertFxParam={handleUpdateInsertFxParam}
            onUpdateSidechainSource={handleUpdateSidechainSource}
          />
        )}

        {activeTab === 'patch' && (
          <PatchbayView
            project={project}
            modEngine={modEngineRef.current}
            onAddCable={handleAddCable}
            onUpdateCable={handleUpdateCable}
            onRemoveCable={handleRemoveCable}
            onClearCables={handleClearCables}
            onUpdateLfo={handleUpdateLfo}
            onUpdateMacro={handleUpdateMacro}
          />
        )}

        {activeTab === 'matrix' && (
          <MatrixSongView
            project={project}
            engine={engineRef.current}
            isPlaying={isPlaying}
            currentSongBlockIndex={currentSongBlockIndex}
            onLaunchPattern={handleLaunchPattern}
            onLaunchTrackPattern={handleLaunchTrackPattern}
            onSetLaunchQuantize={(launchQuantize: LaunchQuantize) =>
              setProject((p) => ({ ...p, launchQuantize }))
            }
            onCopyPatternTo={handleCopySlotTo}
            onClearPattern={handleClearPattern}
            onSetPlaybackMode={(playbackMode) =>
              setProject((p) => ({ ...p, playbackMode }))
            }
            onToggleSongLoop={() =>
              setProject((p) => ({ ...p, songLoop: !p.songLoop }))
            }
            onUpdateMixer={handleUpdateMixer}
            onAddSongBlock={(patternId) =>
              setProject((p) => ({
                ...p,
                songTimeline: [
                  ...p.songTimeline,
                  {
                    id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                    patternId,
                    repeats: 1,
                    mutedTracks: [],
                  },
                ],
              }))
            }
            onRemoveSongBlock={(index) =>
              setProject((p) => ({
                ...p,
                songTimeline: p.songTimeline.filter((_, i) => i !== index),
              }))
            }
            onDuplicateSongBlock={(index) =>
              setProject((p) => {
                const src = p.songTimeline[index];
                if (!src) return p;
                const copy = {
                  ...src,
                  id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  mutedTracks: [...src.mutedTracks],
                };
                const next = [...p.songTimeline];
                next.splice(index + 1, 0, copy);
                return { ...p, songTimeline: next };
              })
            }
            onMoveSongBlock={(index, delta) =>
              setProject((p) => {
                const target = index + delta;
                if (target < 0 || target >= p.songTimeline.length) return p;
                const next = [...p.songTimeline];
                const [item] = next.splice(index, 1);
                next.splice(target, 0, item);
                return { ...p, songTimeline: next };
              })
            }
            onUpdateSongBlockRepeats={(index, repeats) =>
              setProject((p) => ({
                ...p,
                songTimeline: p.songTimeline.map((b, i) =>
                  i === index ? { ...b, repeats } : b
                ),
              }))
            }
            onToggleSongBlockMute={(index, trackIndex) =>
              setProject((p) => ({
                ...p,
                songTimeline: p.songTimeline.map((b, i) => {
                  if (i !== index) return b;
                  const exists = b.mutedTracks.includes(trackIndex);
                  return {
                    ...b,
                    mutedTracks: exists
                      ? b.mutedTracks.filter((t) => t !== trackIndex)
                      : [...b.mutedTracks, trackIndex],
                  };
                }),
              }))
            }
          />
        )}
      </main>

      <LibraryDrawer
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        project={project}
        selectedTrack={project.tracks[selectedTrack]}
        projectStorage={storage}
        patchStorage={patchStorage}
        onLoadProject={handleLoadProject}
        onLoadTrackPatch={handleLoadTrackPatch}
      />
    </div>
  );
};
