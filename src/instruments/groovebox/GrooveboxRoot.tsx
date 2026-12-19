import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createInstrumentStorage,
  IncompatiblePatchError,
} from '../../core/storageFactory';
import type {
  InstrumentComponentProps,
  StoredPatchRecord,
} from '../../core/types';
import { ConfirmModal } from '../../shared-ui/ConfirmModal';
import { useSplitPaneDrag } from '../../shared-ui/useSplitPaneDrag';
import { LiveStereoWavRecorder } from '../../shared-ui/WavExporter';
import { GrooveboxAudioEngine } from './audio/GrooveboxAudioEngine';
import {
  downloadMidiFile,
  GrooveboxMidiManager,
} from './audio/MidiExporter';
import { StepSequencerGrid } from './components/StepSequencerGrid';
import { TransportBar } from './components/TransportBar';
import {
  GrooveboxLibraryDrawer,
  type GrooveboxLibraryTab,
} from './components/GrooveboxLibraryDrawer';
import {
  deleteGrooveboxUserSound,
  listGrooveboxUserSounds,
  renameGrooveboxUserSound,
  saveGrooveboxUserSound,
  type StoredGrooveboxSound,
} from './userSoundsStorage';
import { KaossPadTab } from './components/tabs/KaossPadTab';
import { MixerFxTab } from './components/tabs/MixerFxTab';
import { PadsArpTab } from './components/tabs/PadsArpTab';
import { PerformanceTab } from './components/tabs/PerformanceTab';
import { getSynthModule, resolveTrackEngineId } from './audio/synthModules/registry';
import { PianoRollSongTab } from './components/tabs/PianoRollSongTab';
import { SongArrangerTab } from './components/tabs/SongArrangerTab';
import { SynthEngineTab } from './components/tabs/SynthEngineTab';
import {
  applyAnswerMeCoPlay,
  applyPresetItemToSynth,
  computeEuclideanSteps,
  createEmptyProject,
  createEmptyStep,
  createStarterProject,
  getScaleNotes,
  PATTERN_BANK_IDS,
} from './presets/factoryPresets';
import type {
  AppMode,
  GrooveboxProject,
  GrooveDeckTab,
  InsertFxType,
  ProSynthConfig,
  RecordMode,
  StepData,
  TrackConfig,
} from './types';
import './groovebox.css';

const MAIN_DECK_TABS: { id: GrooveDeckTab; label: string; icon: string }[] = [
  { id: 'synth', label: 'SYNTH', icon: '🎛️' },
  { id: 'mixer', label: 'MIXER & FX', icon: '🎚️' },
  { id: 'pads', label: 'PADS & ARP', icon: '🎹' },
  { id: 'kaoss', label: 'KAOSS PAD', icon: '🌀' },
  { id: 'performance', label: 'LIVE MATRIX', icon: '🚀' },
  { id: 'pianoroll', label: 'PIANO ROLL', icon: '🎼' },
  { id: 'song', label: 'SONG', icon: '🧱' },
];

