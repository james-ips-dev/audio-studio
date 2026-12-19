/**
 * src/instruments/sample-groovebox/SampleGrooveboxRoot.tsx
 *
 * Root Workstation Orchestrator for SAMPLER GROOVEBOX (`sample-groovebox`).
 * - Enforces Studio Suite `InstrumentHandle` 5-step atomic teardown.
 * - Manages isolated IndexedDB (`suite_sample_groovebox_db`), debounced 2.5s autosave,
 *   25-step Undo/Redo circular history, universal Audio/.zip/.sgb.zip importer,
 *   Live Resample-to-Track, QWERTY/MIDI Slice & Chromatic live overdubbing,
 *   and Groovebox v4's exact 3-Zone Flex Geometry.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createSampleInstrumentStorage,
  type SampleStorageMetrics,
  type StoredSampleBlobRecord,
  type StoredSampleKitRecord,
  type StoredSamplePresetRecord,
} from '../../core/sampleStorage';
import { IncompatiblePatchError } from '../../core/storageFactory';
import type {
  InstrumentComponentProps,
  StoredPatchRecord,
} from '../../core/types';
import { ConfirmModal } from '../../shared-ui/ConfirmModal';
import { useSplitPaneDrag } from '../../shared-ui/useSplitPaneDrag';
import { LiveStereoWavRecorder } from '../../shared-ui/WavExporter';
import {
  downloadMidiFile,
  SamplerMidiManager,
} from './audio/MidiExporter';
import { SampleGrooveboxEngine } from './audio/SampleGrooveboxEngine';
import {
  startMicRecording,
  type ActiveMicSession,
} from './audio/micRecorder';
import {
  computeAudioHashId,
  decodeAudioBytes,
  encodeAudioBufferToWav16,
  inferSampleTagsFromFilename,
  processImportedAudioBlob,
} from './audio/sampleImportPipeline';
import { computeCompactPeaks } from './audio/transientSlicer';
import {
  exportProjectZipBundle,
  extractZipArchive,
  type ProjectBundleManifest,
} from './audio/zipBundleIo';
import {
  LibraryProjectDrawer,
  type LibraryDrawerTab,
} from './components/LibraryProjectDrawer';
import { StepSequencerGrid } from './components/StepSequencerGrid';
import { TransportBar } from './components/TransportBar';
import { KaossPadTab } from './components/tabs/KaossPadTab';
import { MixerFxTab } from './components/tabs/MixerFxTab';
import { PadsArpTab } from './components/tabs/PadsArpTab';
import { PerformanceTab } from './components/tabs/PerformanceTab';
import { PianoRollSongTab } from './components/tabs/PianoRollSongTab';
import { SampleEngineTab } from './components/tabs/SampleEngineTab';
import { SongArrangerTab } from './components/tabs/SongArrangerTab';
import {
  applyAnswerMeCoPlay,
  computeEuclideanSteps,
  createEmptyProject,
  createEmptyStep,
  createStarterProject,
  PATTERN_BANK_IDS,
} from './presets/factoryProjects';
import {
  buildFactoryKitRecords,
  buildFactorySample,
  FACTORY_KIT_DEFINITIONS,
} from './presets/factorySampleGenerator';
import './sample-groovebox.css';
import type {
  SampleEngineConfig,
  SamplerDeckTab,
  SamplerGrooveboxProject,
  StepData,
} from './types';

const MAIN_DECK_TABS: { id: SamplerDeckTab; icon: string; label: string }[] = [
  { id: 'sample', icon: '🎛️', label: 'SAMPLE' },
  { id: 'mixer', icon: '🎚️', label: 'MIXER & FX' },
  { id: 'pads', icon: '🎹', label: 'PADS & ARP' },
  { id: 'kaoss', icon: '🌀', label: 'KAOSS PAD' },
  { id: 'performance', icon: '🚀', label: 'LIVE MATRIX' },
  { id: 'pianoroll', icon: '🎼', label: 'PIANO ROLL' },
  { id: 'song', icon: '🧱', label: 'SONG' },
];

const QWERTY_SEMITONE_MAP: Record<string, number> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
};

function extractProjectSampleIds(proj: SamplerGrooveboxProject): string[] {
  const ids: string[] = [];
  for (const t of proj.tracks) {
    if (t.sample.sampleId) ids.push(t.sample.sampleId);
  }
  return ids;
}

export const SampleGrooveboxRoot: React.FC<InstrumentComponentProps> = ({
  registerHandle,
  storageNamespace,
}) => {
  const storage = useMemo(
    () =>
      createSampleInstrumentStorage<SamplerGrooveboxProject, SampleEngineConfig>(
        storageNamespace,
        'sample-groovebox',
        'v1.0',
        extractProjectSampleIds
      ),
    [storageNamespace]
  );

  const [project, setProject] = useState<SamplerGrooveboxProject>(() =>
    createStarterProject('lofi-chop-session')
  );
  const [undoStack, setUndoStack] = useState<SamplerGrooveboxProject[]>([]);
  const [redoStack, setRedoStack] = useState<SamplerGrooveboxProject[]>([]);

  const [focusedTrackIndex, setFocusedTrackIndex] = useState<number>(7); // Default focus: Track 8 Sliced Break!
  const [activeTab, setActiveTab] = useState<SamplerDeckTab>('sample');
  const [deckSizeMode, setDeckSizeMode] = useState<
    'split' | 'expanded' | 'full-deck' | 'collapsed'
  >('split');
  const {
    workspaceRef,
    customDeckPct,
    setCustomDeckPct,
    isDraggingSplit,
    handleSplitPointerDown,
  } = useSplitPaneDrag();
  const isDeckExpanded =
    deckSizeMode === 'expanded' ||
    deckSizeMode === 'full-deck' ||
    (customDeckPct !== null && customDeckPct >= 62);

  const [visibleBar, setVisibleBar] = useState<number>(0);
  const [autoFollowBar, setAutoFollowBar] = useState<boolean>(true);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeSongCellIndex, setActiveSongCellIndex] = useState<number | null>(
    null
  );
  const [songPreviewPatId, setSongPreviewPatId] = useState<string | null>(null);
  const [focusedSongSlotIndex, setFocusedSongSlotIndex] = useState<
    number | null
  >(null);
  const [focusedSongPatId, setFocusedSongPatId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordMode, setRecordMode] = useState<'both' | 'notes' | 'motion'>(
    'both'
  );
  const [dragExtendMode, setDragExtendMode] = useState<boolean>(true);
  const [pLockLatch, setPLockLatch] = useState<boolean>(false);
  const [selectedStep, setSelectedStep] = useState<{
    trackIndex: number;
    stepIndex: number;
  } | null>({ trackIndex: 7, stepIndex: 0 });

  const [isWavRecording, setIsWavRecording] = useState<boolean>(false);
  const [isMicRecording, setIsMicRecording] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [micElapsedSec, setMicElapsedSec] = useState<number>(0);
  const [isResamplingToTrack, setIsResamplingToTrack] = useState<boolean>(false);
  const [arpLatchedMidis, setArpLatchedMidis] = useState<number[]>([]);
  const [arpBeat1GateOpen, setArpBeat1GateOpen] = useState<boolean>(false);
  const [qwertyOctave, setQwertyOctave] = useState<number>(3);
  const [midiInputs, setMidiInputs] = useState<string[]>([]);

  // Library & Storage State
  const [libraryOpen, setLibraryOpen] = useState<boolean>(false);
  const [libraryInitialTab, setLibraryInitialTab] =
    useState<LibraryDrawerTab>('projects');
  const [bufferMap, setBufferMap] = useState<Map<string, AudioBuffer>>(
    () => new Map()
  );
  const [sampleBlobs, setSampleBlobs] = useState<StoredSampleBlobRecord[]>([]);
  const [sampleKits, setSampleKits] = useState<
    StoredSampleKitRecord<SampleEngineConfig>[]
  >([]);
  const [userSamplePresets, setUserSamplePresets] = useState<
    StoredSamplePresetRecord<SampleEngineConfig>[]
  >([]);
  const [savedProjects, setSavedProjects] = useState<
    StoredPatchRecord<SamplerGrooveboxProject>[]
  >([]);
  const [storageMetrics, setStorageMetrics] = useState<SampleStorageMetrics>({
    userSampleCount: 0,
    totalBytes: 0,
    projectCount: 0,
    kitCount: 0,
  });

  const [confirmNewOpen, setConfirmNewOpen] = useState<boolean>(false);
  const [modalAlert, setModalAlert] = useState<{
    title: string;
    message: string;
    variant: 'danger' | 'warning' | 'info';
  } | null>(null);

  const [engine] = useState<SampleGrooveboxEngine>(
    () => new SampleGrooveboxEngine(project)
  );

  const wavRecorderRef = useRef<LiveStereoWavRecorder | null>(null);
  const micSessionRef = useRef<ActiveMicSession | null>(null);
  const micRafRef = useRef<number | null>(null);
  const midiManagerRef = useRef<SamplerMidiManager | null>(null);
  const projectRef = useRef<SamplerGrooveboxProject>(project);
  const focusedTrackRef = useRef<number>(focusedTrackIndex);
  const isRecordingRef = useRef<boolean>(isRecording);
  const recordModeRef = useRef(recordMode);
  const currentStepRef = useRef<number>(0);
  const arpCursorRef = useRef<number>(0);

  useEffect(() => {
    projectRef.current = project;
    engine.updateProject(project);
  }, [project, engine]);

  useEffect(() => {
    engine.setPerformanceOverridesActive(activeTab === 'performance');
  }, [activeTab, engine]);

  useEffect(() => {
    focusedTrackRef.current = focusedTrackIndex;
  }, [focusedTrackIndex]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    recordModeRef.current = recordMode;
  }, [recordMode]);

  const commitProjectChange = useCallback(
    (updater: (prev: SamplerGrooveboxProject) => SamplerGrooveboxProject) => {
      setProject((prev) => {
        setUndoStack((u) => [...u.slice(-24), prev]);
        setRedoStack([]);
        return { ...updater(prev), updatedAt: Date.now() };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setProject((cur) => {
        setRedoStack((r) => [...r.slice(-24), cur]);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setProject((cur) => {
        setUndoStack((u) => [...u.slice(-24), cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  const refreshLibraryMetadata = useCallback(
    async (factoryRecords: StoredSampleBlobRecord[], factoryKits: StoredSampleKitRecord<SampleEngineConfig>[]) => {
      const [userBlobs, userKits, userPresets, patches, metrics] = await Promise.all([
        storage.listSampleBlobs(),
        storage.listSampleKits(),
        storage.listSamplePresets(),
        storage.listPatches(),
        storage.getStorageMetrics(),
      ]);
      const nonFactoryBlobs = userBlobs.filter((b) => !b.isFactory);
      const nonFactoryKits = userKits.filter((k) => !k.isFactory);
      setSampleBlobs([...nonFactoryBlobs, ...factoryRecords]);
      setSampleKits([...nonFactoryKits, ...factoryKits]);
      setUserSamplePresets(userPresets.filter((p) => !p.isFactory));
      setSavedProjects(patches);
      setStorageMetrics(metrics);
    },
    [storage]
  );

  const factoryCacheRef = useRef<{
    records: StoredSampleBlobRecord[];
    kits: StoredSampleKitRecord<SampleEngineConfig>[];
  }>({ records: [], kits: [] });

  // Register Studio Suite Deterministic Lifecycle Handle
  useEffect(() => {
    registerHandle({
      suspendAndCleanup: async () => {
        void storage.saveAutosave(projectRef.current);
        if (wavRecorderRef.current) {
          wavRecorderRef.current.dispose();
          wavRecorderRef.current = null;
        }
        if (midiManagerRef.current) {
          midiManagerRef.current.dispose();
          midiManagerRef.current = null;
        }
        setIsPlaying(false);
        await engine.dispose();
      },
      isAudioActive: () => {
        const ctx = engine.getAudioContext();
        return Boolean(ctx && ctx.state === 'running');
      },
      panic: () => {
        engine.panic();
      },
    });

    return () => {
      void engine.dispose();
    };
  }, [engine, registerHandle, storage]);

  // Boot Factory Sample Kits + Restore User Samples & Autosave
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const nextBuffers = new Map<string, AudioBuffer>();
      const factoryRecords: StoredSampleBlobRecord[] = [];

      // 1. Synthesize / load all 32 factory studio samples across 4 kits
      const allRecipes = FACTORY_KIT_DEFINITIONS.flatMap((k) => k.recipes);
      const built = await Promise.all(
        allRecipes.map((recipe) => buildFactorySample(recipe))
      );

      for (const item of built) {
        engine.registerSampleBuffer(item.record.sampleId, item.audioBuffer);
        nextBuffers.set(item.record.sampleId, item.audioBuffer);
        factoryRecords.push(item.record);
      }

      const factoryKits = buildFactoryKitRecords(nextBuffers);
      factoryCacheRef.current = { records: factoryRecords, kits: factoryKits };

      // 2. Decode any stored user blobs from IndexedDB
      const storedBlobs = await storage.listSampleBlobs();
      for (const rec of storedBlobs) {
        if (rec.isFactory) continue;
        try {
          const bytes = await rec.blob.arrayBuffer();
          const decoded = await decodeAudioBytes(bytes);
          engine.registerSampleBuffer(rec.sampleId, decoded);
          nextBuffers.set(rec.sampleId, decoded);
        } catch {
          // Skip corrupted blob
        }
      }

      if (cancelled) return;
      setBufferMap(new Map(nextBuffers));

      // 3. Restore Autosave if available (backfilling legacy v1 empty A3..D4 patterns)
      const restored = await storage.loadAutosave<SamplerGrooveboxProject>();
      if (!cancelled && restored && Array.isArray(restored.tracks)) {
        if ((restored.schemaVersion ?? 1) < 2) {
          const template = createStarterProject('lofi-chop-session');
          const mergedPatterns = { ...restored.patterns };
          for (const pid of PATTERN_BANK_IDS) {
            const existing = mergedPatterns[pid];
            const hasAnyActive = existing?.tracks.some((tr) =>
              tr.steps.some((st) => st.active)
            );
            if (!hasAnyActive && template.patterns[pid]) {
              mergedPatterns[pid] = template.patterns[pid];
            }
          }
          setProject({
            ...restored,
            schemaVersion: 2,
            patterns: mergedPatterns,
            performance: {
              ...restored.performance,
              sceneCount: undefined,
              activeTrackPatterns: restored.performance.activeTrackPatterns.map(
                (p) => p || restored.activePatternId || 'A1'
              ),
              queuedTrackPatterns:
                restored.performance.queuedTrackPatterns ?? Array(8).fill(null),
            },
          });
        } else {
          setProject(restored);
        }
      }

      if (!cancelled) {
        await refreshLibraryMetadata(factoryRecords, factoryKits);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [engine, refreshLibraryMetadata, storage]);

  // Debounced 2.5s Lightweight Autosave (Never fires mid-tick while rapidly editing)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void storage.saveAutosave(project);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [project, storage]);

  const subscribePlayheadStep = useCallback(
    (cb: (step: number, trackSteps?: number[]) => void) =>
      engine.onPlayheadStep(cb),
    [engine]
  );

  const isSequencerHidden =
    deckSizeMode === 'full-deck' ||
    (customDeckPct !== null && customDeckPct >= 96);

  // Subscribe to Engine Playhead & Quantized Clip Commits
  useEffect(() => {
    const unsubStep = engine.onPlayheadStep((globalStep) => {
      currentStepRef.current = globalStep;
      if (autoFollowBar && !isSequencerHidden) {
        setVisibleBar(Math.floor(globalStep / 16));
      }
    });
    const unsubClips = engine.onQueuedClipsCommitted((nextActive, nextQueued) => {
      setProject((prev) => ({
        ...prev,
        performance: {
          ...prev.performance,
          activeTrackPatterns: nextActive,
          queuedTrackPatterns: nextQueued,
        },
      }));
    });
    const unsubSongCell = engine.onSongPlayhead((cellIdx) => {
      setActiveSongCellIndex(cellIdx);
      if (cellIdx !== null) {
        setFocusedSongSlotIndex(cellIdx);
      }
    });
    const unsubSongPreview = engine.onSongPreview((patId) => {
      setSongPreviewPatId(patId);
      if (patId) {
        setFocusedSongPatId(patId);
      }
    });
    return () => {
      unsubStep();
      unsubClips();
      unsubSongCell();
      unsubSongPreview();
    };
  }, [engine, autoFollowBar, isSequencerHidden]);

  // Live Note Trigger + Overdub Recorder Helper
  const triggerAndMaybeRecordNote = useCallback(
    (trackIndex: number, midiNote: number, velocity: number = 0.9) => {
      engine.triggerLiveNote(trackIndex, midiNote, velocity, 0.35);

      if (
        isRecordingRef.current &&
        engine.isEnginePlaying() &&
        (recordModeRef.current === 'notes' || recordModeRef.current === 'both')
      ) {
        const stepIdx = currentStepRef.current;
        setProject((prev) => {
          const pat = prev.patterns[prev.activePatternId];
          if (!pat) return prev;
          const nextTracks = pat.tracks.map((seq) => {
            if (seq.trackIndex !== trackIndex) return seq;
            const localIdx = stepIdx % Math.max(1, seq.lengthSteps);
            const nextSteps = seq.steps.map((st, idx) =>
              idx === localIdx
                ? {
                    ...st,
                    active: true,
                    velocity,
                    notes: [
                      {
                        midiNote,
                        velocity,
                        durationSteps: 1,
                        glide: false,
                      },
                    ],
                  }
                : st
            );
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
      }
    },
    [engine]
  );

  const arpBeat1Sync = project.performance.arpBeat1Sync ?? false;

  // Beat 1 Sync gate for Sample Groovebox Arp
  useEffect(() => {
    if (!project.performance.arpEnabled || arpLatchedMidis.length === 0 || !arpBeat1Sync || !isPlaying) {
      return;
    }
    const unsub = engine.onPlayheadStep((globalStep) => {
      if (globalStep === 0) {
        arpCursorRef.current = 0;
        setArpBeat1GateOpen(true);
      }
    });
    return () => {
      unsub();
      setArpBeat1GateOpen(false);
    };
  }, [engine, project.performance.arpEnabled, arpLatchedMidis.length, arpBeat1Sync, isPlaying]);

  // Tempo-Synced Note & Slice Arpeggiator Loop
  useEffect(() => {
    if (
      !project.performance.arpEnabled ||
      arpLatchedMidis.length === 0 ||
      (arpBeat1Sync && !arpBeat1GateOpen)
    ) {
      return;
    }
    const rate = project.performance.arpRate ?? '1/16';
    const beatMs = 60000 / Math.max(40, project.bpm);
    const mult =
      rate === '1/4'
        ? 1
        : rate === '1/8'
          ? 0.5
          : rate === '1/8T'
            ? 1 / 3
            : rate === '1/16T'
              ? 1 / 6
              : rate === '1/32'
                ? 0.125
                : 0.25;
    const intervalMs = Math.max(35, beatMs * mult);

    const expanded: number[] = [];
    const octs = project.performance.arpOctaves ?? 1;
    const trk = project.tracks[focusedTrackIndex];
    const isSlice = trk?.sample.keyMappingMode === 'slice';

    for (let o = 0; o < octs; o++) {
      for (const m of arpLatchedMidis) {
        expanded.push(isSlice ? m + o * 4 : m + o * 12);
      }
    }

    const id = window.setInterval(() => {
      if (expanded.length === 0) return;
      const dir = project.performance.arpDirection ?? 'up';
      let note = expanded[0];
      if (dir === 'random') {
        note = expanded[Math.floor(Math.random() * expanded.length)];
      } else if (dir === 'down') {
        const idx =
          (expanded.length - 1 - (arpCursorRef.current % expanded.length) + expanded.length) %
          expanded.length;
        note = expanded[idx];
      } else {
        note = expanded[arpCursorRef.current % expanded.length];
      }
      arpCursorRef.current++;
      triggerAndMaybeRecordNote(focusedTrackRef.current, note, 0.86);
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [
    arpLatchedMidis,
    arpBeat1Sync,
    arpBeat1GateOpen,
    focusedTrackIndex,
    project.bpm,
    project.performance.arpDirection,
    project.performance.arpEnabled,
    project.performance.arpOctaves,
    project.performance.arpRate,
    project.tracks,
    triggerAndMaybeRecordNote,
  ]);

  // Global Keyboard Shortcuts (Space, R, Undo/Redo, QWERTY Chromatic & Slice Chopping!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.repeat) return;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (engine.isEnginePlaying()) {
          engine.stop();
          setIsPlaying(false);
        } else {
          void engine.start().then(() => setIsPlaying(true));
        }
        return;
      }

      if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setIsRecording((v) => !v);
        return;
      }

      if (e.code === 'KeyZ' && !e.ctrlKey && !e.metaKey) {
        setQwertyOctave((o) => Math.max(1, o - 1));
        return;
      }
      if (e.code === 'KeyX' && !e.ctrlKey && !e.metaKey) {
        setQwertyOctave((o) => Math.min(6, o + 1));
        return;
      }

      const semi = QWERTY_SEMITONE_MAP[e.code];
      if (semi !== undefined) {
        const tIdx = focusedTrackRef.current;
        const trk = projectRef.current.tracks[tIdx];
        const isSlice =
          trk?.sample.keyMappingMode === 'slice' &&
          trk.sample.slices.length > 0;
        const midi = isSlice ? 48 + semi : (qwertyOctave + 1) * 12 + semi;
        triggerAndMaybeRecordNote(tIdx, midi, 0.9);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engine, handleRedo, handleUndo, qwertyOctave, triggerAndMaybeRecordNote]);

  // Assign a loaded Sample ID onto a Track
  const handleAssignSampleToTrack = useCallback(
    (trackIndex: number, sampleId: string) => {
      const buf = engine.getSampleBuffer(sampleId) ?? bufferMap.get(sampleId);
      const rec = sampleBlobs.find((b) => b.sampleId === sampleId);
      if (!buf && !rec) return;
      const dur = buf ? buf.duration : rec?.durationSec ?? 1;
      const name = rec?.name ?? sampleId;

      commitProjectChange((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t, idx) =>
          idx === trackIndex
            ? {
                ...t,
                presetName: name,
                sample: {
                  ...t.sample,
                  sampleId,
                  sampleName: name,
                  trimStartSec: 0,
                  trimEndSec: Number(dur.toFixed(4)),
                  loopStartSec: 0,
                  loopEndSec: Number(dur.toFixed(4)),
                  slices: [],
                  keyMappingMode: 'chromatic',
                },
              }
            : t
        ),
      }));
    },
    [bufferMap, commitProjectChange, engine, sampleBlobs]
  );

  // Universal Importer: Audio Files, `.zip` Sample Packs, `.sgb.zip` Project Bundles & `.json` Patches
  const handleImportFiles = useCallback(
    async (files: FileList | File[], assignFirstToTrack?: number) => {
      const list = Array.from(files);
      let importedSamplesCount = 0;
      let truncatedCount = 0;
      let firstSampleId: string | null = null;
      const nextMap = new Map(bufferMap);

      try {
        for (const file of list) {
          const lower = file.name.toLowerCase();

          if (lower.endsWith('.json')) {
            const env = await storage.importPatchFromFile(file);
            commitProjectChange(() => env.data);
            setModalAlert({
              title: 'Project Imported',
              message: `Loaded "${env.data.name}" (${env.schemaVersion}).`,
              variant: 'info',
            });
            continue;
          }

          if (lower.endsWith('.zip')) {
            const entries = await extractZipArchive(file);
            const manifestEntry = entries.find((e) =>
              e.path.endsWith('project.json')
            );

            if (manifestEntry) {
              // Self-contained `.sgb.zip` Project Bundle!
              const rawText = new TextDecoder().decode(manifestEntry.data);
              const manifest = JSON.parse(rawText) as ProjectBundleManifest;
              if (manifest.instrumentId !== 'sample-groovebox') {
                throw new IncompatiblePatchError(
                  'sample-groovebox',
                  String(manifest.instrumentId)
                );
              }

              for (const meta of manifest.sampleMeta ?? []) {
                const wavEntry = entries.find(
                  (e) => e.path === `samples/${meta.sampleId}.wav`
                );
                if (!wavEntry) continue;
                const copyBuf = new ArrayBuffer(wavEntry.data.byteLength);
                new Uint8Array(copyBuf).set(wavEntry.data);
                const decoded = await decodeAudioBytes(copyBuf);
                const blob = new Blob([copyBuf], { type: 'audio/wav' });
                await storage.saveSampleBlob({ ...meta, blob });
                engine.registerSampleBuffer(meta.sampleId, decoded);
                nextMap.set(meta.sampleId, decoded);
                importedSamplesCount++;
              }

              setBufferMap(new Map(nextMap));
              commitProjectChange(() => manifest.project);
              setModalAlert({
                title: 'Project Bundle Loaded',
                message: `Restored "${manifest.project.name}" with ${importedSamplesCount} bundled sample(s).`,
                variant: 'info',
              });
            } else {
              // Standard `.zip` Sample Pack from the web!
              for (const entry of entries) {
                if (!/\.(wav|mp3|ogg|flac)$/i.test(entry.path)) continue;
                const copyBuf = new ArrayBuffer(entry.data.byteLength);
                new Uint8Array(copyBuf).set(entry.data);
                const baseName = entry.path.split('/').pop() || 'Sample';
                const res = await processImportedAudioBlob(
                  new Blob([copyBuf]),
                  baseName,
                  inferSampleTagsFromFilename(baseName)
                );
                await storage.saveSampleBlob(res.record);
                engine.registerSampleBuffer(res.record.sampleId, res.audioBuffer);
                nextMap.set(res.record.sampleId, res.audioBuffer);
                if (!firstSampleId) firstSampleId = res.record.sampleId;
                if (res.wasTruncatedTo30s) truncatedCount++;
                importedSamplesCount++;
              }
            }
            continue;
          }

          // Standard single/multiple Audio File
          const res = await processImportedAudioBlob(
            file,
            file.name,
            inferSampleTagsFromFilename(file.name)
          );
          await storage.saveSampleBlob(res.record);
          engine.registerSampleBuffer(res.record.sampleId, res.audioBuffer);
          nextMap.set(res.record.sampleId, res.audioBuffer);
          if (!firstSampleId) firstSampleId = res.record.sampleId;
          if (res.wasTruncatedTo30s) truncatedCount++;
          importedSamplesCount++;
        }

        setBufferMap(new Map(nextMap));
        await refreshLibraryMetadata(
          factoryCacheRef.current.records,
          factoryCacheRef.current.kits
        );

        if (assignFirstToTrack !== undefined && firstSampleId) {
          const rec = await storage.getSampleBlob(firstSampleId);
          const buf = nextMap.get(firstSampleId);
          if (buf) {
            commitProjectChange((prev) => ({
              ...prev,
              tracks: prev.tracks.map((t, i) =>
                i === assignFirstToTrack
                  ? {
                      ...t,
                      presetName: rec?.name ?? 'Imported',
                      sample: {
                        ...t.sample,
                        sampleId: firstSampleId,
                        sampleName: rec?.name ?? 'Imported',
                        trimStartSec: 0,
                        trimEndSec: Number(buf.duration.toFixed(4)),
                        loopStartSec: 0,
                        loopEndSec: Number(buf.duration.toFixed(4)),
                        slices: [],
                      },
                    }
                  : t
              ),
            }));
          }
        } else if (importedSamplesCount > 0) {
          setModalAlert({
            title: 'Samples Imported & Normalized (44.1 kHz)',
            message: `Added ${importedSamplesCount} deduplicated sample(s) to your library${
              truncatedCount > 0
                ? ` (${truncatedCount} capped at 30s tablet limit).`
                : '.'
            }`,
            variant: 'info',
          });
        }
      } catch (err) {
        const isIncompat = err instanceof IncompatiblePatchError;
        setModalAlert({
          title: isIncompat ? 'Incompatible File Rejected' : 'Import Failed',
          message:
            err instanceof Error ? err.message : 'Could not decode audio file.',
          variant: isIncompat ? 'danger' : 'warning',
        });
      }
    },
    [bufferMap, commitProjectChange, engine, refreshLibraryMetadata, storage]
  );

  // Shared helper: persist an AudioBuffer as a deduplicated WAV blob & assign to track
  const saveAudioBufferToTrack = useCallback(
    async (
      targetTrackIndex: number,
      normBuf: AudioBuffer,
      name: string,
      tags: string[]
    ) => {
      const { wavBytes, blob } = encodeAudioBufferToWav16(normBuf);
      const sampleId = await computeAudioHashId(wavBytes);

      const record: StoredSampleBlobRecord = {
        sampleId,
        name,
        mimeType: 'audio/wav',
        sampleRate: normBuf.sampleRate,
        channels: normBuf.numberOfChannels,
        durationSec: Number(normBuf.duration.toFixed(4)),
        sizeBytes: wavBytes.byteLength,
        tags,
        isFactory: false,
        peaks: computeCompactPeaks(normBuf, 96),
        createdAt: Date.now(),
        blob,
      };

      await storage.saveSampleBlob(record);
      engine.registerSampleBuffer(sampleId, normBuf);
      setBufferMap((prev) => {
        const next = new Map(prev);
        next.set(sampleId, normBuf);
        return next;
      });
      await refreshLibraryMetadata(
        factoryCacheRef.current.records,
        factoryCacheRef.current.kits
      );

      commitProjectChange((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t, idx) =>
          idx === targetTrackIndex
            ? {
                ...t,
                presetName: name,
                sample: {
                  ...t.sample,
                  sampleId,
                  sampleName: name,
                  trimStartSec: 0,
                  trimEndSec: Number(normBuf.duration.toFixed(4)),
                  loopStartSec: 0,
                  loopEndSec: Number(normBuf.duration.toFixed(4)),
                  slices: [],
                },
              }
            : t
        ),
      }));
    },
    [commitProjectChange, engine, refreshLibraryMetadata, storage]
  );

  // Promote Live Resampler Buffer -> IndexedDB `Resampled` Category + Target Track!
  const finalizeResampleIntoTrack = useCallback(
    async (targetTrackIndex: number) => {
      const normBuf = await engine.getNormalizedResampledBuffer();
      if (!normBuf) return;
      const name = `Resample ${new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`;
      await saveAudioBufferToTrack(targetTrackIndex, normBuf, name, [
        'User',
        'Resampled',
        'Loop',
      ]);
    },
    [engine, saveAudioBufferToTrack]
  );

  const handleToggleMicRecord = useCallback(() => {
    if (micSessionRef.current) {
      const session = micSessionRef.current;
      micSessionRef.current = null;
      if (micRafRef.current !== null) {
        cancelAnimationFrame(micRafRef.current);
        micRafRef.current = null;
      }
      setIsMicRecording(false);
      setMicLevel(0);
      setMicElapsedSec(0);

      const targetIdx = focusedTrackRef.current;
      void (async () => {
        try {
          const recBuf = await session.stop();
          const name = `Mic ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}`;
          await saveAudioBufferToTrack(targetIdx, recBuf, name, ['User', 'FX']);
        } catch (err) {
          setModalAlert({
            title: 'Microphone Recording Failed',
            message:
              err instanceof Error
                ? err.message
                : 'Could not capture microphone audio.',
            variant: 'warning',
          });
        }
      })();
      return;
    }

    const ctx = engine.ensureInitialized();
    void (async () => {
      try {
        const session = await startMicRecording(ctx);
        micSessionRef.current = session;
        setIsMicRecording(true);
        const tick = () => {
          if (!micSessionRef.current) return;
          setMicLevel(micSessionRef.current.getLevel());
          setMicElapsedSec(micSessionRef.current.getElapsedSec());
          micRafRef.current = requestAnimationFrame(tick);
        };
        micRafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        setModalAlert({
          title: 'Microphone Access Denied',
          message:
            err instanceof Error
              ? err.message
              : 'Please allow microphone access (requires HTTPS or localhost).',
          variant: 'warning',
        });
      }
    })();
  }, [engine, saveAudioBufferToTrack]);

  useEffect(() => {
    return () => {
      if (micRafRef.current !== null) {
        cancelAnimationFrame(micRafRef.current);
      }
      micSessionRef.current?.cancel();
    };
  }, []);

  // Resolve which pattern is currently displayed in the Sequencer (normal, Live Matrix, or Song Mode)
  const songCells = project.songGrid?.cells ?? [];
  const firstPopulatedSongIdx = songCells.findIndex((c) => Boolean(c));
  const liveTrackPatternIds = useMemo(
    () =>
      activeTab === 'performance'
        ? project.tracks.map(
            (_, idx) =>
              project.performance.queuedTrackPatterns[idx] ||
              project.performance.activeTrackPatterns[idx] ||
              project.activePatternId
          )
        : undefined,
    [
      activeTab,
      project.activePatternId,
      project.performance.activeTrackPatterns,
      project.performance.queuedTrackPatterns,
      project.tracks,
    ]
  );

  const isSongContext =
    activeTab === 'song' ||
    activeSongCellIndex !== null ||
    songPreviewPatId !== null;

  let sequencerDisplayPatternId = project.activePatternId;
  let sequencerStatusBadge: string | null = null;

  if (songPreviewPatId && project.patterns[songPreviewPatId]) {
    sequencerDisplayPatternId = songPreviewPatId;
    sequencerStatusBadge = `PREVIEW • ${songPreviewPatId}`;
  } else if (
    activeSongCellIndex !== null &&
    songCells[activeSongCellIndex] &&
    project.patterns[songCells[activeSongCellIndex]!]
  ) {
    sequencerDisplayPatternId = songCells[activeSongCellIndex]!;
    sequencerStatusBadge = `SONG #${activeSongCellIndex + 1} • ${sequencerDisplayPatternId}`;
  } else if (activeTab === 'performance' && liveTrackPatternIds) {
    sequencerDisplayPatternId =
      liveTrackPatternIds[focusedTrackIndex] ?? project.activePatternId;
    sequencerStatusBadge = `LIVE • T${focusedTrackIndex + 1}:${sequencerDisplayPatternId}`;
  } else if (isSongContext) {
    if (
      focusedSongSlotIndex !== null &&
      songCells[focusedSongSlotIndex] &&
      project.patterns[songCells[focusedSongSlotIndex]!]
    ) {
      sequencerDisplayPatternId = songCells[focusedSongSlotIndex]!;
      sequencerStatusBadge = `SONG #${focusedSongSlotIndex + 1} • ${sequencerDisplayPatternId}`;
    } else if (focusedSongPatId && project.patterns[focusedSongPatId]) {
      sequencerDisplayPatternId = focusedSongPatId;
      sequencerStatusBadge = `SONG • ${focusedSongPatId}`;
    } else if (
      firstPopulatedSongIdx >= 0 &&
      songCells[firstPopulatedSongIdx] &&
      project.patterns[songCells[firstPopulatedSongIdx]!]
    ) {
      sequencerDisplayPatternId = songCells[firstPopulatedSongIdx]!;
      sequencerStatusBadge = `SONG #${firstPopulatedSongIdx + 1} • ${sequencerDisplayPatternId}`;
    } else {
      sequencerStatusBadge = `SONG • ${project.activePatternId}`;
    }
  }

  const sequencerViewRef = useRef({
    activeTab,
    displayPatternId: sequencerDisplayPatternId,
  });
  useEffect(() => {
    sequencerViewRef.current = {
      activeTab,
      displayPatternId: sequencerDisplayPatternId,
    };
  }, [activeTab, sequencerDisplayPatternId]);

  const resolveDisplayedTrackPatId = useCallback(
    (proj: SamplerGrooveboxProject, trackIndex?: number): string => {
      const view = sequencerViewRef.current;
      if (view.activeTab === 'performance' && trackIndex !== undefined) {
        const cand =
          proj.performance.queuedTrackPatterns[trackIndex] ||
          proj.performance.activeTrackPatterns[trackIndex] ||
          proj.activePatternId;
        if (proj.patterns[cand]) return cand;
      }
      if (proj.patterns[view.displayPatternId]) {
        return view.displayPatternId;
      }
      return proj.activePatternId;
    },
    []
  );

  const effectiveIsPlaying =
    isPlaying || activeSongCellIndex !== null || songPreviewPatId !== null;

  const handleToggleStep = useCallback(
    (trackIndex: number, stepIndex: number, forceState?: boolean) => {
      if (projectRef.current.safeLockEnabled) return;
      commitProjectChange((prev) => {
        const patId = resolveDisplayedTrackPatId(prev, trackIndex);
        const pat = prev.patterns[patId];
        if (!pat) return prev;
        const nextTracks = pat.tracks.map((seq) => {
          if (seq.trackIndex !== trackIndex) return seq;
          const nextSteps = seq.steps.map((st, idx) => {
            if (idx !== stepIndex) return st;
            const nextActive = forceState !== undefined ? forceState : !st.active;
            return {
              ...st,
              active: nextActive,
              ratchet: nextActive ? st.ratchet : 1,
              ratchetCurve: nextActive ? st.ratchetCurve : 'flat',
              notes: st.notes.map((n, nIdx) =>
                nIdx === 0 ? { ...n, durationSteps: 1 } : n
              ),
            };
          });
          return { ...seq, steps: nextSteps };
        });
        return {
          ...prev,
          patterns: {
            ...prev.patterns,
            [patId]: { ...pat, tracks: nextTracks },
          },
        };
      });
    },
    [commitProjectChange, resolveDisplayedTrackPatId]
  );

  const handleUpdateStepData = useCallback(
    (
      trackIndex: number,
      stepIndex: number,
      updater: (prev: StepData) => StepData
    ) => {
      commitProjectChange((prev) => {
        const patId = resolveDisplayedTrackPatId(prev, trackIndex);
        const pat = prev.patterns[patId];
        if (!pat) return prev;
        const nextTracks = pat.tracks.map((seq) => {
          if (seq.trackIndex !== trackIndex) return seq;
          const nextSteps = seq.steps.map((st, idx) =>
            idx === stepIndex ? updater(st) : st
          );
          return { ...seq, steps: nextSteps };
        });
        return {
          ...prev,
          patterns: {
            ...prev.patterns,
            [patId]: { ...pat, tracks: nextTracks },
          },
        };
      });
    },
    [commitProjectChange, resolveDisplayedTrackPatId]
  );

  const handleWriteStepPLock = useCallback(
    (paramKey: string, val: number) => {
      if (!selectedStep) return;
      handleUpdateStepData(
        selectedStep.trackIndex,
        selectedStep.stepIndex,
        (prev) => ({
          ...prev,
          active: true,
          pLocks: { ...prev.pLocks, [paramKey]: val },
        })
      );
    },
    [handleUpdateStepData, selectedStep]
  );

  const focusedTrack = project.tracks[focusedTrackIndex] ?? project.tracks[0];
  const focusedBuffer = focusedTrack.sample.sampleId
    ? bufferMap.get(focusedTrack.sample.sampleId) ??
      engine.getSampleBuffer(focusedTrack.sample.sampleId)
    : null;

  return (
    <div
      onPointerDownCapture={() => {
        const ctx = engine.ensureInitialized();
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
      }}
      className="inst-sample-groovebox h-full w-full flex flex-col overflow-hidden select-none"
    >
      {/* ====================================================================
          ZONE 1: TOP TRANSPORT HUD
          ==================================================================== */}
      <TransportBar
        project={project}
        isPlaying={effectiveIsPlaying}
        isRecording={isRecording}
        recordMode={recordMode}
        isWavRecording={isWavRecording}
        isResamplingToTrack={isResamplingToTrack}
        pLockLatch={pLockLatch}
        selectedStep={selectedStep}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        midiInputs={midiInputs}
        onConnectMidi={() => {
          if (!midiManagerRef.current) {
            midiManagerRef.current = new SamplerMidiManager({
              onNoteOn: (midi, vel) =>
                triggerAndMaybeRecordNote(focusedTrackRef.current, midi, vel),
            });
          }
          void midiManagerRef.current.connect().then(setMidiInputs);
        }}
        onTogglePlay={() => {
          if (isPlaying || engine.isEnginePlaying()) {
            engine.stop();
            setIsPlaying(false);
          } else {
            void engine.start().then(() => setIsPlaying(true));
          }
        }}
        onToggleRecord={() => setIsRecording((v) => !v)}
        onRecordModeChange={setRecordMode}
        onNewProject={() => setConfirmNewOpen(true)}
        onPanic={() => engine.panic()}
        onToggleWavRecord={() => {
          if (!isWavRecording) {
            const ctx = engine.ensureInitialized();
            const gain = engine.getMasterGain();
            if (!gain) return;
            const rec = new LiveStereoWavRecorder(ctx, gain);
            rec.start();
            wavRecorderRef.current = rec;
            setIsWavRecording(true);
          } else {
            wavRecorderRef.current?.stopAndExport('sampler-groovebox-live');
            wavRecorderRef.current = null;
            setIsWavRecording(false);
          }
        }}
        onToggleResampleToLibrary={() => {
          if (!isResamplingToTrack) {
            engine.startResampling();
            setIsResamplingToTrack(true);
          } else {
            engine.stopResampling();
            setIsResamplingToTrack(false);
            void finalizeResampleIntoTrack(focusedTrackIndex);
          }
        }}
        onTogglePLockLatch={() => setPLockLatch((v) => !v)}
        onModeChange={(mode) => setProject((p) => ({ ...p, mode }))}
        onBpmChange={(bpm) => setProject((p) => ({ ...p, bpm }))}
        onGrooveChange={(grooveTemplate, swing) =>
          setProject((p) => ({ ...p, grooveTemplate, swing }))
        }
        onKeyScaleChange={(rootNote, scaleName) =>
          setProject((p) => ({ ...p, rootNote, scaleName }))
        }
        onPatternSelect={(activePatternId) =>
          setProject((p) => ({
            ...p,
            activePatternId,
            performance: {
              ...p.performance,
              activeTrackPatterns: Array(8).fill(activePatternId),
            },
          }))
        }
        onClonePattern={(mode = 'next') =>
          commitProjectChange((prev) => {
            const curIdx = PATTERN_BANK_IDS.indexOf(prev.activePatternId);
            const targetIds =
              mode === 'all'
                ? [...PATTERN_BANK_IDS]
                : mode === 'next2'
                  ? [
                      PATTERN_BANK_IDS[(curIdx + 1) % PATTERN_BANK_IDS.length],
                      PATTERN_BANK_IDS[(curIdx + 2) % PATTERN_BANK_IDS.length],
                    ]
                  : [PATTERN_BANK_IDS[(curIdx + 1) % PATTERN_BANK_IDS.length]];

            const nextPatterns = { ...prev.patterns };
            const srcPattern = prev.patterns[prev.activePatternId];
            for (const tid of targetIds) {
              if (tid === prev.activePatternId) continue;
              const cloned = JSON.parse(
                JSON.stringify(srcPattern)
              ) as SamplerGrooveboxProject['patterns'][string];
              cloned.id = tid;
              nextPatterns[tid] = cloned;
            }
            const focusId = mode === 'all' ? prev.activePatternId : targetIds[0];
            return {
              ...prev,
              activePatternId: focusId,
              patterns: nextPatterns,
              performance: {
                ...prev.performance,
                activeTrackPatterns: Array(8).fill(focusId),
                queuedTrackPatterns: Array(8).fill(null),
              },
            };
          })
        }
        onToggleEco={() =>
          setProject((p) => ({ ...p, ecoMode: !p.ecoMode }))
        }
        onToggleSafeLock={() =>
          setProject((p) => ({ ...p, safeLockEnabled: !p.safeLockEnabled }))
        }
        onMasterVolumeChange={(masterVolume) =>
          setProject((p) => ({
            ...p,
            globalFx: { ...p.globalFx, masterVolume },
          }))
        }
        getMasterAnalyser={() => engine.getMasterAnalyser()}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenLibraryDrawer={(tab = 'projects') => {
          setLibraryInitialTab(tab);
          setLibraryOpen(true);
        }}
      />

      {/* Main Workspace Below HUD: Exact 100% Flex Math */}
      <div ref={workspaceRef} className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* ====================================================================
            ZONE 2: MIDDLE 8-TRACK EXTENDABLE STEP SEQUENCER
            ==================================================================== */}
        <div
          className={`w-full overflow-hidden ${isDraggingSplit ? '' : 'transition-all duration-200'}`}
          style={
            customDeckPct !== null
              ? { flexShrink: 0, height: `${100 - customDeckPct}%` }
              : deckSizeMode === 'collapsed'
                ? { flex: '1 1 0%', minHeight: 0 }
                : {
                    flexShrink: 0,
                    height:
                      deckSizeMode === 'expanded'
                        ? '22%'
                        : deckSizeMode === 'full-deck'
                          ? '0px'
                          : '50%',
                  }
          }
        >
          <StepSequencerGrid
            project={project}
            focusedTrackIndex={focusedTrackIndex}
            visibleBar={visibleBar}
            autoFollowBar={autoFollowBar}
            displayPatternId={sequencerDisplayPatternId}
            perTrackPatternIds={liveTrackPatternIds}
            statusBadge={sequencerStatusBadge}
            subscribePlayheadStep={isSequencerHidden ? undefined : subscribePlayheadStep}
            isPlaying={effectiveIsPlaying}
            pLockLatch={pLockLatch}
            dragExtendMode={dragExtendMode}
            selectedStep={selectedStep}
            onToggleDragExtendMode={() => setDragExtendMode((v) => !v)}
            onSelectTrack={setFocusedTrackIndex}
            onSelectBar={(b) => {
              setAutoFollowBar(false);
              setVisibleBar(b);
            }}
            onToggleAutoFollow={() => setAutoFollowBar((v) => !v)}
            onSetPatternBars={(bars) =>
              commitProjectChange((prev) => {
                const patId = resolveDisplayedTrackPatId(prev, focusedTrackIndex);
                const pat = prev.patterns[patId];
                if (!pat) return prev;
                return {
                  ...prev,
                  patterns: {
                    ...prev.patterns,
                    [patId]: { ...pat, bars },
                  },
                };
              })
            }
            onToggleStep={handleToggleStep}
            onSelectPLockStep={(trackIndex, stepIndex) =>
              setSelectedStep({ trackIndex, stepIndex })
            }
            onUpdateStepData={handleUpdateStepData}
            onSetTrackLength={(trackIndex, lengthSteps) =>
              commitProjectChange((prev) => {
                const patId = resolveDisplayedTrackPatId(prev, trackIndex);
                const pat = prev.patterns[patId];
                if (!pat) return prev;
                return {
                  ...prev,
                  patterns: {
                    ...prev.patterns,
                    [patId]: {
                      ...pat,
                      tracks: pat.tracks.map((t) =>
                        t.trackIndex === trackIndex ? { ...t, lengthSteps } : t
                      ),
                    },
                  },
                };
              })
            }
            onApplyEuclidean={(trackIndex, stepsCount, pulses, rotation) =>
              commitProjectChange((prev) => {
                const hits = computeEuclideanSteps(stepsCount, pulses, rotation);
                const patId = resolveDisplayedTrackPatId(prev, trackIndex);
                const pat = prev.patterns[patId];
                if (!pat) return prev;
                const nextTracks = pat.tracks.map((seq) => {
                  if (seq.trackIndex !== trackIndex) return seq;
                  const nextSteps = seq.steps.map((s, idx) => ({
                    ...s,
                    active: hits[idx % stepsCount],
                  }));
                  return { ...seq, steps: nextSteps };
                });
                return {
                  ...prev,
                  patterns: {
                    ...prev.patterns,
                    [patId]: { ...pat, tracks: nextTracks },
                  },
                };
              })
            }
            onToggleMute={(trackIndex) =>
              setProject((prev) => ({
                ...prev,
                tracks: prev.tracks.map((t, i) =>
                  i === trackIndex
                    ? { ...t, mixer: { ...t.mixer, mute: !t.mixer.mute } }
                    : t
                ),
              }))
            }
            onToggleSolo={(trackIndex) =>
              setProject((prev) => ({
                ...prev,
                tracks: prev.tracks.map((t, i) =>
                  i === trackIndex
                    ? { ...t, mixer: { ...t.mixer, solo: !t.mixer.solo } }
                    : t
                ),
              }))
            }
            onTrackVolumeChange={(trackIndex, volume) =>
              setProject((prev) => ({
                ...prev,
                tracks: prev.tracks.map((t, i) =>
                  i === trackIndex ? { ...t, mixer: { ...t.mixer, volume } } : t
                ),
              }))
            }
            onAnswerMeCoPlay={(trackIndex) =>
              commitProjectChange((prev) => {
                const patId = resolveDisplayedTrackPatId(prev, trackIndex);
                const pat = prev.patterns[patId];
                if (!pat) return prev;
                const updated = applyAnswerMeCoPlay(
                  pat,
                  trackIndex,
                  prev.rootNote,
                  prev.scaleName
                );
                return {
                  ...prev,
                  patterns: {
                    ...prev.patterns,
                    [patId]: updated,
                  },
                };
              })
            }
            onDuplicateBar1ToAll={() =>
              commitProjectChange((prev) => {
                const patId = resolveDisplayedTrackPatId(prev, focusedTrackIndex);
                const pat = prev.patterns[patId];
                if (!pat) return prev;
                const nextTracks = pat.tracks.map((seq) => ({
                  ...seq,
                  steps: seq.steps.map((_, idx) =>
                    JSON.parse(JSON.stringify(seq.steps[idx % 16]))
                  ),
                }));
                return {
                  ...prev,
                  patterns: {
                    ...prev.patterns,
                    [patId]: { ...pat, tracks: nextTracks },
                  },
                };
              })
            }
            onCopyTrackBar={(trackIndex, sourceBar, mode) =>
              commitProjectChange((prev) => {
                const patId = resolveDisplayedTrackPatId(prev, trackIndex);
                const pat = prev.patterns[patId];
                if (!pat || pat.bars <= 1) return prev;
                const safeSrc = Math.max(0, Math.min(pat.bars - 1, sourceBar));
                const targetBars =
                  mode === 'next'
                    ? [(safeSrc + 1) % pat.bars]
                    : Array.from({ length: pat.bars }, (_, b) => b).filter(
                        (b) => b !== safeSrc
                      );
                const nextTracks = pat.tracks.map((seq) => {
                  if (seq.trackIndex !== trackIndex) return seq;
                  const nextSteps = [...seq.steps];
                  for (const dstBar of targetBars) {
                    for (let s = 0; s < 16; s++) {
                      nextSteps[dstBar * 16 + s] = JSON.parse(
                        JSON.stringify(seq.steps[safeSrc * 16 + s])
                      ) as StepData;
                    }
                  }
                  return { ...seq, steps: nextSteps };
                });
                return {
                  ...prev,
                  patterns: {
                    ...prev.patterns,
                    [patId]: { ...pat, tracks: nextTracks },
                  },
                };
              })
            }
            onClearTrackSteps={(trackIndex) => {
              if (project.safeLockEnabled) return;
              commitProjectChange((prev) => {
                const patId = resolveDisplayedTrackPatId(prev, trackIndex);
                const pat = prev.patterns[patId];
                if (!pat) return prev;
                const defMidi = trackIndex === 7 ? 48 : 60;
                const nextTracks = pat.tracks.map((seq) =>
                  seq.trackIndex === trackIndex
                    ? {
                        ...seq,
                        steps: Array.from({ length: 64 }, () =>
                          createEmptyStep(defMidi)
                        ),
                      }
                    : seq
                );
                return {
                  ...prev,
                  patterns: {
                    ...prev.patterns,
                    [patId]: { ...pat, tracks: nextTracks },
                  },
                };
              });
            }}
          />
        </div>

        {/* ====================================================================
            ZONE 3: BOTTOM CONTEXTUAL DECK (SEQ / 50% / 78% / 100% / Custom Drag)
            ==================================================================== */}
        <div
          className={`w-full flex flex-col bg-[#0B0D13] overflow-hidden ${isDraggingSplit ? '' : 'transition-all duration-200'}`}
          style={
            customDeckPct !== null
              ? { flexShrink: 0, height: `${customDeckPct}%` }
              : deckSizeMode === 'full-deck'
                ? { flex: '1 1 0%', minHeight: 0 }
                : deckSizeMode === 'collapsed'
                  ? { flexShrink: 0, height: 'auto' }
                  : {
                      flexShrink: 0,
                      height: deckSizeMode === 'expanded' ? '78%' : '50%',
                    }
          }
        >
          {/* Deck Navigation Bar: Drag Grip + Track Dropdown + 7 Tabs + 4-Way Layout Selector */}
          <div className="h-7 shrink-0 bg-[#12151E] border-b border-white/10 px-2 flex items-center justify-between gap-1.5 overflow-x-auto">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onPointerDown={handleSplitPointerDown}
                title="Drag vertically to resize Sequencer / Deck split"
                className="h-5 px-1.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-gray-400 hover:text-white font-studio-mono text-[10px] leading-none cursor-row-resize touch-none shrink-0 flex items-center"
              >
                ⋮⋮
              </button>
              <select
                aria-label="Focused Track"
                value={focusedTrackIndex}
                onChange={(e) => setFocusedTrackIndex(Number(e.target.value))}
                style={{
                  borderColor: focusedTrack.color,
                  color: focusedTrack.color,
                }}
                className="h-5 py-0 leading-none rounded bg-[#161A24] border px-1.5 font-studio-mono text-[9.5px] font-bold cursor-pointer shrink-0"
              >
                {project.tracks.map((trk) => (
                  <option
                    key={trk.index}
                    value={trk.index}
                    className="bg-[#12151E] text-white"
                  >
                    {trk.index + 1}.{trk.name}
                  </option>
                ))}
              </select>
              {MAIN_DECK_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (deckSizeMode === 'collapsed' && customDeckPct === null) {
                        setDeckSizeMode('split');
                      }
                    }}
                    style={{
                      borderColor: active ? focusedTrack.color : 'transparent',
                    }}
                    className={`h-5 px-2 rounded font-studio-mono text-[9.5px] font-bold leading-none flex items-center gap-1 border transition-all cursor-pointer shrink-0 ${
                      active
                        ? 'bg-[#1D2231] text-white shadow'
                        : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'
                    }`}
                  >
                    <span>{tab.icon}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}

              {/* 4-Way Multi-Button Layout Selector */}
              <div className="flex items-center gap-0.5 bg-black/50 p-0.5 rounded border border-white/15 shrink-0 font-studio-mono text-[9px]">
                {(
                  [
                    { id: 'collapsed', label: 'SEQ', title: 'Sequencer Focus' },
                    { id: 'split', label: '50%', title: '50/50 Split View' },
                    { id: 'expanded', label: '78%', title: '78% Expanded Slicer' },
                    { id: 'full-deck', label: '100%', title: '100% Full Deck' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setCustomDeckPct(null);
                      setDeckSizeMode(m.id);
                    }}
                    title={m.title}
                    className={`h-5 px-1.5 rounded font-bold leading-none cursor-pointer transition-all ${
                      customDeckPct === null && deckSizeMode === m.id
                        ? 'bg-emerald-400 text-black shadow'
                        : 'text-gray-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Active Deck Content */}
          {(customDeckPct !== null || deckSizeMode !== 'collapsed') && (
            <div className="flex-1 min-h-0 px-2 py-1.5 overflow-hidden flex flex-col">
              {activeTab === 'sample' && (
                <SampleEngineTab
                  project={project}
                  track={focusedTrack}
                  audioBuffer={focusedBuffer}
                  availableSamples={sampleBlobs}
                  isExpanded={isDeckExpanded}
                  pLockLatch={pLockLatch}
                  selectedStep={selectedStep}
                  getTrackPlayheadNormalized={(tIdx) =>
                    engine.getTrackPlayheadNormalized(tIdx)
                  }
                  onUpdateTrackSample={(
                    trackIndex,
                    updater,
                    presetNameOverride
                  ) =>
                    setProject((prev) => {
                      const target = prev.tracks[trackIndex];
                      if (!target) return prev;
                      const nextSample = updater(target.sample);

                      // Live Motion Overdub Recording
                      let nextPatterns = prev.patterns;
                      if (
                        isRecordingRef.current &&
                        isPlaying &&
                        (recordModeRef.current === 'motion' ||
                          recordModeRef.current === 'both')
                      ) {
                        const locks: Record<string, number> = {};
                        if (nextSample.filter.cutoff !== target.sample.filter.cutoff) {
                          locks.cutoff = nextSample.filter.cutoff;
                        }
                        if (
                          nextSample.pitch.coarseSemis !==
                          target.sample.pitch.coarseSemis
                        ) {
                          locks.pitch = nextSample.pitch.coarseSemis;
                        }
                        if (Object.keys(locks).length > 0) {
                          const pat = prev.patterns[prev.activePatternId];
                          const stepIdx = currentStepRef.current;
                          nextPatterns = {
                            ...prev.patterns,
                            [prev.activePatternId]: {
                              ...pat,
                              tracks: pat.tracks.map((seq) =>
                                seq.trackIndex === trackIndex
                                  ? {
                                      ...seq,
                                      steps: seq.steps.map((st, idx) =>
                                        idx === stepIdx % Math.max(1, seq.lengthSteps)
                                          ? {
                                              ...st,
                                              pLocks: { ...st.pLocks, ...locks },
                                            }
                                          : st
                                      ),
                                    }
                                  : seq
                              ),
                            },
                          };
                        }
                      }

                      return {
                        ...prev,
                        patterns: nextPatterns,
                        tracks: prev.tracks.map((t, i) =>
                          i === trackIndex
                            ? {
                                ...t,
                                presetName: presetNameOverride ?? t.presetName,
                                sample: nextSample,
                              }
                            : t
                        ),
                      };
                    })
                  }
                  onWriteStepPLock={handleWriteStepPLock}
                  onAuditionHit={(tIdx, sliceIdx) => {
                    const trk = project.tracks[tIdx];
                    const midi =
                      sliceIdx !== undefined &&
                      trk?.sample.keyMappingMode === 'slice'
                        ? 48 + sliceIdx
                        : 60;
                    engine.triggerLiveNote(tIdx, midi, 0.92, 0.5);
                  }}
                  onAuditionRegion={(s, e, rev) => {
                    if (focusedBuffer) {
                      engine.auditionBufferRegion(focusedBuffer, s, e, rev);
                    }
                  }}
                  onSelectSampleById={handleAssignSampleToTrack}
                  onOpenLibraryDrawer={(tab = 'kits') => {
                    setLibraryInitialTab(tab);
                    setLibraryOpen(true);
                  }}
                  onQuickImportFile={(tIdx, file) => {
                    void handleImportFiles([file], tIdx);
                  }}
                  onSaveUserSound={(tIdx, name, category) => {
                    const trk = project.tracks[tIdx];
                    if (!trk) return;
                    void (async () => {
                      await storage.saveSamplePreset({
                        presetId: `user_snd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        name,
                        tags: ['User', category],
                        isFactory: false,
                        createdAt: Date.now(),
                        sampleId: trk.sample.sampleId,
                        config: JSON.parse(
                          JSON.stringify({ ...trk.sample, sampleName: name })
                        ) as SampleEngineConfig,
                      });
                      await refreshLibraryMetadata(
                        factoryCacheRef.current.records,
                        factoryCacheRef.current.kits
                      );
                    })();
                  }}
                  isMicRecording={isMicRecording}
                  micLevel={micLevel}
                  micElapsedSec={micElapsedSec}
                  onToggleMicRecord={handleToggleMicRecord}
                />
              )}

              {activeTab === 'mixer' && (
                <MixerFxTab
                  project={project}
                  focusedTrackIndex={focusedTrackIndex}
                  engine={engine}
                  isExpanded={isDeckExpanded}
                  onSelectTrack={setFocusedTrackIndex}
                  onUpdateTrackMixer={(trackIndex, updater) =>
                    setProject((prev) => ({
                      ...prev,
                      tracks: prev.tracks.map((t, i) =>
                        i === trackIndex ? { ...t, mixer: updater(t.mixer) } : t
                      ),
                    }))
                  }
                  onToggleInsertFx={(trackIndex, fxType) =>
                    commitProjectChange((prev) => ({
                      ...prev,
                      tracks: prev.tracks.map((t, i) =>
                        i === trackIndex
                          ? {
                              ...t,
                              insertFx: t.insertFx.map((u) =>
                                u.type === fxType
                                  ? { ...u, enabled: !u.enabled }
                                  : u
                              ),
                            }
                          : t
                      ),
                    }))
                  }
                  onUpdateInsertFxParam={(
                    trackIndex,
                    fxType,
                    paramKey,
                    value
                  ) =>
                    setProject((prev) => ({
                      ...prev,
                      tracks: prev.tracks.map((t, i) =>
                        i === trackIndex
                          ? {
                              ...t,
                              insertFx: t.insertFx.map((u) =>
                                u.type === fxType
                                  ? {
                                      ...u,
                                      params: { ...u.params, [paramKey]: value },
                                    }
                                  : u
                              ),
                            }
                          : t
                      ),
                    }))
                  }
                  onUpdateGlobalFx={(updater) =>
                    setProject((prev) => ({
                      ...prev,
                      globalFx: updater(prev.globalFx),
                    }))
                  }
                />
              )}

              {activeTab === 'pads' && (
                <PadsArpTab
                  project={project}
                  focusedTrack={focusedTrack}
                  engine={engine}
                  isExpanded={isDeckExpanded}
                  arpLatchedMidis={arpLatchedMidis}
                  onSetArpLatchedMidis={setArpLatchedMidis}
                  onUpdatePerformance={(updater) =>
                    setProject((prev) => ({
                      ...prev,
                      performance: updater(prev.performance),
                    }))
                  }
                  onTriggerPadNotes={(tIdx, notes, vel) => {
                    for (const m of notes) {
                      triggerAndMaybeRecordNote(tIdx, m, vel);
                    }
                  }}
                  onPromoteResampleToTrack={(tIdx) => {
                    void finalizeResampleIntoTrack(tIdx);
                  }}
                />
              )}

              {activeTab === 'kaoss' && (
                <KaossPadTab
                  project={project}
                  focusedTrackIndex={focusedTrackIndex}
                  engine={engine}
                  onSelectTrack={setFocusedTrackIndex}
                  onTriggerKaossNote={(tIdx, midi, vel) =>
                    triggerAndMaybeRecordNote(tIdx, midi, vel)
                  }
                  onUpdatePerformance={(updater) =>
                    setProject((prev) => ({
                      ...prev,
                      performance: updater(prev.performance),
                    }))
                  }
                />
              )}

              {activeTab === 'performance' && (
                <PerformanceTab
                  project={project}
                  engine={engine}
                  isExpanded={isDeckExpanded}
                  onLaunchTrackClip={async (trackIndex, patternId) => {
                    setFocusedTrackIndex(trackIndex);
                    const currentlyPlaying = engine.isEnginePlaying();

                    setProject((prev) => {
                      const nextPerf = { ...prev.performance };

                      // Clicking a flashing queued clip cancels the pending queue
                      if (nextPerf.queuedTrackPatterns[trackIndex] === patternId) {
                        const queuedTrackPatterns = [
                          ...nextPerf.queuedTrackPatterns,
                        ];
                        queuedTrackPatterns[trackIndex] = null;
                        return {
                          ...prev,
                          performance: { ...nextPerf, queuedTrackPatterns },
                        };
                      }

                      const isAlreadyActive =
                        nextPerf.activeTrackPatterns[trackIndex] === patternId &&
                        !nextPerf.queuedTrackPatterns[trackIndex];

                      // When already playing, clicking the active pad toggles track mute (`🔇` disable/enable)
                      if (isAlreadyActive && currentlyPlaying) {
                        return {
                          ...prev,
                          tracks: prev.tracks.map((t, i) =>
                            i === trackIndex
                              ? { ...t, mixer: { ...t.mixer, mute: !t.mixer.mute } }
                              : t
                          ),
                        };
                      }

                      const unmutedTracks = prev.tracks.map((t, i) =>
                        i === trackIndex && t.mixer.mute
                          ? { ...t, mixer: { ...t.mixer, mute: false } }
                          : t
                      );

                      if (
                        !currentlyPlaying ||
                        nextPerf.launchQuantize === 'immediate'
                      ) {
                        const activeTrackPatterns = [
                          ...nextPerf.activeTrackPatterns,
                        ];
                        const queuedTrackPatterns = [
                          ...nextPerf.queuedTrackPatterns,
                        ];
                        activeTrackPatterns[trackIndex] = patternId;
                        queuedTrackPatterns[trackIndex] = null;
                        return {
                          ...prev,
                          tracks: unmutedTracks,
                          performance: {
                            ...nextPerf,
                            activeTrackPatterns,
                            queuedTrackPatterns,
                          },
                        };
                      }

                      // Mid-bar switch: queue for next quantization boundary (pad flashes until next bar!)
                      const queuedTrackPatterns = [
                        ...nextPerf.queuedTrackPatterns,
                      ];
                      queuedTrackPatterns[trackIndex] = patternId;
                      return {
                        ...prev,
                        tracks: unmutedTracks,
                        performance: { ...nextPerf, queuedTrackPatterns },
                      };
                    });

                    if (!currentlyPlaying) {
                      await engine.start();
                      setIsPlaying(true);
                    }
                  }}
                  onLaunchMasterScene={async (patternId) => {
                    setProject((prev) => ({
                      ...prev,
                      activePatternId: patternId,
                      performance: {
                        ...prev.performance,
                        activeTrackPatterns: Array(8).fill(patternId),
                        queuedTrackPatterns: Array(8).fill(null),
                      },
                    }));
                    if (!engine.isEnginePlaying()) {
                      await engine.start();
                      setIsPlaying(true);
                    }
                  }}
                  onUpdatePerformance={(updater) =>
                    setProject((prev) => ({
                      ...prev,
                      performance: updater(prev.performance),
                    }))
                  }
                  onCaptureCombinationToSong={() =>
                    commitProjectChange((prev) => {
                      const cells = [
                        ...(prev.songGrid?.cells ?? new Array(32).fill(null)),
                      ];
                      const emptyIdx = cells.findIndex((c) => c === null);
                      if (emptyIdx >= 0) cells[emptyIdx] = prev.activePatternId;
                      return {
                        ...prev,
                        songTimeline: [
                          ...prev.songTimeline,
                          {
                            id: `blk_${Date.now()}`,
                            patternId: prev.activePatternId,
                            repeats: 2,
                            mutedTracks: prev.tracks
                              .filter((t) => t.mixer.mute)
                              .map((t) => t.index),
                          },
                        ],
                        songGrid: {
                          rows: prev.songGrid?.rows ?? 4,
                          cols: 8,
                          cells,
                        },
                      };
                    })
                  }
                />
              )}

              {activeTab === 'pianoroll' && (
                <PianoRollSongTab
                  project={project}
                  focusedTrack={focusedTrack}
                  visibleBar={visibleBar}
                  subscribePlayheadStep={subscribePlayheadStep}
                  isPlaying={isPlaying}
                  isExpanded={isDeckExpanded}
                  dragExtendMode={dragExtendMode}
                  onToggleDragExtendMode={() => setDragExtendMode((v) => !v)}
                  onUpdateStepData={handleUpdateStepData}
                  onAnswerMeCoPlay={(tIdx) =>
                    commitProjectChange((prev) => {
                      const pat = prev.patterns[prev.activePatternId];
                      return {
                        ...prev,
                        patterns: {
                          ...prev.patterns,
                          [prev.activePatternId]: applyAnswerMeCoPlay(
                            pat,
                            tIdx,
                            prev.rootNote,
                            prev.scaleName
                          ),
                        },
                      };
                    })
                  }
                  onApplyVelocityTool={(tool) =>
                    commitProjectChange((prev) => {
                      const pat = prev.patterns[prev.activePatternId];
                      const nextTracks = pat.tracks.map((seq) => {
                        if (seq.trackIndex !== focusedTrackIndex) return seq;
                        const nextSteps = seq.steps.map((st, idx) => {
                          const col = idx % 16;
                          let v = st.velocity;
                          if (tool === 'accent') v = col % 4 === 0 ? 0.98 : 0.65;
                          else if (tool === 'up') v = 0.25 + (col / 15) * 0.73;
                          else if (tool === 'down') v = 0.98 - (col / 15) * 0.7;
                          else if (tool === 'alternate')
                            v = col % 2 === 0 ? 0.92 : 0.55;
                          else
                            v = Math.max(
                              0.2,
                              Math.min(1, v + (Math.random() * 2 - 1) * 0.16)
                            );
                          const rounded = Number(v.toFixed(2));
                          return {
                            ...st,
                            velocity: rounded,
                            notes: st.notes.map((n) => ({
                              ...n,
                              velocity: rounded,
                            })),
                          };
                        });
                        return { ...seq, steps: nextSteps };
                      });
                      return {
                        ...prev,
                        patterns: {
                          ...prev.patterns,
                          [prev.activePatternId]: { ...pat, tracks: nextTracks },
                        },
                      };
                    })
                  }
                  onPreviewNote={(tIdx, midi, vel = 0.88) =>
                    engine.triggerLiveNote(tIdx, midi, vel, 0.35)
                  }
                />
              )}

              {activeTab === 'song' && (
                <SongArrangerTab
                  project={project}
                  engine={engine}
                  isExpanded={isDeckExpanded}
                  selectedCellIdx={focusedSongSlotIndex}
                  onSelectSection={(patternId, cellIndex) => {
                    setFocusedSongPatId(patternId);
                    setFocusedSongSlotIndex(cellIndex);
                  }}
                  onUpdateSongGrid={(rows, cells) =>
                    setProject((prev) => ({
                      ...prev,
                      songGrid: { rows, cols: 8, cells },
                      updatedAt: Date.now(),
                    }))
                  }
                  onSaveSongToProject={(name, rows, cells) =>
                    commitProjectChange((prev) => ({
                      ...prev,
                      savedSongs: [
                        ...(prev.savedSongs ?? []),
                        {
                          id: `song_${Date.now()}`,
                          name: name.trim() || 'Song Arrangement',
                          rows,
                          cells: [...cells],
                          updatedAt: Date.now(),
                        },
                      ],
                    }))
                  }
                  onLoadSavedSong={(saved) =>
                    commitProjectChange((prev) => ({
                      ...prev,
                      songGrid: {
                        rows: saved.rows,
                        cols: 8,
                        cells: [...saved.cells],
                      },
                    }))
                  }
                  onDeleteSavedSong={(songId) =>
                    commitProjectChange((prev) => ({
                      ...prev,
                      savedSongs: (prev.savedSongs ?? []).filter(
                        (s) => s.id !== songId
                      ),
                    }))
                  }
                  onExportMasterWav={() => engine.exportRenderedPatternWav()}
                  onExportStemsWav={() => engine.exportAll8StemsWav()}
                  onExportMidi={() => downloadMidiFile(project)}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Unified 3-Tab Library & Project Drawer */}
      <LibraryProjectDrawer
        key={libraryOpen ? libraryInitialTab : 'closed'}
        open={libraryOpen}
        initialTab={libraryInitialTab}
        project={project}
        focusedTrackIndex={focusedTrackIndex}
        savedProjects={savedProjects}
        sampleBlobs={sampleBlobs}
        sampleKits={sampleKits}
        userSamplePresets={userSamplePresets}
        storageMetrics={storageMetrics}
        onClose={() => setLibraryOpen(false)}
        onRenameProject={(name) => setProject((p) => ({ ...p, name }))}
        onLoadStarterProject={(specId) =>
          commitProjectChange((prev) => {
            const next = createStarterProject(specId);
            return {
              ...next,
              globalFx: {
                ...next.globalFx,
                masterVolume: prev.globalFx.masterVolume,
              },
            };
          })
        }
        onSaveProject={(asCopy = false) => {
          void (async () => {
            const id = asCopy ? `sgb_${Date.now()}` : project.id;
            const savedProj = { ...project, id, updatedAt: Date.now() };
            setProject(savedProj);
            await storage.savePatch(
              id,
              `${savedProj.name} (${savedProj.bpm} BPM)`,
              savedProj
            );
            await refreshLibraryMetadata(
              factoryCacheRef.current.records,
              factoryCacheRef.current.kits
            );
          })();
        }}
        onLoadSavedProject={(rec) =>
          commitProjectChange((prev) => ({
            ...rec.payload,
            globalFx: {
              ...rec.payload.globalFx,
              masterVolume: prev.globalFx.masterVolume,
            },
          }))
        }
        onDeleteSavedProject={(id) => {
          void (async () => {
            await storage.deletePatch(id);
            await refreshLibraryMetadata(
              factoryCacheRef.current.records,
              factoryCacheRef.current.kits
            );
          })();
        }}
        onLoadKit={(kit) =>
          commitProjectChange((prev) => ({
            ...prev,
            kitId: kit.kitId,
            tracks: prev.tracks.map((t, idx) => {
              const slot = kit.slots.find((s) => s.trackIndex === idx);
              if (!slot) return t;
              return {
                ...t,
                presetName: slot.sampleName,
                sample: JSON.parse(
                  JSON.stringify(slot.config)
                ) as SampleEngineConfig,
              };
            }),
          }))
        }
        onSaveCurrentAsKit={(kitName) => {
          void (async () => {
            const kit: StoredSampleKitRecord<SampleEngineConfig> = {
              kitId: `user_kit_${Date.now()}`,
              name: kitName.trim() || `${project.name} Kit`,
              description: 'Custom 8-track user sampler kit',
              tags: ['User', 'Drums'],
              isFactory: false,
              createdAt: Date.now(),
              slots: project.tracks.map((t) => ({
                trackIndex: t.index,
                sampleId: t.sample.sampleId ?? '',
                sampleName: t.sample.sampleName,
                config: JSON.parse(
                  JSON.stringify(t.sample)
                ) as SampleEngineConfig,
              })),
            };
            await storage.saveSampleKit(kit);
            await refreshLibraryMetadata(
              factoryCacheRef.current.records,
              factoryCacheRef.current.kits
            );
          })();
        }}
        onDeleteUserKit={(kitId) => {
          void (async () => {
            await storage.deleteSampleKit(kitId);
            await refreshLibraryMetadata(
              factoryCacheRef.current.records,
              factoryCacheRef.current.kits
            );
          })();
        }}
        onLoadUserSamplePreset={(trackIndex, preset) => {
          commitProjectChange((prev) => ({
            ...prev,
            tracks: prev.tracks.map((t, idx) =>
              idx === trackIndex
                ? {
                    ...t,
                    name: preset.name,
                    presetName: preset.name,
                    sample: JSON.parse(
                      JSON.stringify(preset.config)
                    ) as SampleEngineConfig,
                  }
                : t
            ),
          }));
          if (preset.sampleId) {
            const buf =
              engine.getSampleBuffer(preset.sampleId) ??
              bufferMap.get(preset.sampleId);
            if (buf) engine.auditionBufferRegion(buf, 0);
          }
        }}
        onRenameUserSamplePreset={(presetId, nextName) => {
          const target = userSamplePresets.find((p) => p.presetId === presetId);
          if (!target) return;
          void (async () => {
            await storage.saveSamplePreset({
              ...target,
              name: nextName,
              config: { ...target.config, sampleName: nextName },
            });
            await refreshLibraryMetadata(
              factoryCacheRef.current.records,
              factoryCacheRef.current.kits
            );
          })();
        }}
        onDeleteUserSamplePreset={(presetId) => {
          void (async () => {
            await storage.deleteSamplePreset(presetId);
            await refreshLibraryMetadata(
              factoryCacheRef.current.records,
              factoryCacheRef.current.kits
            );
          })();
        }}
        onAuditionSample={(sampleId) => {
          const buf =
            engine.getSampleBuffer(sampleId) ?? bufferMap.get(sampleId);
          if (buf) engine.auditionBufferRegion(buf, 0);
        }}
        onAssignSampleToTrack={handleAssignSampleToTrack}
        onImportFiles={(files) => {
          void handleImportFiles(files);
        }}
        onExportZipBundle={() => {
          void (async () => {
            const referenced = new Set(extractProjectSampleIds(project));
            const needed = sampleBlobs.filter(
              (b) => !b.isFactory && referenced.has(b.sampleId)
            );
            await exportProjectZipBundle(project, needed);
          })();
        }}
        onExportJson={() =>
          storage.exportPatchToJsonFile(
            `sampler-groovebox-${project.name.toLowerCase().replace(/\s+/g, '-')}.json`,
            project,
            project.name
          )
        }
        onExportMasterWav={() => engine.exportRenderedPatternWav()}
        onExportStemsWav={() => engine.exportAll8StemsWav()}
        onExportMidi={() => downloadMidiFile(project)}
        onCleanUnusedSamples={() => {
          void (async () => {
            const purged = await storage.cleanUnusedSampleBlobs(
              extractProjectSampleIds(project)
            );
            await refreshLibraryMetadata(
              factoryCacheRef.current.records,
              factoryCacheRef.current.kits
            );
            setModalAlert({
              title: 'Sample Pool Garbage Collection Complete',
              message:
                purged > 0
                  ? `Purged ${purged} unreferenced user audio sample(s) from IndexedDB.`
                  : 'All stored user samples are actively referenced—0 unused blobs found.',
              variant: 'info',
            });
          })();
        }}
      />

      {/* New Project Confirmation Modal */}
      <ConfirmModal
        open={confirmNewOpen}
        title="Initialize New Sampler Project?"
        message="Start a clean blank pattern bank? Your current work remains in Undo history (or save it first in the Library Drawer)."
        confirmLabel="Initialize Project"
        variant="warning"
        accentColor="#10B981"
        onConfirm={() => {
          setConfirmNewOpen(false);
          commitProjectChange((prev) => createEmptyProject(prev.mode));
        }}
        onCancel={() => setConfirmNewOpen(false)}
      />

      {/* Info / Error Alert Modal */}
      <ConfirmModal
        open={modalAlert !== null}
        title={modalAlert?.title ?? ''}
        message={modalAlert?.message ?? ''}
        confirmLabel="OK"
        variant={modalAlert?.variant ?? 'info'}
        alertOnly
        accentColor="#10B981"
        onConfirm={() => setModalAlert(null)}
      />
    </div>
  );
};