const QWERTY_NOTE_MAP: Record<string, number> = {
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

export const GrooveboxRoot: React.FC<InstrumentComponentProps> = ({
  registerHandle,
  storageNamespace,
}) => {
  const storage = useMemo(
    () =>
      createInstrumentStorage<GrooveboxProject>(
        storageNamespace,
        'groovebox',
        'v4.0'
      ),
    [storageNamespace]
  );

  const [project, setProject] = useState<GrooveboxProject>(() =>
    createStarterProject('space-mission')
  );
  const [undoStack, setUndoStack] = useState<GrooveboxProject[]>([]);
  const [redoStack, setRedoStack] = useState<GrooveboxProject[]>([]);

  const [focusedTrackIndex, setFocusedTrackIndex] = useState<number>(4); // Default focus: Track 5 (BASS)
  const [activeTab, setActiveTab] = useState<GrooveDeckTab>('synth');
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
  const [recordMode, setRecordMode] = useState<RecordMode>('both');
  const [dragExtendMode, setDragExtendMode] = useState<boolean>(true);
  const [confirmNewOpen, setConfirmNewOpen] = useState<boolean>(false);
  const [isWavRecording, setIsWavRecording] = useState<boolean>(false);
  const [pLockLatch, setPLockLatch] = useState<boolean>(false);
  const [selectedStep, setSelectedStep] = useState<{
    trackIndex: number;
    stepIndex: number;
  } | null>({ trackIndex: 4, stepIndex: 0 });

  const [qwertyOctave, setQwertyOctave] = useState<number>(3);
  const [midiInputs, setMidiInputs] = useState<string[]>([]);
  const [savedProjects, setSavedProjects] = useState<
    StoredPatchRecord<GrooveboxProject>[]
  >([]);
  const [userSounds, setUserSounds] = useState<StoredGrooveboxSound[]>([]);
  const [libraryOpen, setLibraryOpen] = useState<boolean>(false);
  const [libraryInitialTab, setLibraryInitialTab] =
    useState<GrooveboxLibraryTab>('projects');
  const [coachStep, setCoachStep] = useState<number | null>(null);
  const [modalAlert, setModalAlert] = useState<{
    title: string;
    message: string;
    variant: 'danger' | 'warning' | 'info';
  } | null>(null);

  const [engine] = useState<GrooveboxAudioEngine>(
    () => new GrooveboxAudioEngine(project)
  );

  const wavRecorderRef = useRef<LiveStereoWavRecorder | null>(null);
  const projectRef = useRef<GrooveboxProject>(project);
  const focusedTrackRef = useRef<number>(focusedTrackIndex);
  const isRecordingRef = useRef<boolean>(isRecording);
  const recordModeRef = useRef<RecordMode>(recordMode);
  const currentStepRef = useRef<number>(0);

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

  // Helper to commit a structural change with Undo history
  const commitProjectChange = useCallback(
    (updater: (prev: GrooveboxProject) => GrooveboxProject) => {
      setProject((prev) => {
        setUndoStack((u) => [...u.slice(-19), prev]);
        setRedoStack([]);
        return { ...updater(prev), updatedAt: Date.now() };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const last = prevUndo[prevUndo.length - 1];
      setProject((cur) => {
        setRedoStack((r) => [...r, cur]);
        return last;
      });
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1];
      setProject((cur) => {
        setUndoStack((u) => [...u, cur]);
        return next;
      });
      return prevRedo.slice(0, -1);
    });
  }, []);

  // Subscribe to playhead step updates & quantized clip commits from GrooveboxAudioEngine
  const subscribePlayheadStep = useCallback(
    (cb: (step: number, trackSteps?: number[]) => void) =>
      engine.onPlayheadStep(cb),
    [engine]
  );

  const isSequencerHidden =
    deckSizeMode === 'full-deck' ||
    (customDeckPct !== null && customDeckPct >= 96);

  useEffect(() => {
    const unsubStep = engine.onPlayheadStep((globalStep) => {
      currentStepRef.current = globalStep;
      if (autoFollowBar && !isSequencerHidden) {
        setVisibleBar(Math.floor(globalStep / 16));
      }
    });
    const unsubClips = engine.onQueuedClipsCommitted(
      (nextActive, nextQueued) => {
        setProject((prev) => ({
          ...prev,
          performance: {
            ...prev.performance,
            activeTrackPatterns: nextActive,
            queuedTrackPatterns: nextQueued,
          },
        }));
      }
    );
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

  // Register deterministic InstrumentHandle with Host Shell
  const suspendAndCleanup = useCallback(async () => {
    void storage.saveAutosave(projectRef.current);
    if (wavRecorderRef.current) {
      wavRecorderRef.current.dispose();
      wavRecorderRef.current = null;
    }
    setIsPlaying(false);
    setIsWavRecording(false);
    await engine.dispose();
  }, [engine, storage]);

  useEffect(() => {
    registerHandle({
      suspendAndCleanup,
      isAudioActive: () => {
        const ctx = engine.getAudioContext();
        return Boolean(ctx && ctx.state === 'running' && engine.isEnginePlaying());
      },
      panic: () => {
        engine.panic();
      },
    });
    // Do NOT trigger suspendAndCleanup on unmount in dev StrictMode or re-renders
    // Host Shell triggers suspendAndCleanup explicitly via registerHandle when changing outer tabs
  }, [registerHandle, suspendAndCleanup, engine]);

  // Restore isolated IndexedDB session & projects on mount
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const restored = await storage.loadAutosave<GrooveboxProject>();
      if (
        mounted &&
        restored &&
        Array.isArray(restored.tracks) &&
        restored.tracks.length === 8
      ) {
        setProject(restored);
      }
      const [saved, sounds] = await Promise.all([
        storage.listPatches(),
        listGrooveboxUserSounds(),
      ]);
      if (mounted) {
        setSavedProjects(saved);
        setUserSounds(sounds);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [storage]);

  // Debounced 2.5s autosave to `suite_groovebox_db` (prevents synchronous Structured-Clone stalls during live playback)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void storage.saveAutosave(project);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [project, storage]);

  // Web MIDI API input manager (on-demand connect only to prevent clickjacking/permission prompt blocks on managed tablets)
  const midiManagerRef = useRef<GrooveboxMidiManager | null>(null);

  const handleConnectMidi = useCallback(async () => {
    if (midiManagerRef.current) return;
    const midiMgr = new GrooveboxMidiManager({
      onNoteOn: (midiNote, velocity) => {
        const trkIdx = focusedTrackRef.current;
        engine.triggerLiveNote(trkIdx, midiNote, velocity, 0.25);
      },
      onControlChange: (cc, valNorm) => {
        if (cc === 74) {
          const cutoff = Math.round(40 * Math.pow(18000 / 40, valNorm));
          const trkIdx = focusedTrackRef.current;
          setProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((t, i) =>
              i === trkIdx
                ? {
                    ...t,
                    synth: {
                      ...t.synth,
                      filter: { ...t.synth.filter, cutoff },
                    },
                  }
                : t
            ),
          }));
        }
      },
      onStatusChange: (names) => setMidiInputs(names),
    });

    midiManagerRef.current = midiMgr;
    const inputs = await midiMgr.connect();
    setMidiInputs(inputs);
  }, [engine]);

  useEffect(() => {
    return () => {
      if (midiManagerRef.current) {
        midiManagerRef.current.dispose();
        midiManagerRef.current = null;
      }
    };
  }, []);

  const handleTogglePlay = useCallback(async () => {
    if (isPlaying || engine.isEnginePlaying()) {
      engine.stop();
      setIsPlaying(false);
    } else {
      await engine.start();
      setIsPlaying(true);
    }
  }, [engine, isPlaying]);

  const handleTriggerLiveAndRecord = useCallback(
    (
      trackIndex: number,
      midiNotes: number[],
      velocity: number = 0.85,
      durationSec: number = 0.28
    ) => {
      for (const n of midiNotes) {
        engine.triggerLiveNote(trackIndex, n, velocity, durationSec);
      }
      if (
        isRecordingRef.current &&
        isPlaying &&
        (recordModeRef.current === 'notes' || recordModeRef.current === 'both')
      ) {
        const stepIdx = currentStepRef.current;
        setProject((prev) => {
          const patId = prev.activePatternId;
          const pat = prev.patterns[patId];
          if (!pat) return prev;
          const patBars = Math.max(1, pat.bars || 1);
          const nextTracks = pat.tracks.map((seq) => {
            if (seq.trackIndex !== trackIndex) return seq;
            const polyLen =
              !seq.lengthSteps || seq.lengthSteps === 16
                ? patBars * 16
                : seq.lengthSteps;
            const localIdx = stepIdx % polyLen;
            const nextSteps = seq.steps.map((s, idx) =>
              idx === localIdx
                ? {
                    ...s,
                    active: true,
                    velocity,
                    notes: midiNotes.map((m) => ({
                      midiNote: m,
                      velocity,
                      durationSteps: 1,
                      glide: false,
                    })),
                  }
                : s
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
      }
    },
    [engine, isPlaying]
  );

  // Shared Arpeggiator State & BPM-Synced Multi-Octave Clock (Shared between Pads & Arp and Kaoss Pad)
  const [arpLatchedMidis, setArpLatchedMidis] = useState<number[]>([]);
  const [arpBeat1GateOpen, setArpBeat1GateOpen] = useState(false);
  const arpEnabled = project.performance.arpEnabled ?? false;
  const arpBeat1Sync = project.performance.arpBeat1Sync ?? false;
  const arpDir = project.performance.arpDirection ?? 'up';
  const arpRate = project.performance.arpRate ?? '1/16';
  const arpOctaves = project.performance.arpOctaves ?? 2;
  const arpPitchSemis = project.performance.arpPitchSemis ?? 0;

  const arpLatchedRef = useRef<number[]>(arpLatchedMidis);
  const arpDirRef = useRef(arpDir);
  const arpOctavesRef = useRef(arpOctaves);
  const arpPitchRef = useRef(arpPitchSemis);
  const triggerLiveRef = useRef(handleTriggerLiveAndRecord);
  const arpStepIdxRef = useRef<number>(0);
  const arpWasRunningRef = useRef<boolean>(false);

  useEffect(() => {
    arpLatchedRef.current = arpLatchedMidis;
    arpDirRef.current = arpDir;
    arpOctavesRef.current = arpOctaves;
    arpPitchRef.current = arpPitchSemis;
    triggerLiveRef.current = handleTriggerLiveAndRecord;
  }, [
    arpLatchedMidis,
    arpDir,
    arpOctaves,
    arpPitchSemis,
    handleTriggerLiveAndRecord,
  ]);

  const hasLatchedMidis = arpLatchedMidis.length > 0;

  // Beat 1 Sync gate: open via playhead subscription when Step 0 arrives
  useEffect(() => {
    if (!arpEnabled || !hasLatchedMidis || !arpBeat1Sync || !isPlaying) {
      return;
    }
    const unsub = engine.onPlayheadStep((globalStep) => {
      if (globalStep === 0) {
        arpStepIdxRef.current = 0;
        setArpBeat1GateOpen(true);
      }
    });
    return () => {
      unsub();
      setArpBeat1GateOpen(false);
    };
  }, [engine, arpEnabled, hasLatchedMidis, arpBeat1Sync, isPlaying]);

  useEffect(() => {
    if (!arpEnabled || !hasLatchedMidis || (arpBeat1Sync && !arpBeat1GateOpen)) {
      arpWasRunningRef.current = false;
      arpStepIdxRef.current = 0;
      return;
    }

    const quarterMs = (60 / Math.max(40, project.bpm)) * 1000;
    const beatsPerStep =
      arpRate === '1/4'
        ? 1
        : arpRate === '1/8'
          ? 0.5
          : arpRate === '1/8T'
            ? 1 / 3
            : arpRate === '1/16'
              ? 0.25
              : arpRate === '1/16T'
                ? 1 / 6
                : 0.125; // '1/32'
    const stepMs = Math.max(35, quarterMs * beatsPerStep);
    const gateSec = Math.max(0.06, (stepMs / 1000) * 0.82);

    const fireNextArpNote = () => {
      const basePool = arpLatchedRef.current;
      if (basePool.length === 0) return;

      const octaves = arpOctavesRef.current;
      const pitchSemis = arpPitchRef.current;
      const dir = arpDirRef.current;

      const expanded: number[] = [];
      for (let oct = 0; oct < octaves; oct++) {
        for (const baseMidi of basePool) {
          const m = Math.min(
            108,
            Math.max(24, baseMidi + oct * 12 + pitchSemis)
          );
          expanded.push(m);
        }
      }

      const orderedPool =
        dir === 'down'
          ? [...expanded].reverse()
          : dir === 'up-down' && expanded.length > 2
            ? [...expanded, ...expanded.slice(1, -1).reverse()]
            : expanded;

      if (orderedPool.length === 0) return;
      const note =
        dir === 'random'
          ? orderedPool[Math.floor(Math.random() * orderedPool.length)]
          : orderedPool[arpStepIdxRef.current % orderedPool.length];
      triggerLiveRef.current(
        focusedTrackRef.current,
        [note],
        0.85,
        gateSec
      );
      arpStepIdxRef.current++;
    };

    // Only fire immediately on initial start so sweeping Kaoss X-axis rate doesn't buzz
    if (!arpWasRunningRef.current) {
      arpWasRunningRef.current = true;
      fireNextArpNote();
    }

    const timer = window.setInterval(fireNextArpNote, stepMs);
    return () => window.clearInterval(timer);
  }, [arpEnabled, hasLatchedMidis, arpBeat1Sync, arpBeat1GateOpen, arpRate, project.bpm]);

  // Scoped Desktop PC Keyboard Shortcuts & QWERTY Note Input (Section 5)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setIsRecording((v) => !v);
        return;
      }

      if (e.code === 'KeyL' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setPLockLatch((v) => !v);
        return;
      }

      if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        const idx = focusedTrackRef.current;
        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t, i) =>
            i === idx
              ? { ...t, mixer: { ...t.mixer, mute: !t.mixer.mute } }
              : t
          ),
        }));
        return;
      }

      if (e.code === 'KeyZ') {
        setQwertyOctave((o) => Math.max(1, o - 1));
        return;
      }
      if (e.code === 'KeyX') {
        setQwertyOctave((o) => Math.min(6, o + 1));
        return;
      }

      if (e.code.startsWith('Digit')) {
        const num = Number(e.code.replace('Digit', ''));
        if (num >= 1 && num <= 8) {
          setFocusedTrackIndex(num - 1);
          return;
        }
      }

      if (e.code in QWERTY_NOTE_MAP && !e.repeat) {
        const scalePool = getScaleNotes(
          projectRef.current.rootNote,
          projectRef.current.scaleName,
          qwertyOctave,
          16
        );
        const offset = QWERTY_NOTE_MAP[e.code];
        const midi = scalePool[offset % scalePool.length];
        handleTriggerLiveAndRecord(focusedTrackRef.current, [midi], 0.85);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleRedo,
    handleTogglePlay,
    handleTriggerLiveAndRecord,
    handleUndo,
    qwertyOctave,
  ]);

  const handleToggleWavRecord = useCallback(() => {
    const ctx = engine.ensureInitialized();
    const gain = engine.getMasterGain();
    if (!gain) return;

    if (!isWavRecording) {
      const rec = new LiveStereoWavRecorder(ctx, gain);
      rec.start();
      wavRecorderRef.current = rec;
      setIsWavRecording(true);
    } else {
      wavRecorderRef.current?.stopAndExport(
        `${project.name.toLowerCase().replace(/\s+/g, '-')}-live`
      );
      wavRecorderRef.current = null;
      setIsWavRecording(false);
    }
  }, [engine, isWavRecording, project.name]);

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
    (proj: GrooveboxProject, trackIndex?: number): string => {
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

  const handleUpdateStepData = useCallback(
    (
      trackIndex: number,
      stepIndex: number,
      updater: (prev: StepData) => StepData
    ) => {
      setProject((prev) => {
        const patId = resolveDisplayedTrackPatId(prev, trackIndex);
        const pat = prev.patterns[patId];
        if (!pat) return prev;
        const nextTracks = pat.tracks.map((seq) => {
          if (seq.trackIndex !== trackIndex) return seq;
          const updatedStep = updater(seq.steps[stepIndex]);
          const maxDur = updatedStep.active
            ? Math.max(1, ...updatedStep.notes.map((n) => n.durationSteps || 1))
            : 1;
          const nextSteps = seq.steps.map((s, idx) => {
            if (idx === stepIndex) return updatedStep;
            if (maxDur > 1 && idx > stepIndex && idx < stepIndex + maxDur) {
              return { ...s, active: false };
            }
            return s;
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
    [resolveDisplayedTrackPatId]
  );

  const handleToggleStep = useCallback(
    (trackIndex: number, stepIndex: number, forceState?: boolean) => {
      handleUpdateStepData(trackIndex, stepIndex, (prev) => {
        const nextActive = forceState !== undefined ? forceState : !prev.active;
        return {
          ...prev,
          active: nextActive,
          // Clear any multi-step tie & ratchet when a step is deleted/toggled off
          ratchet: nextActive ? prev.ratchet : 1,
          ratchetCurve: nextActive ? prev.ratchetCurve : 'flat',
          notes: nextActive
            ? prev.notes
            : prev.notes.map((n) => ({ ...n, durationSteps: 1 })),
        };
      });
    },
    [handleUpdateStepData]
  );

  const handleWriteStepPLock = useCallback(
    (paramKey: string, val: number) => {
      if (!selectedStep) return;
      handleUpdateStepData(
        selectedStep.trackIndex,
        selectedStep.stepIndex,
        (prev) => ({
          ...prev,
          pLocks: { ...prev.pLocks, [paramKey]: val },
        })
      );
    },
    [handleUpdateStepData, selectedStep]
  );

  const focusedTrack = project.tracks[focusedTrackIndex] ?? project.tracks[0];

  return (
    <div
      onPointerDownCapture={() => {
        const ctx = engine.ensureInitialized();
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
      }}
      className="inst-groovebox h-full w-full overflow-hidden flex flex-col select-none relative"
    >
      {/* ====================================================================
          ZONE 1: TOP GLOBAL TRANSPORT, STATUS & MASTER BAR (~56px)
          ==================================================================== */}
      <TransportBar
        project={project}
        isPlaying={effectiveIsPlaying}
        isRecording={isRecording}
        recordMode={recordMode}
        isWavRecording={isWavRecording}
        pLockLatch={pLockLatch}
        selectedStep={selectedStep}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        midiInputs={midiInputs}
        savedProjects={savedProjects}
        onConnectMidi={handleConnectMidi}
        onTogglePlay={handleTogglePlay}
        onToggleRecord={() => setIsRecording((v) => !v)}
        onRecordModeChange={setRecordMode}
        onNewProject={() => setConfirmNewOpen(true)}
        onPanic={() => engine.panic()}
        onToggleWavRecord={handleToggleWavRecord}
        onTogglePLockLatch={() => setPLockLatch((v) => !v)}
        onModeChange={(mode: AppMode) =>
          setProject((prev) => ({ ...prev, mode }))
        }
        onBpmChange={(bpm) => setProject((prev) => ({ ...prev, bpm }))}
        onGrooveChange={(grooveTemplate, swing) =>
          setProject((prev) => ({ ...prev, grooveTemplate, swing }))
        }
        onKeyScaleChange={(rootNote, scaleName) =>
          setProject((prev) => ({ ...prev, rootNote, scaleName }))
        }
        onPatternSelect={(activePatternId) =>
          setProject((prev) => ({
            ...prev,
            activePatternId,
            performance: {
              ...prev.performance,
              activeTrackPatterns: Array(8).fill(activePatternId),
            },
          }))
        }
        onClonePattern={(mode = 'next') => {
          commitProjectChange((prev) => {
            const curIdx = PATTERN_BANK_IDS.indexOf(
              prev.activePatternId as (typeof PATTERN_BANK_IDS)[number]
            );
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
              const cloned = JSON.parse(JSON.stringify(srcPattern));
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
          });
        }}
        onToggleEco={() =>
          setProject((prev) => ({ ...prev, ecoMode: !prev.ecoMode }))
        }
        onToggleSafeLock={() =>
          setProject((prev) => ({
            ...prev,
            safeLockEnabled: !prev.safeLockEnabled,
            mode: !prev.safeLockEnabled ? 'beginner' : prev.mode,
          }))
        }
        onMasterVolumeChange={(masterVolume) =>
          setProject((prev) => ({
            ...prev,
            globalFx: { ...prev.globalFx, masterVolume },
          }))
        }
        getMasterAnalyser={() => engine.getMasterAnalyser()}
        onUndo={handleUndo}
        onRedo={handleRedo}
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
        onSaveProjectToDb={() =>
          void (async () => {
            const id = `gb_proj_${Date.now()}`;
            await storage.savePatch(
              id,
              `${project.name} (${project.bpm} BPM)`,
              project
            );
            setSavedProjects(await storage.listPatches());
          })()
        }
        onLoadSavedProject={(rec) =>
          commitProjectChange((prev) => ({
            ...rec.payload,
            globalFx: {
              ...rec.payload.globalFx,
              masterVolume: prev.globalFx.masterVolume,
            },
          }))
        }
        onDeleteSavedProject={(id) =>
          void (async () => {
            await storage.deletePatch(id);
            setSavedProjects(await storage.listPatches());
          })()
        }
        onExportJson={() =>
          storage.exportPatchToJsonFile(
            `groovebox-${project.name.toLowerCase().replace(/\s+/g, '-')}.json`,
            project,
            project.name
          )
        }
        onImportJsonFile={(file) =>
          void (async () => {
            try {
              const env = await storage.importPatchFromFile(file);
              commitProjectChange(() => env.data);
              setModalAlert({
                title: 'Groovebox Project Loaded',
                message: `Successfully imported "${env.data.name || 'Project'}" (${env.schemaVersion}).`,
                variant: 'info',
              });
            } catch (err) {
              const isIncompat = err instanceof IncompatiblePatchError;
              setModalAlert({
                title: isIncompat
                  ? 'Incompatible Patch File Rejected'
                  : 'Import Error',
                message:
                  err instanceof Error
                    ? err.message
                    : 'Failed to import JSON file.',
                variant: isIncompat ? 'danger' : 'warning',
              });
            }
          })()
        }
        onExportMasterWav={() => engine.exportRenderedPatternWav()}
        onExportStemsWav={() => engine.exportAll8StemsWav()}
        onExportMidi={() => downloadMidiFile(project)}
        onOpenCoachMarks={() => setCoachStep(1)}
        onOpenLibraryDrawer={(tab = 'projects') => {
          setLibraryInitialTab(tab);
          setLibraryOpen(true);
        }}
      />

      {/* Main Workspace Below HUD: Flex-1 wrapper ensures exact 100% height math with zero clipping */}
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
              const updatedPat = applyAnswerMeCoPlay(
                pat,
                trackIndex,
                prev.rootNote,
                prev.scaleName
              );
              return {
                ...prev,
                patterns: {
                  ...prev.patterns,
                  [patId]: updatedPat,
                },
              };
            })
          }
          onDuplicateBar1ToAll={() =>
            commitProjectChange((prev) => {
              const patId = resolveDisplayedTrackPatId(prev, focusedTrackIndex);
              const pat = prev.patterns[patId];
              if (!pat) return prev;
              const nextTracks = pat.tracks.map((seq) => {
                const nextSteps = seq.steps.map((_, idx) =>
                  JSON.parse(JSON.stringify(seq.steps[idx % 16]))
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
              const defMidi = prev.tracks[trackIndex]?.isDrum ? 36 : 60;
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
          ZONE 3: BOTTOM CONTEXTUAL DECK (50% / 78% / 100% Full / Collapsed Bar / Custom Drag)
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
        {/* Deck Navigation Bar: Drag Grip, Track Dropdown, View Tabs, and 4-Way Size Selector */}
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

            <div className="flex items-center gap-0.5 bg-black/50 p-0.5 rounded border border-white/15 shrink-0 font-studio-mono text-[9px]">
              {(
                [
                  { id: 'collapsed', label: 'SEQ', title: 'Sequencer Focus (Collapse Bottom)' },
                  { id: 'split', label: '50%', title: '50/50 Split View' },
                  { id: 'expanded', label: '78%', title: '78% Expanded Deck' },
                  { id: 'full-deck', label: '100%', title: '100% Full Deck (Hide Sequencer)' },
                ] as const
              ).map((m) => {
                const active = customDeckPct === null && deckSizeMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setCustomDeckPct(null);
                      setDeckSizeMode(m.id);
                    }}
                    title={m.title}
                    className={`h-5 px-1.5 rounded font-bold leading-none cursor-pointer transition-all ${
                      active
                        ? 'bg-sky-400 text-black shadow'
                        : 'text-gray-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Active Deck Tab Content (hidden cleanly when collapsed to Sequencer Focus) */}
        {(customDeckPct !== null || deckSizeMode !== 'collapsed') && (
        <div className="flex-1 min-h-0 px-2 py-1.5 overflow-hidden flex flex-col">
          {activeTab === 'synth' && (
            <SynthEngineTab
              project={project}
              track={focusedTrack}
              engine={engine}
              isExpanded={isDeckExpanded}
              pLockLatch={pLockLatch}
              selectedStep={selectedStep}
              onUpdateTrackSynth={(
                trackIndex: number,
                updater: (prev: ProSynthConfig) => ProSynthConfig,
                presetNameOverride?: string
              ) =>
                setProject((prev) => {
                  const targetTrk = prev.tracks[trackIndex];
                  const nextSynth = targetTrk
                    ? updater(targetTrk.synth)
                    : undefined;

                  let nextPatterns = prev.patterns;
                  if (
                    targetTrk &&
                    nextSynth &&
                    isRecordingRef.current &&
                    isPlaying &&
                    (recordModeRef.current === 'motion' ||
                      recordModeRef.current === 'both')
                  ) {
                    const motionLocks: Record<string, number> = {};
                    if (nextSynth.filter.cutoff !== targetTrk.synth.filter.cutoff) {
                      motionLocks.cutoff = nextSynth.filter.cutoff;
                    }
                    if (
                      nextSynth.filter.resonance !==
                      targetTrk.synth.filter.resonance
                    ) {
                      motionLocks.resonance = nextSynth.filter.resonance;
                    }
                    if (nextSynth.osc2.fmDepth !== targetTrk.synth.osc2.fmDepth) {
                      motionLocks.fmDirt = nextSynth.osc2.fmDepth;
                    }
                    if (nextSynth.ampEnv.decay !== targetTrk.synth.ampEnv.decay) {
                      motionLocks.ampDecay = nextSynth.ampEnv.decay;
                    }

                    if (Object.keys(motionLocks).length > 0) {
                      const patId = prev.activePatternId;
                      const pat = prev.patterns[patId];
                      if (pat) {
                        const stepIdx = currentStepRef.current;
                        const nextTrkSeqs = pat.tracks.map((seq) => {
                          if (seq.trackIndex !== trackIndex) return seq;
                          const localIdx = stepIdx % seq.lengthSteps;
                          return {
                            ...seq,
                            steps: seq.steps.map((s, idx) =>
                              idx === localIdx
                                ? {
                                    ...s,
                                    pLocks: { ...s.pLocks, ...motionLocks },
                                  }
                                : s
                            ),
                          };
                        });
                        nextPatterns = {
                          ...prev.patterns,
                          [patId]: { ...pat, tracks: nextTrkSeqs },
                        };
                      }
                    }
                  }

                  return {
                    ...prev,
                    patterns: nextPatterns,
                    tracks: prev.tracks.map((t, i) =>
                      i === trackIndex && nextSynth
                        ? {
                            ...t,
                            presetName: presetNameOverride ?? t.presetName,
                            synth: nextSynth,
                          }
                        : t
                    ),
                  };
                })
              }
              onWriteStepPLock={handleWriteStepPLock}
              onSelectTrackEngine={(trackIndex, engineId) => {
                const prev = projectRef.current;
                const next: GrooveboxProject = {
                  ...prev,
                  tracks: prev.tracks.map((t, i) => {
                    if (i !== trackIndex) return t;
                    if (engineId === 'pro-synth') {
                      return { ...t, engineId };
                    }
                    const existing = t.moduleParams?.[engineId];
                    const mod = getSynthModule(engineId);
                    return {
                      ...t,
                      engineId,
                      moduleParams: {
                        ...(t.moduleParams ?? {}),
                        [engineId]: existing ?? mod.createDefaultParams(trackIndex, t),
                      },
                    };
                  }),
                };
                projectRef.current = next;
                engine.updateProject(next);
                setProject(next);
              }}
              onUpdateTrackModuleParams={(trackIndex, engineId, updater) => {
                const prev = projectRef.current;
                const next: GrooveboxProject = {
                  ...prev,
                  tracks: prev.tracks.map((t, i) => {
                    if (i !== trackIndex) return t;
                    const mod = getSynthModule(engineId);
                    const currentParams =
                      t.moduleParams?.[engineId] ?? mod.createDefaultParams(trackIndex, t);
                    return {
                      ...t,
                      moduleParams: {
                        ...(t.moduleParams ?? {}),
                        [engineId]: updater(currentParams),
                      },
                    };
                  }),
                };
                projectRef.current = next;
                engine.updateProject(next);
                setProject(next);
              }}
              onAuditionHit={(trackIndex) => {
                const trk = projectRef.current.tracks[trackIndex];
                const engId = resolveTrackEngineId(trk);
                const isDrumEngine =
                  engId === 'tr-808' ||
                  engId === 'tr-909' ||
                  engId === 'linndrum' ||
                  (engId === 'pro-synth' && trk?.isDrum);
                const midi = isDrumEngine ? 36 : 48 + projectRef.current.rootNote;
                handleTriggerLiveAndRecord(trackIndex, [midi], 0.9);
              }}
              onSaveUserSound={(trackIndex, name, category) => {
                const trk = projectRef.current.tracks[trackIndex];
                if (!trk) return;
                const engId = resolveTrackEngineId(trk);
                const modParams =
                  engId !== 'pro-synth'
                    ? (trk.moduleParams?.[engId] ??
                      getSynthModule(engId).createDefaultParams(trackIndex, trk))
                    : undefined;
                void (async () => {
                  await saveGrooveboxUserSound({
                    name,
                    category,
                    sourceTrackIndex: trackIndex,
                    engineId: engId,
                    moduleParams: modParams,
                    synth: trk.synth,
                  });
                  setUserSounds(await listGrooveboxUserSounds());
                })();
              }}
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
              onToggleInsertFx={(trackIndex, fxType: InsertFxType) =>
                setProject((prev) => ({
                  ...prev,
                  tracks: prev.tracks.map((t, i) => {
                    if (i !== trackIndex) return t;
                    const exists = t.insertFx.some((u) => u.type === fxType);
                    return {
                      ...t,
                      insertFx: exists
                        ? t.insertFx.map((u) =>
                            u.type === fxType
                              ? { ...u, enabled: !u.enabled }
                              : u
                          )
                        : [
                            ...t.insertFx,
                            { type: fxType, enabled: true, params: {} },
                          ],
                    };
                  }),
                }))
              }
              onUpdateInsertFxParam={(
                trackIndex: number,
                fxType: InsertFxType,
                paramKey: string,
                value: number
              ) =>
                setProject((prev) => ({
                  ...prev,
                  tracks: prev.tracks.map((t, i) => {
                    if (i !== trackIndex) return t;
                    const exists = t.insertFx.some((u) => u.type === fxType);
                    return {
                      ...t,
                      insertFx: exists
                        ? t.insertFx.map((u) =>
                            u.type === fxType
                              ? {
                                  ...u,
                                  params: { ...u.params, [paramKey]: value },
                                }
                              : u
                          )
                        : [
                            ...t.insertFx,
                            {
                              type: fxType,
                              enabled: true,
                              params: { [paramKey]: value },
                            },
                          ],
                    };
                  }),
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
              onTriggerPadNotes={handleTriggerLiveAndRecord}
              onUpdateTrackConfig={(
                trackIndex: number,
                updater: (prev: TrackConfig) => TrackConfig
              ) =>
                setProject((prev) => ({
                  ...prev,
                  tracks: prev.tracks.map((t, i) =>
                    i === trackIndex ? updater(t) : t
                  ),
                }))
              }
            />
          )}

          {activeTab === 'kaoss' && (
            <KaossPadTab
              project={project}
              focusedTrackIndex={focusedTrackIndex}
              isPlaying={isPlaying}
              isExpanded={isDeckExpanded}
              engine={engine}
              arpLatchedMidis={arpLatchedMidis}
              onSetArpLatchedMidis={setArpLatchedMidis}
              onSelectTrack={setFocusedTrackIndex}
              onTriggerKaossNote={(trkIdx, midi, vel) =>
                handleTriggerLiveAndRecord(trkIdx, [midi], vel)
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

                  if (nextPerf.queuedTrackPatterns[trackIndex] === patternId) {
                    const queuedTrackPatterns = [...nextPerf.queuedTrackPatterns];
                    queuedTrackPatterns[trackIndex] = null;
                    return {
                      ...prev,
                      performance: { ...nextPerf, queuedTrackPatterns },
                    };
                  }

                  const isAlreadyActive =
                    nextPerf.activeTrackPatterns[trackIndex] === patternId &&
                    !nextPerf.queuedTrackPatterns[trackIndex];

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

                  const queuedTrackPatterns = [...nextPerf.queuedTrackPatterns];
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
                if (!isPlaying) {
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
                commitProjectChange((prev) => ({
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
                }))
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
              onPreviewNote={(trackIndex, midiNote, velocity = 0.85) =>
                handleTriggerLiveAndRecord(trackIndex, [midiNote], velocity)
              }
              onAnswerMeCoPlay={(trackIndex) =>
                commitProjectChange((prev) => {
                  const pat = prev.patterns[prev.activePatternId];
                  const updatedPat = applyAnswerMeCoPlay(
                    pat,
                    trackIndex,
                    prev.rootNote,
                    prev.scaleName
                  );
                  return {
                    ...prev,
                    patterns: {
                      ...prev.patterns,
                      [prev.activePatternId]: updatedPat,
                    },
                  };
                })
              }
              onApplyVelocityTool={(tool) =>
                commitProjectChange((prev) => {
                  const pat = prev.patterns[prev.activePatternId];
                  const nextTracks = pat.tracks.map((seq) => {
                    if (seq.trackIndex !== focusedTrackIndex) return seq;
                    const nextSteps = seq.steps.map((s, idx) => {
                      const inStep = idx % 16;
                      let v = s.velocity;
                      if (tool === 'accent') v = inStep % 4 === 0 ? 0.98 : 0.62;
                      else if (tool === 'up') v = 0.25 + (inStep / 15) * 0.72;
                      else if (tool === 'down') v = 0.95 - (inStep / 15) * 0.7;
                      else if (tool === 'alternate')
                        v = inStep % 2 === 0 ? 0.9 : 0.55;
                      else if (tool === 'humanize')
                        v = Math.min(
                          1,
                          Math.max(0.2, s.velocity + (Math.random() * 0.3 - 0.15))
                        );
                      return {
                        ...s,
                        velocity: v,
                        notes: s.notes.map((n) => ({ ...n, velocity: v })),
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
                commitProjectChange((prev) => {
                  const newSaved = {
                    id: `song_${Date.now()}`,
                    name,
                    rows,
                    cells: [...cells],
                    updatedAt: Date.now(),
                  };
                  const existingSaved = prev.savedSongs ?? [];
                  const timeline = cells
                    .filter((pid): pid is string => Boolean(pid))
                    .map((patternId, idx) => ({
                      id: `blk_${Date.now()}_${idx}`,
                      patternId,
                      repeats: 1,
                      mutedTracks: [],
                    }));
                  return {
                    ...prev,
                    songGrid: { rows, cols: 8, cells: [...cells] },
                    songTimeline:
                      timeline.length > 0 ? timeline : prev.songTimeline,
                    savedSongs: [...existingSaved, newSaved],
                  };
                })
              }
              onLoadSavedSong={(saved) =>
                setProject((prev) => ({
                  ...prev,
                  songGrid: {
                    rows: saved.rows,
                    cols: 8,
                    cells: [...saved.cells],
                  },
                  updatedAt: Date.now(),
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

      {/* 3-Tab Library & Project Drawer (Projects, Synth Presets, Import/Export) */}
      <GrooveboxLibraryDrawer
        open={libraryOpen}
        initialTab={libraryInitialTab}
        project={project}
        focusedTrackIndex={focusedTrackIndex}
        savedProjects={savedProjects}
        userSounds={userSounds}
        onClose={() => setLibraryOpen(false)}
        onRenameProject={(name) => setProject((prev) => ({ ...prev, name }))}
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
        onSaveProject={(asNewCopy) =>
          void (async () => {
            const id = `gb_proj_${Date.now()}`;
            const saveName = asNewCopy ? `${project.name} Copy` : project.name;
            await storage.savePatch(
              id,
              `${saveName} (${project.bpm} BPM)`,
              { ...project, name: saveName }
            );
            setSavedProjects(await storage.listPatches());
          })()
        }
        onLoadSavedProject={(rec) =>
          commitProjectChange((prev) => ({
            ...rec.payload,
            globalFx: {
              ...rec.payload.globalFx,
              masterVolume: prev.globalFx.masterVolume,
            },
          }))
        }
        onDeleteSavedProject={(id) =>
          void (async () => {
            await storage.deletePatch(id);
            setSavedProjects(await storage.listPatches());
          })()
        }
        onApplyPresetToTrack={(trackIndex, preset) =>
          commitProjectChange((prev) => ({
            ...prev,
            tracks: prev.tracks.map((t, i) =>
              i === trackIndex
                ? {
                    ...t,
                    engineId: 'pro-synth',
                    name: preset.name,
                    presetName: preset.name,
                    synth: applyPresetItemToSynth(t.synth, preset),
                  }
                : t
            ),
          }))
        }
        onApplyUserSoundToTrack={(trackIndex, sound) =>
          commitProjectChange((prev) => ({
            ...prev,
            tracks: prev.tracks.map((t, i) => {
              if (i !== trackIndex) return t;
              const engId = sound.engineId ?? 'pro-synth';
              return {
                ...t,
                engineId: engId,
                name: sound.name,
                presetName: sound.name,
                moduleParams:
                  engId !== 'pro-synth' && sound.moduleParams
                    ? {
                        ...(t.moduleParams ?? {}),
                        [engId]: JSON.parse(JSON.stringify(sound.moduleParams)),
                      }
                    : t.moduleParams,
                synth: JSON.parse(JSON.stringify(sound.synth)),
              };
            }),
          }))
        }
        onRenameUserSound={(id, nextName) => {
          void (async () => {
            await renameGrooveboxUserSound(id, nextName);
            setUserSounds(await listGrooveboxUserSounds());
          })();
        }}
        onDeleteUserSound={(id) => {
          void (async () => {
            await deleteGrooveboxUserSound(id);
            setUserSounds(await listGrooveboxUserSounds());
          })();
        }}
        onAuditionTrack={(trackIndex) => {
          const baseNote =
            trackIndex < 4 ? 36 : 48 + (project.rootNote ?? 0);
          engine.triggerLiveNote(trackIndex, baseNote, 0.85, 0.28);
        }}
        onImportJsonFile={(file) =>
          void (async () => {
            try {
              const env = await storage.importPatchFromFile(file);
              commitProjectChange(() => env.data);
              setModalAlert({
                title: 'Groovebox Project Loaded',
                message: `Successfully imported "${env.data.name || 'Project'}" (${env.schemaVersion}).`,
                variant: 'info',
              });
            } catch (err) {
              const isIncompat = err instanceof IncompatiblePatchError;
              setModalAlert({
                title: isIncompat
                  ? 'Incompatible Patch File Rejected'
                  : 'Import Error',
                message:
                  err instanceof Error
                    ? err.message
                    : 'Failed to import JSON file.',
                variant: isIncompat ? 'danger' : 'warning',
              });
            }
          })()
        }
        onExportJson={() =>
          storage.exportPatchToJsonFile(
            `groovebox-${project.name.toLowerCase().replace(/\s+/g, '-')}.json`,
            project,
            project.name
          )
        }
        onExportMasterWav={() => engine.exportRenderedPatternWav()}
        onExportStemsWav={() => engine.exportAll8StemsWav()}
        onExportMidi={() => downloadMidiFile(project)}
      />

      {/* Interactive 3-Step First-Launch Coach Marks Walkthrough */}
      {coachStep !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setCoachStep(null)}
        >
          <div
            className="max-w-md w-full rounded-xl border border-rose-500/40 bg-[#151821] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between font-studio-mono text-xs text-rose-400 font-bold">
              <span>QUICK STUDIO TOUR // STEP {coachStep} OF 3</span>
              <button
                type="button"
                onClick={() => setCoachStep(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <h3 className="text-sm font-bold text-white">
              {coachStep === 1
                ? '1. Dual-Persona PLAY & STUDIO Modes'
                : coachStep === 2
                  ? '2. Paint Beats, Extendable Ties & P-Locks'
                  : '3. Live Kaoss Pad, Clip Matrix & Stem Exports'}
            </h3>
            <p className="text-xs text-gray-300 leading-relaxed font-studio-mono">
              {coachStep === 1
                ? 'Press ▶ PLAY (or Spacebar) to launch the 48kHz engine. Toggle between 🎮 PLAY (Beginner 6-Macro view) and 🎛️ STUDIO (Full 4-Oscillator Pro Synthesizer) anytime without interrupting audio!'
                : coachStep === 2
                  ? 'Swipe across the 8-track step grid to paint beats, click 🪄 ANSWER ME to auto-compose a 2-bar call-and-response melody, or toggle 🔒 P-LOCK to lock filter sweeps onto individual steps.'
                  : 'Explore the 6 bottom deck tabs (Synth, Mixer, Pads & Arp, Kaoss Pad, 8×8 Performance Clip Matrix, and Piano Roll) or open 📁 PROJECT to load the 6 Starter Projects and export .WAV stems or .MID files.'}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              {coachStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setCoachStep((s) => (s ?? 1) + 1)}
                  className="px-4 py-1.5 rounded-lg bg-rose-500 text-black font-studio-mono text-xs font-bold cursor-pointer"
                >
                  NEXT STEP →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCoachStep(null)}
                  className="px-4 py-1.5 rounded-lg bg-emerald-400 text-black font-studio-mono text-xs font-bold cursor-pointer"
                >
                  LET&apos;S MAKE MUSIC!
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmNewOpen}
        title="Start New Empty Project?"
        message="This will clear all 16 patterns (A1–D4) across all 8 tracks to a blank init state. You can use Undo (Ctrl+Z) to restore if needed."
        variant="warning"
        confirmLabel="Create Empty Project"
        cancelLabel="Cancel"
        accentColor="#10B981"
        onConfirm={() => {
          setConfirmNewOpen(false);
          commitProjectChange((prev) => {
            const next = createEmptyProject(prev.mode);
            return {
              ...next,
              globalFx: {
                ...next.globalFx,
                masterVolume: prev.globalFx.masterVolume,
              },
            };
          });
        }}
        onCancel={() => setConfirmNewOpen(false)}
      />

      <ConfirmModal
        open={Boolean(modalAlert)}
        title={modalAlert?.title ?? ''}
        message={modalAlert?.message ?? ''}
        variant={modalAlert?.variant ?? 'info'}
        alertOnly
        accentColor="#F43F5E"
        onConfirm={() => setModalAlert(null)}
      />
    </div>
  );
};
