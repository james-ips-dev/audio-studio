/**
 * src/instruments/audio-arranger/AudioArrangerRoot.tsx
 *
 * Root Workstation Orchestrator for AUDIO ARRANGER (`audio-arranger` v1.0):
 * - Enforces Studio Suite `InstrumentHandle` 5-step atomic teardown (`audioGuard`).
 * - Exact 3-Zone Flex Geometry matching Groovebox v4 & Sampler Box v1.0 (`useSplitPaneDrag`).
 * - Dual-Library Audio Pool: Read-only access to `suite_sample-groovebox_db` + isolated
 *   `suite_audio-arranger_db` for multi-minute stems, mic recordings & saved arrangements.
 * - 35-step Undo/Redo circular history with atomic drag-gesture snapshots.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createSampleInstrumentStorage,
  type SampleStorageMetrics,
  type StoredSampleBlobRecord,
} from '../../core/sampleStorage';
import { IncompatiblePatchError } from '../../core/storageFactory';
import type {
  InstrumentComponentProps,
  StoredPatchRecord,
} from '../../core/types';
import { ConfirmModal } from '../../shared-ui/ConfirmModal';
import { useSplitPaneDrag } from '../../shared-ui/useSplitPaneDrag';
import { LiveStereoWavRecorder } from '../../shared-ui/WavExporter';
import './audio-arranger.css';
import { ArrangerAudioEngine } from './audio/ArrangerAudioEngine';
import {
  decodeBlobToAudioBuffer,
  encodeAudioBufferToWav16Blob,
  computeAudioContentHash,
  importAudioFileForArranger,
} from './audio/arrangerImportPipeline';
import {
  startArrangerMicSession,
  type ActiveArrangerMicSession,
} from './audio/micClipRecorder';
import { computeCompactThumbnailPeaks } from './audio/waveformPeaks';
import { ArrangerLibraryDrawer } from './components/ArrangerLibraryDrawer';
import { TimelineWorkspace } from './components/TimelineWorkspace';
import { TransportBar } from './components/TransportBar';
import { ClipInspectorTab } from './components/tabs/ClipInspectorTab';
import { ExportBounceTab } from './components/tabs/ExportBounceTab';
import { MediaBrowserTab } from './components/tabs/MediaBrowserTab';
import { MixerFxTab } from './components/tabs/MixerFxTab';
import {
  FACTORY_AUDIO_LIBRARY_SPECS,
  synthesizeFactoryAudioItem,
} from './presets/factoryAudioLibrary';
import {
  createDemoArrangerProject,
  createEmptyMultiTrackProject,
  createSingleClipEditorProject,
} from './presets/factoryLoops';
import { getStarterProjectById } from './presets/starterProjects';
import {
  createArrangerTrack,
  extractArrangerSampleIds,
  getArrangementEndSec,
  getClipSingleCycleSec,
  pasteClipboardAtTime,
  sliceProjectByRange,
  snapTimelineSec,
  type ArrangerClip,
  type ArrangerClipboard,
  type ArrangerDeckTab,
  type ArrangerProject,
  type ArrangerToolMode,
  type AudioExportOptions,
  type TimeRangeSelection,
} from './types';

const DECK_TABS: { id: ArrangerDeckTab; icon: string; label: string }[] = [
  { id: 'inspector', icon: '✂️', label: 'CLIP INSPECTOR' },
  { id: 'mixer', icon: '🎚️', label: 'MIXER & FX' },
  { id: 'media', icon: '🎵', label: 'MEDIA & SAMPLE BANK' },
  { id: 'export', icon: '💾', label: 'EXPORT & BOUNCE' },
];

export const AudioArrangerRoot: React.FC<InstrumentComponentProps> = ({
  registerHandle,
  storageNamespace,
}) => {
  // 1. Scoped Arranger Storage (`suite_audio-arranger_db`)
  const arrangerStorage = useMemo(
    () =>
      createSampleInstrumentStorage<ArrangerProject, unknown>(
        storageNamespace,
        'audio-arranger',
        'v1.0',
        extractArrangerSampleIds
      ),
    [storageNamespace]
  );

  // 2. Read-Only Handle to Shared Studio Sample Bank (`suite_sample-groovebox_db`)
  const sharedSampleBankStorage = useMemo(
    () =>
      createSampleInstrumentStorage<unknown, unknown>(
        'suite_sample-groovebox',
        'sample-groovebox',
        'v1.0'
      ),
    []
  );

  const [project, setProject] = useState<ArrangerProject>(() =>
    createDemoArrangerProject()
  );
  const [undoStack, setUndoStack] = useState<ArrangerProject[]>([]);
  const [redoStack, setRedoStack] = useState<ArrangerProject[]>([]);

  const [focusedTrackId, setFocusedTrackId] = useState<string>(
    () => project.tracks[0]?.id ?? 'trk_drums'
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    () => project.clips[0]?.id ?? null
  );
  const [rangeSelection, setRangeSelection] =
    useState<TimeRangeSelection | null>(null);
  const [clipboard, setClipboard] = useState<ArrangerClipboard | null>(null);
  const [toolMode, setToolMode] = useState<ArrangerToolMode>('select');
  const [pixelsPerSecond, setPixelsPerSecond] = useState<number>(48);

  const [activeTab, setActiveTab] = useState<ArrangerDeckTab>('inspector');
  const [deckSizeMode, setDeckSizeMode] = useState<
    'collapsed' | 'split' | 'expanded' | 'full-deck'
  >('split');
  const {
    workspaceRef,
    customDeckPct,
    setCustomDeckPct,
    isDraggingSplit,
    handleSplitPointerDown,
  } = useSplitPaneDrag();

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isLiveWavRecording, setIsLiveWavRecording] = useState<boolean>(false);

  // Microphone Punch-In State
  const [isMicRecording, setIsMicRecording] = useState<boolean>(false);
  const [micElapsedSec, setMicElapsedSec] = useState<number>(0);
  const [micLevel, setMicLevel] = useState<number>(0);

  // Audio Buffers & Library Metadata
  const [bufferMap, setBufferMap] = useState<Map<string, AudioBuffer>>(
    () => new Map()
  );
  const [sharedSamples, setSharedSamples] = useState<StoredSampleBlobRecord[]>(
    []
  );
  const [arrangerStems, setArrangerStems] = useState<StoredSampleBlobRecord[]>(
    []
  );
  const [savedProjects, setSavedProjects] = useState<
    StoredPatchRecord<ArrangerProject>[]
  >([]);
  const [storageMetrics, setStorageMetrics] = useState<SampleStorageMetrics>({
    userSampleCount: 0,
    totalBytes: 0,
    projectCount: 0,
    kitCount: 0,
  });

  const [libraryOpen, setLibraryOpen] = useState<boolean>(false);
  const [modalAlert, setModalAlert] = useState<{
    title: string;
    message: string;
    variant: 'danger' | 'warning' | 'info';
  } | null>(null);

  const [engine] = useState<ArrangerAudioEngine>(
    () => new ArrangerAudioEngine(project)
  );

  const hiddenFileInputRef = useRef<HTMLInputElement | null>(null);
  const liveWavRecorderRef = useRef<LiveStereoWavRecorder | null>(null);
  const micSessionRef = useRef<ActiveArrangerMicSession | null>(null);
  const micPollRef = useRef<number | null>(null);
  const micPunchStartSecRef = useRef<number>(0);
  const factoryRecordsRef = useRef<StoredSampleBlobRecord[]>([]);
  const sharedRecordMapRef = useRef<Map<string, StoredSampleBlobRecord>>(
    new Map()
  );
  const projectRef = useRef<ArrangerProject>(project);

  // Sync project into engine
  useEffect(() => {
    projectRef.current = project;
    engine.updateProject(project);
  }, [project, engine]);

  // Monitor engine auto-stop at end of non-looped arrangement
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      if (!engine.isEnginePlaying()) {
        setIsPlaying(false);
      }
    }, 120);
    return () => window.clearInterval(id);
  }, [isPlaying, engine]);

  // Register Studio Suite Deterministic 5-Step Lifecycle Handle
  useEffect(() => {
    registerHandle({
      suspendAndCleanup: async () => {
        if (micPollRef.current !== null) {
          window.clearInterval(micPollRef.current);
          micPollRef.current = null;
        }
        if (micSessionRef.current) {
          micSessionRef.current.cancel();
          micSessionRef.current = null;
        }
        if (liveWavRecorderRef.current) {
          liveWavRecorderRef.current.dispose();
          liveWavRecorderRef.current = null;
        }
        setIsPlaying(false);
        setIsMicRecording(false);
        setIsLiveWavRecording(false);
        await engine.dispose();
      },
      isAudioActive: () => {
        const ctx = engine.getAudioContext();
        return Boolean(ctx && ctx.state === 'running');
      },
      panic: () => {
        engine.panic();
        setIsPlaying(false);
      },
    });

    return () => {
      if (micPollRef.current !== null) {
        window.clearInterval(micPollRef.current);
      }
      if (micSessionRef.current) {
        micSessionRef.current.cancel();
      }
      if (liveWavRecorderRef.current) {
        liveWavRecorderRef.current.dispose();
      }
      void engine.dispose();
    };
  }, [engine, registerHandle]);

  const refreshStorageMetadata = useCallback(async () => {
    const [ownBlobs, ownProjects, metrics, sharedBlobs] = await Promise.all([
      arrangerStorage.listSampleBlobs(),
      arrangerStorage.listPatches(),
      arrangerStorage.getStorageMetrics(),
      sharedSampleBankStorage.listSampleBlobs().catch(() => []),
    ]);

    const userShared = sharedBlobs.filter((b) => !b.isFactory);
    const mergedShared = [...userShared, ...factoryRecordsRef.current];
    const nextSharedMap = new Map<string, StoredSampleBlobRecord>();
    for (const s of mergedShared) {
      nextSharedMap.set(s.sampleId, s);
    }
    sharedRecordMapRef.current = nextSharedMap;

    setSharedSamples(mergedShared);
    setArrangerStems(ownBlobs.filter((b) => !b.isFactory));
    setSavedProjects(ownProjects);
    setStorageMetrics(metrics);
  }, [arrangerStorage, sharedSampleBankStorage]);

  // Boot Factory Loops + Shared Sample Bank + Scoped Arranger Stems + Autosave
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const nextBuffers = new Map<string, AudioBuffer>();
      const factoryRecs: StoredSampleBlobRecord[] = [];

      // 1. Synthesize Categorized Studio Factory Audio Library (38 items across 7 part categories)
      for (const spec of FACTORY_AUDIO_LIBRARY_SPECS) {
        try {
          const { record, audioBuffer } = await synthesizeFactoryAudioItem(spec);
          if (cancelled) return;
          factoryRecs.push(record);
          nextBuffers.set(record.sampleId, audioBuffer);
          engine.registerSampleBuffer(record.sampleId, audioBuffer);
        } catch {
          // Continue if individual synth fails
        }
      }
      factoryRecordsRef.current = factoryRecs;

      // 2. Load Scoped Arranger Stems & Read-Only Shared Sample Bank Blobs
      const [ownBlobs, sharedBlobs, autosaved] = await Promise.all([
        arrangerStorage.listSampleBlobs(),
        sharedSampleBankStorage.listSampleBlobs().catch(() => []),
        arrangerStorage.loadAutosave<ArrangerProject>(),
      ]);
      if (cancelled) return;

      for (const rec of [...ownBlobs, ...sharedBlobs]) {
        if (nextBuffers.has(rec.sampleId)) continue;
        try {
          const decoded = await decodeBlobToAudioBuffer(rec.blob);
          if (cancelled) return;
          nextBuffers.set(rec.sampleId, decoded);
          engine.registerSampleBuffer(rec.sampleId, decoded);
        } catch {
          // Skip corrupted blob
        }
      }

      setBufferMap(nextBuffers);
      if (
        autosaved &&
        Array.isArray(autosaved.tracks) &&
        autosaved.tracks.length > 0 &&
        Array.isArray(autosaved.clips)
      ) {
        setProject(autosaved);
        setFocusedTrackId(autosaved.tracks[0].id);
        setSelectedClipId(autosaved.clips[0]?.id ?? null);
      }

      await refreshStorageMetadata();
    })();

    return () => {
      cancelled = true;
    };
  }, [arrangerStorage, sharedSampleBankStorage, engine, refreshStorageMetadata]);

  // Debounced 2.2s Autosave
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void arrangerStorage.saveAutosave(project);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [project, arrangerStorage]);

  // Atomic Undo / Redo Stack Helpers
  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-34), projectRef.current]);
    setRedoStack([]);
  }, []);

  const updateProjectLive = useCallback(
    (updater: (prev: ArrangerProject) => ArrangerProject) => {
      setProject((prev) => ({ ...updater(prev), updatedAt: Date.now() }));
    },
    []
  );

  const commitProjectChange = useCallback(
    (updater: (prev: ArrangerProject) => ArrangerProject) => {
      setProject((prev) => {
        setUndoStack((u) => [...u.slice(-34), prev]);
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
        setRedoStack((r) => [...r.slice(-34), cur]);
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
        setUndoStack((u) => [...u.slice(-34), cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (engine.isEnginePlaying()) {
      engine.stop(false);
      setIsPlaying(false);
    } else {
      void engine.start().then(() => setIsPlaying(true));
    }
  }, [engine]);

  // Sample-Accurate Non-Destructive Clip Split (supports both normal & looped clips!)
  const handleSplitClipAtTime = useCallback(
    (clipId: string, splitTimeSec: number) => {
      commitProjectChange((prev) => {
        const target = prev.clips.find((c) => c.id === clipId);
        if (!target) return prev;

        const clipEnd = target.startTimeSec + target.durationSec;
        if (
          splitTimeSec <= target.startTimeSec + 0.025 ||
          splitTimeSec >= clipEnd - 0.025
        ) {
          return prev;
        }

        const leftDur = Number((splitTimeSec - target.startTimeSec).toFixed(4));
        const rightDur = Number((clipEnd - splitTimeSec).toFixed(4));
        const rate = Math.max(0.25, Math.min(4.0, target.playbackRate || 1));
        const singleCycle = getClipSingleCycleSec(target);

        const leftClip: ArrangerClip = {
          ...target,
          durationSec: leftDur,
          loopEnabled: target.loopEnabled && leftDur > singleCycle + 0.01,
          fadeInSec: Math.min(target.fadeInSec, leftDur * 0.8),
          fadeOutSec: 0.008,
        };

        const replacementClips: ArrangerClip[] = [leftClip];

        if (!target.loopEnabled) {
          const rightClip: ArrangerClip = {
            ...target,
            id: `clip_${Date.now()}_r_${Math.random().toString(36).slice(2, 6)}`,
            startTimeSec: Number(splitTimeSec.toFixed(4)),
            durationSec: rightDur,
            trimStartSec: target.reversed
              ? target.trimStartSec
              : Number((target.trimStartSec + leftDur * rate).toFixed(4)),
            trimEndSec: target.reversed
              ? Number((target.trimEndSec - leftDur * rate).toFixed(4))
              : target.trimEndSec,
            fadeInSec: 0.008,
            fadeOutSec: Math.min(target.fadeOutSec, rightDur * 0.8),
          };
          replacementClips.push(rightClip);
        } else {
          const offsetInCycleTl = leftDur % singleCycle;
          const onSeam =
            offsetInCycleTl < 0.012 || singleCycle - offsetInCycleTl < 0.012;

          if (onSeam) {
            replacementClips.push({
              ...target,
              id: `clip_${Date.now()}_r_${Math.random().toString(36).slice(2, 6)}`,
              startTimeSec: Number(splitTimeSec.toFixed(4)),
              durationSec: rightDur,
              loopEnabled: rightDur > singleCycle + 0.01,
              fadeInSec: 0.008,
              fadeOutSec: Math.min(target.fadeOutSec, rightDur * 0.8),
            });
          } else {
            // Cut mid-cycle: create exact remainder of current cycle + any remaining loop cycles
            const remInCycleTl = Math.min(
              rightDur,
              singleCycle - offsetInCycleTl
            );
            replacementClips.push({
              ...target,
              id: `clip_${Date.now()}_mid_${Math.random().toString(36).slice(2, 6)}`,
              startTimeSec: Number(splitTimeSec.toFixed(4)),
              durationSec: Number(remInCycleTl.toFixed(4)),
              trimStartSec: Number(
                (target.trimStartSec + offsetInCycleTl * rate).toFixed(4)
              ),
              loopEnabled: false,
              fadeInSec: 0.008,
              fadeOutSec: 0.008,
            });
            const afterRemTl = rightDur - remInCycleTl;
            if (afterRemTl > 0.02) {
              replacementClips.push({
                ...target,
                id: `clip_${Date.now()}_tail_${Math.random().toString(36).slice(2, 6)}`,
                startTimeSec: Number((splitTimeSec + remInCycleTl).toFixed(4)),
                durationSec: Number(afterRemTl.toFixed(4)),
                loopEnabled: afterRemTl > singleCycle + 0.01,
                fadeInSec: 0.008,
                fadeOutSec: Math.min(target.fadeOutSec, afterRemTl * 0.8),
              });
            }
          }
        }

        const nextRightId = replacementClips[replacementClips.length - 1].id;
        setSelectedClipId(nextRightId);

        return {
          ...prev,
          clips: prev.clips.flatMap((c) =>
            c.id === clipId ? replacementClips : [c]
          ),
        };
      });
    },
    [commitProjectChange]
  );

  const handleSplitAtPlayhead = useCallback(() => {
    const playhead = engine.getPlayheadSec();
    const cur = projectRef.current;
    let candidate = selectedClipId
      ? cur.clips.find(
          (c) =>
            c.id === selectedClipId &&
            playhead > c.startTimeSec + 0.025 &&
            playhead < c.startTimeSec + c.durationSec - 0.025
        )
      : undefined;

    if (!candidate) {
      candidate = cur.clips.find(
        (c) =>
          c.trackId === focusedTrackId &&
          playhead > c.startTimeSec + 0.025 &&
          playhead < c.startTimeSec + c.durationSec - 0.025
      );
    }
    if (!candidate) {
      candidate = cur.clips.find(
        (c) =>
          playhead > c.startTimeSec + 0.025 &&
          playhead < c.startTimeSec + c.durationSec - 0.025
      );
    }
    if (candidate) {
      handleSplitClipAtTime(candidate.id, playhead);
    }
  }, [engine, selectedClipId, focusedTrackId, handleSplitClipAtTime]);

  const handleDuplicateClip = useCallback(
    (clipId: string) => {
      commitProjectChange((prev) => {
        const src = prev.clips.find((c) => c.id === clipId);
        if (!src) return prev;
        const dupId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const copy: ArrangerClip = {
          ...src,
          id: dupId,
          startTimeSec: Number((src.startTimeSec + src.durationSec).toFixed(4)),
        };
        setSelectedClipId(dupId);
        return { ...prev, clips: [...prev.clips, copy] };
      });
    },
    [commitProjectChange]
  );

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      if (projectRef.current.safeLockEnabled) return;
      commitProjectChange((prev) => ({
        ...prev,
        clips: prev.clips.filter((c) => c.id !== clipId),
      }));
      if (selectedClipId === clipId) setSelectedClipId(null);
    },
    [commitProjectChange, selectedClipId]
  );

  // Copy / Cut / Delete / Paste for Highlighted Waveform Range OR Selected Clip
  const handleCopySelection = useCallback(() => {
    const cur = projectRef.current;
    if (rangeSelection) {
      const { clipboard: extracted } = sliceProjectByRange(cur, rangeSelection);
      if (extracted.items.length > 0) {
        setClipboard(extracted);
      }
      return;
    }
    if (selectedClipId) {
      const target = cur.clips.find((c) => c.id === selectedClipId);
      if (target) {
        setClipboard({
          spanSec: target.durationSec,
          items: [
            {
              relativeTrackOffset: 0,
              offsetSec: 0,
              template: { ...target },
            },
          ],
        });
      }
    }
  }, [rangeSelection, selectedClipId]);

  const handleCutSelection = useCallback(() => {
    if (projectRef.current.safeLockEnabled) return;
    if (rangeSelection) {
      const { clipboard: extracted, remainingClips } = sliceProjectByRange(
        projectRef.current,
        rangeSelection
      );
      if (extracted.items.length > 0) {
        setClipboard(extracted);
      }
      commitProjectChange((prev) => ({ ...prev, clips: remainingClips }));
      engine.seek(rangeSelection.startSec);
      setRangeSelection(null);
      return;
    }
    if (selectedClipId) {
      const target = projectRef.current.clips.find(
        (c) => c.id === selectedClipId
      );
      if (target) {
        setClipboard({
          spanSec: target.durationSec,
          items: [
            {
              relativeTrackOffset: 0,
              offsetSec: 0,
              template: { ...target },
            },
          ],
        });
        engine.seek(target.startTimeSec);
        handleDeleteClip(selectedClipId);
      }
    }
  }, [
    rangeSelection,
    selectedClipId,
    commitProjectChange,
    engine,
    handleDeleteClip,
  ]);

  const handleDeleteRange = useCallback(() => {
    if (projectRef.current.safeLockEnabled || !rangeSelection) return;
    const { remainingClips } = sliceProjectByRange(
      projectRef.current,
      rangeSelection
    );
    commitProjectChange((prev) => ({ ...prev, clips: remainingClips }));
    setRangeSelection(null);
  }, [rangeSelection, commitProjectChange]);

  const handlePasteAtPlayhead = useCallback(() => {
    if (
      projectRef.current.safeLockEnabled ||
      !clipboard ||
      clipboard.items.length === 0
    ) {
      return;
    }
    const pasteSec = engine.getPlayheadSec();
    const anchorTrackId =
      rangeSelection?.trackIds[0] ??
      focusedTrackId ??
      projectRef.current.tracks[0]?.id ??
      '';

    let lastPastedId: string | null = null;
    commitProjectChange((prev) => {
      const { nextProject, pastedClipIds } = pasteClipboardAtTime(
        prev,
        clipboard,
        anchorTrackId,
        pasteSec
      );
      if (pastedClipIds.length > 0) {
        lastPastedId = pastedClipIds[pastedClipIds.length - 1];
      }
      return nextProject;
    });
    if (lastPastedId) {
      setSelectedClipId(lastPastedId);
    }
    setRangeSelection(null);
    // Advance playhead to end of pasted phrase so repeated Ctrl+V pastes back-to-back!
    engine.seek(Number((pasteSec + clipboard.spanSec).toFixed(4)));
  }, [clipboard, engine, rangeSelection, focusedTrackId, commitProjectChange]);

  // Place a sample (from Shared Sample Bank or Arranger Library) onto Timeline
  const placeSampleOnTimeline = useCallback(
    async (
      sampleId: string,
      targetTrackId: string | null,
      startTimeSec: number
    ) => {
      const buf = bufferMap.get(sampleId) ?? engine.getSampleBuffer(sampleId);
      const sharedRec = sharedRecordMapRef.current.get(sampleId);
      const ownRec = arrangerStems.find((s) => s.sampleId === sampleId);
      const meta = ownRec ?? sharedRec;
      if (!buf) return;

      // Persist non-factory shared samples into `suite_audio-arranger_db` so saved projects remain 100% self-contained
      if (sharedRec && !sharedRec.isFactory && !ownRec) {
        await arrangerStorage.saveSampleBlob({
          ...sharedRec,
          tags: Array.from(new Set([...sharedRec.tags, 'SharedBank'])),
        });
        void refreshStorageMetadata();
      }

      const clipId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      commitProjectChange((prev) => {
        let trackIdToUse = targetTrackId;
        let nextTracks = prev.tracks;

        if (!trackIdToUse || !prev.tracks.some((t) => t.id === trackIdToUse)) {
          const newTrk = createArrangerTrack(prev.tracks.length, {
            name: meta?.name.slice(0, 18) || `AUDIO ${prev.tracks.length + 1}`,
          });
          nextTracks = [...prev.tracks, newTrk];
          trackIdToUse = newTrk.id;
          setFocusedTrackId(newTrk.id);
        }

        const trk = nextTracks.find((t) => t.id === trackIdToUse)!;
        const newClip: ArrangerClip = {
          id: clipId,
          trackId: trk.id,
          sampleId,
          name: meta?.name ?? 'Audio Clip',
          color: trk.color,
          startTimeSec: Math.max(0, Number(startTimeSec.toFixed(4))),
          durationSec: Number(buf.duration.toFixed(4)),
          trimStartSec: 0,
          trimEndSec: Number(buf.duration.toFixed(4)),
          playbackRate: 1,
          gain: 1,
          fadeInSec: 0.01,
          fadeOutSec: 0.02,
          loopEnabled: false,
          reversed: false,
          muted: false,
        };

        return {
          ...prev,
          tracks: nextTracks,
          clips: [...prev.clips, newClip],
        };
      });
      setSelectedClipId(clipId);
    },
    [
      bufferMap,
      engine,
      arrangerStems,
      arrangerStorage,
      refreshStorageMetadata,
      commitProjectChange,
    ]
  );

  // Import External WAV/MP3/OGG/FLAC Files & Optionally Place Directly on Timeline
  const handleImportExternalFiles = useCallback(
    async (
      files: FileList | File[],
      placeOnTrackId?: string | null,
      dropTimeSec?: number
    ) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      let cursorSec =
        dropTimeSec ??
        snapTimelineSec(
          engine.getPlayheadSec(),
          projectRef.current.snapMode,
          projectRef.current.bpm,
          projectRef.current.beatsPerBar,
          false
        );

      for (let i = 0; i < list.length; i++) {
        const file = list[i];
        try {
          const { record, audioBuffer } = await importAudioFileForArranger(
            file,
            file.name
          );
          await arrangerStorage.saveSampleBlob(record);
          engine.registerSampleBuffer(record.sampleId, audioBuffer);
          setBufferMap((prev) => {
            const next = new Map(prev);
            next.set(record.sampleId, audioBuffer);
            return next;
          });

          // Place onto timeline immediately
          const clipId = `clip_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
          commitProjectChange((prev) => {
            let nextTracks = prev.tracks;
            let trkId =
              i === 0 && placeOnTrackId !== undefined
                ? placeOnTrackId
                : focusedTrackId;

            if (!trkId || !prev.tracks.some((t) => t.id === trkId)) {
              const created = createArrangerTrack(prev.tracks.length, {
                name: record.name.slice(0, 18),
              });
              nextTracks = [...prev.tracks, created];
              trkId = created.id;
              setFocusedTrackId(created.id);
            }

            const trk = nextTracks.find((t) => t.id === trkId)!;
            const newClip: ArrangerClip = {
              id: clipId,
              trackId: trk.id,
              sampleId: record.sampleId,
              name: record.name,
              color: trk.color,
              startTimeSec: cursorSec,
              durationSec: Number(audioBuffer.duration.toFixed(4)),
              trimStartSec: 0,
              trimEndSec: Number(audioBuffer.duration.toFixed(4)),
              playbackRate: 1,
              gain: 1,
              fadeInSec: 0.01,
              fadeOutSec: 0.02,
              loopEnabled: false,
              reversed: false,
              muted: false,
            };

            return {
              ...prev,
              tracks: nextTracks,
              clips: [...prev.clips, newClip],
            };
          });
          setSelectedClipId(clipId);
          cursorSec = Number((cursorSec + audioBuffer.duration).toFixed(4));
        } catch (err) {
          setModalAlert({
            title: 'Audio Import Failed',
            message:
              err instanceof Error
                ? err.message
                : `Could not decode "${file.name}".`,
            variant: 'danger',
          });
        }
      }

      await refreshStorageMetadata();
    },
    [
      engine,
      arrangerStorage,
      focusedTrackId,
      commitProjectChange,
      refreshStorageMetadata,
    ]
  );

  // Microphone Punch-In Clip Recording
  const handleToggleMicRecord = useCallback(async () => {
    if (isMicRecording && micSessionRef.current) {
      if (micPollRef.current !== null) {
        window.clearInterval(micPollRef.current);
        micPollRef.current = null;
      }
      const session = micSessionRef.current;
      micSessionRef.current = null;
      setIsMicRecording(false);
      setMicLevel(0);

      const recordedBuf = await session.stop();
      if (!recordedBuf) return;

      const { wavBytes, blob } = encodeAudioBufferToWav16Blob(recordedBuf);
      const sampleId = await computeAudioContentHash(wavBytes);
      const takeName = `Mic Take ${new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`;

      const record: StoredSampleBlobRecord = {
        sampleId,
        name: takeName,
        mimeType: 'audio/wav',
        sampleRate: recordedBuf.sampleRate,
        channels: 1,
        durationSec: Number(recordedBuf.duration.toFixed(4)),
        sizeBytes: wavBytes.byteLength,
        tags: ['Arranger', 'Recorded', 'Vocal'],
        isFactory: false,
        peaks: computeCompactThumbnailPeaks(recordedBuf, 96),
        createdAt: Date.now(),
        blob,
      };

      await arrangerStorage.saveSampleBlob(record);
      engine.registerSampleBuffer(sampleId, recordedBuf);
      setBufferMap((prev) => {
        const next = new Map(prev);
        next.set(sampleId, recordedBuf);
        return next;
      });
      await refreshStorageMetadata();

      const armedTrack =
        projectRef.current.tracks.find((t) => t.recordArmed) ??
        projectRef.current.tracks.find((t) => t.id === focusedTrackId) ??
        projectRef.current.tracks[0];

      const clipId = `clip_mic_${Date.now()}`;
      commitProjectChange((prev) => ({
        ...prev,
        clips: [
          ...prev.clips,
          {
            id: clipId,
            trackId: armedTrack.id,
            sampleId,
            name: takeName,
            color: armedTrack.color,
            startTimeSec: micPunchStartSecRef.current,
            durationSec: Number(recordedBuf.duration.toFixed(4)),
            trimStartSec: 0,
            trimEndSec: Number(recordedBuf.duration.toFixed(4)),
            playbackRate: 1,
            gain: 1,
            fadeInSec: 0.015,
            fadeOutSec: 0.03,
            loopEnabled: false,
            reversed: false,
            muted: false,
          },
        ],
      }));
      setSelectedClipId(clipId);
      return;
    }

    try {
      const punchSec = engine.getPlayheadSec();
      micPunchStartSecRef.current = punchSec;
      const session = await startArrangerMicSession();
      micSessionRef.current = session;
      setIsMicRecording(true);

      // Start backing arrangement playback while recording overdub!
      if (!engine.isEnginePlaying()) {
        await engine.start(punchSec);
        setIsPlaying(true);
      }

      micPollRef.current = window.setInterval(() => {
        if (!micSessionRef.current) return;
        setMicLevel(micSessionRef.current.getLevel());
        setMicElapsedSec(micSessionRef.current.getElapsedSec());
      }, 60);
    } catch (err) {
      setModalAlert({
        title: 'Microphone Access Unavailable',
        message:
          err instanceof Error
            ? err.message
            : 'Please grant microphone permission in your browser.',
        variant: 'warning',
      });
    }
  }, [
    isMicRecording,
    arrangerStorage,
    engine,
    focusedTrackId,
    refreshStorageMetadata,
    commitProjectChange,
  ]);

  // Offline WAV / Stem Bounce Handlers
  const handleRunOfflineExport = useCallback(
    async (options: AudioExportOptions) => {
      if (projectRef.current.clips.length === 0) {
        setModalAlert({
          title: 'Nothing to Export',
          message:
            'Add or record at least one audio clip on the timeline before bouncing.',
          variant: 'info',
        });
        return;
      }
      setIsExporting(true);
      try {
        await engine.renderAndDownloadExport(options);
      } catch (err) {
        setModalAlert({
          title: 'Audio Export Error',
          message:
            err instanceof Error ? err.message : 'Failed to render arrangement.',
          variant: 'danger',
        });
      } finally {
        setIsExporting(false);
      }
    },
    [engine]
  );

  const handleExportStems = useCallback(async () => {
    setIsExporting(true);
    try {
      const count = await engine.exportAllTrackStemsWav();
      if (count === 0) {
        setModalAlert({
          title: 'No Audible Stems Found',
          message: 'Unmute at least one track containing clips to export stems.',
          variant: 'info',
        });
      }
    } finally {
      setIsExporting(false);
    }
  }, [engine]);

  const handleToggleLiveWavRecord = useCallback(() => {
    if (isLiveWavRecording && liveWavRecorderRef.current) {
      liveWavRecorderRef.current.stopAndExport('audio-arranger-live');
      liveWavRecorderRef.current = null;
      setIsLiveWavRecording(false);
      return;
    }
    const ctx = engine.ensureContext();
    const masterOut = engine.getMasterOutputNode();
    if (!masterOut) return;
    const rec = new LiveStereoWavRecorder(ctx, masterOut);
    rec.start();
    liveWavRecorderRef.current = rec;
    setIsLiveWavRecording(true);
  }, [isLiveWavRecording, engine]);

  const handleZoomFit = useCallback(() => {
    const endSec = Math.max(8, getArrangementEndSec(projectRef.current) + 2);
    const approxWidth = Math.max(360, window.innerWidth - 240);
    setPixelsPerSecond(
      Math.max(10, Math.min(320, Number((approxWidth / endSec).toFixed(1))))
    );
  }, []);

  // Scoped DAW Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopySelection();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        handleCutSelection();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePasteAtPlayhead();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (selectedClipId) {
          e.preventDefault();
          handleDuplicateClip(selectedClipId);
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (rangeSelection) {
          e.preventDefault();
          handleDeleteRange();
        } else if (selectedClipId) {
          e.preventDefault();
          handleDeleteClip(selectedClipId);
        }
      } else if (e.key === 'Escape') {
        setRangeSelection(null);
      } else if (e.code === 'KeyS' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.code === 'KeyL' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        commitProjectChange((p) => ({ ...p, loopEnabled: !p.loopEnabled }));
      } else if (e.code === 'Home' || e.code === 'KeyW') {
        e.preventDefault();
        engine.seek(0);
      } else if (e.code === 'Digit1') {
        setToolMode('select');
      } else if (e.code === 'Digit2') {
        setToolMode('range');
      } else if (e.code === 'Digit3') {
        setToolMode('split');
      } else if (e.code === 'Digit4') {
        setToolMode('automation');
      } else if (e.key === '=' || e.key === '+') {
        setPixelsPerSecond((p) => Math.min(800, Number((p * 1.25).toFixed(2))));
      } else if (e.key === '-') {
        setPixelsPerSecond((p) => Math.max(8, Number((p / 1.25).toFixed(2))));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleTogglePlay,
    handleUndo,
    handleRedo,
    handleCopySelection,
    handleCutSelection,
    handlePasteAtPlayhead,
    handleDeleteRange,
    rangeSelection,
    selectedClipId,
    handleDuplicateClip,
    handleDeleteClip,
    handleSplitAtPlayhead,
    commitProjectChange,
    engine,
  ]);

  const focusedTrack =
    project.tracks.find((t) => t.id === focusedTrackId) ?? project.tracks[0];
  const effectiveFocusedTrackId = focusedTrack?.id ?? '';
  const selectedClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) ?? null,
    [project.clips, selectedClipId]
  );

  return (
    <div className="inst-audio-arranger h-full w-full flex flex-col overflow-hidden select-none">
      {/* Hidden OS File Picker for 1-Click Import */}
      <input
        ref={hiddenFileInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.flac,.webm,.m4a"
        multiple
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportExternalFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* ====================================================================
          ZONE 1: TOP HUD TRANSPORT BAR (Matches Groovebox / Sampler Box 1:1)
          ==================================================================== */}
      <TransportBar
        project={project}
        isPlaying={isPlaying}
        isMicRecording={isMicRecording}
        micElapsedSec={micElapsedSec}
        micLevel={micLevel}
        isLiveWavRecording={isLiveWavRecording}
        toolMode={toolMode}
        hasSelection={Boolean(rangeSelection || selectedClipId)}
        hasClipboard={Boolean(clipboard && clipboard.items.length > 0)}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        getPlayheadSec={() => engine.getPlayheadSec()}
        getMasterAnalyser={() => engine.getMasterAnalyser()}
        onTogglePlay={handleTogglePlay}
        onReturnToZero={() => engine.seek(0)}
        onToggleMicRecord={() => void handleToggleMicRecord()}
        onPanic={() => {
          engine.panic();
          setIsPlaying(false);
        }}
        onToggleLoop={() =>
          commitProjectChange((p) => ({ ...p, loopEnabled: !p.loopEnabled }))
        }
        onToggleTimeDisplay={() =>
          updateProjectLive((p) => ({
            ...p,
            timeDisplay: p.timeDisplay === 'bars' ? 'seconds' : 'bars',
          }))
        }
        onBpmChange={(bpm) => commitProjectChange((p) => ({ ...p, bpm }))}
        onBeatsPerBarChange={(beatsPerBar) =>
          commitProjectChange((p) => ({ ...p, beatsPerBar }))
        }
        onSnapModeChange={(snapMode) =>
          updateProjectLive((p) => ({ ...p, snapMode }))
        }
        onToolModeChange={setToolMode}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onCutSelection={handleCutSelection}
        onCopySelection={handleCopySelection}
        onPasteAtPlayhead={handlePasteAtPlayhead}
        onZoomIn={() =>
          setPixelsPerSecond((p) => Math.min(800, Number((p * 1.3).toFixed(2))))
        }
        onZoomOut={() =>
          setPixelsPerSecond((p) => Math.max(8, Number((p / 1.3).toFixed(2))))
        }
        onZoomFit={handleZoomFit}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onMasterVolumeChange={(volume) =>
          updateProjectLive((p) => ({
            ...p,
            master: { ...p.master, volume },
          }))
        }
        onQuickExportWav={() =>
          void handleRunOfflineExport({
            format: 'wav',
            scope: 'arrangement',
            sampleRate: 48000,
            includeTailSec: 0.35,
          })
        }
        onOpenLibrary={() => setLibraryOpen(true)}
        onNewMultiTrack={() => {
          engine.stop(true);
          setIsPlaying(false);
          const next = createEmptyMultiTrackProject(project.bpm);
          commitProjectChange(() => next);
          setFocusedTrackId(next.tracks[0].id);
          setSelectedClipId(null);
        }}
        onNewSingleClipEditor={() => {
          engine.stop(true);
          setIsPlaying(false);
          const next = createSingleClipEditorProject(project.bpm);
          commitProjectChange(() => next);
          setFocusedTrackId(next.tracks[0].id);
          setSelectedClipId(null);
          setActiveTab('inspector');
        }}
        onLoadDemoSession={() => {
          engine.stop(true);
          setIsPlaying(false);
          const demo = createDemoArrangerProject();
          commitProjectChange(() => demo);
          setFocusedTrackId(demo.tracks[0].id);
          setSelectedClipId(demo.clips[0]?.id ?? null);
        }}
        onToggleLiveWavRecord={handleToggleLiveWavRecord}
        onToggleEco={() =>
          updateProjectLive((p) => ({ ...p, ecoMode: !p.ecoMode }))
        }
        onToggleSafeLock={() =>
          updateProjectLive((p) => ({
            ...p,
            safeLockEnabled: !p.safeLockEnabled,
          }))
        }
      />

      {/* Main Split Workspace Below HUD */}
      <div
        ref={workspaceRef}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        {/* ====================================================================
            ZONE 2: MULTI-TRACK TIMELINE, WAVEFORM CANVAS & AUTOMATION LINES
            ==================================================================== */}
        <div
          className={`w-full overflow-hidden ${
            isDraggingSplit ? '' : 'transition-all duration-200'
          }`}
          style={
            customDeckPct !== null
              ? { flexShrink: 0, height: `${100 - customDeckPct}%` }
              : deckSizeMode === 'collapsed'
                ? { flex: '1 1 0%', minHeight: 0 }
                : {
                    flexShrink: 0,
                    height:
                      deckSizeMode === 'expanded'
                        ? '28%'
                        : deckSizeMode === 'full-deck'
                          ? '0px'
                          : '54%',
                  }
          }
        >
          <TimelineWorkspace
            project={project}
            isPlaying={isPlaying}
            toolMode={toolMode}
            pixelsPerSecond={pixelsPerSecond}
            focusedTrackId={effectiveFocusedTrackId}
            selectedClipId={selectedClipId}
            rangeSelection={rangeSelection}
            bufferMap={bufferMap}
            getPlayheadSec={() => engine.getPlayheadSec()}
            getTrackPeakLevel={(tid) => engine.getTrackPeakLevel(tid)}
            onSetPixelsPerSecond={setPixelsPerSecond}
            onSelectTrack={setFocusedTrackId}
            onSelectClip={(cid, openInspector) => {
              setSelectedClipId(cid);
              if (openInspector && cid) {
                setActiveTab('inspector');
                if (deckSizeMode === 'collapsed' && customDeckPct === null) {
                  setDeckSizeMode('split');
                }
              }
            }}
            onChangeRangeSelection={setRangeSelection}
            onCutRange={handleCutSelection}
            onCopyRange={handleCopySelection}
            onDeleteRange={handleDeleteRange}
            onSeek={(sec) => engine.seek(sec)}
            onBeginGesture={pushUndoSnapshot}
            onUpdateProjectLive={updateProjectLive}
            onCommitProjectChange={commitProjectChange}
            onAddTrack={() => {
              const newTrk = createArrangerTrack(project.tracks.length);
              commitProjectChange((prev) => ({
                ...prev,
                tracks: [...prev.tracks, newTrk],
              }));
              setFocusedTrackId(newTrk.id);
            }}
            onDeleteTrack={(tid) => {
              commitProjectChange((prev) => ({
                ...prev,
                tracks: prev.tracks.filter((t) => t.id !== tid),
                clips: prev.clips.filter((c) => c.trackId !== tid),
              }));
            }}
            onDuplicateClip={handleDuplicateClip}
            onDeleteClip={handleDeleteClip}
            onSplitClipAtTime={handleSplitClipAtTime}
            onDropExternalFiles={(files, targetTrackId, dropSec) => {
              void handleImportExternalFiles(files, targetTrackId, dropSec);
            }}
            onDropSampleId={(sampleId, targetTrackId, dropSec) => {
              void placeSampleOnTimeline(sampleId, targetTrackId, dropSec);
            }}
          />
        </div>

        {/* ====================================================================
            ZONE 3: BOTTOM CONTEXTUAL DECK (TIMELINE / 62-38 / 28-72 / 100%)
            ==================================================================== */}
        <div
          className={`w-full flex flex-col bg-[#0B0D13] border-t border-white/10 overflow-hidden ${
            isDraggingSplit ? '' : 'transition-all duration-200'
          }`}
          style={
            customDeckPct !== null
              ? { flexShrink: 0, height: `${customDeckPct}%` }
              : deckSizeMode === 'full-deck'
                ? { flex: '1 1 0%', minHeight: 0 }
                : deckSizeMode === 'collapsed'
                  ? { flexShrink: 0, height: 'auto' }
                  : {
                      flexShrink: 0,
                      height: deckSizeMode === 'expanded' ? '72%' : '46%',
                    }
          }
        >
          {/* Deck Navigation Bar: Drag Grip + Focused Track + 4 Tabs + 4-Way Split Presets */}
          <div className="h-9 shrink-0 bg-[#12151E] border-b border-white/10 px-2 flex items-center justify-between gap-1.5 overflow-x-auto">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onPointerDown={handleSplitPointerDown}
                title="Drag vertically to resize Timeline / Deck split"
                className="h-7 px-1.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-gray-400 hover:text-white font-studio-mono text-[11px] leading-none cursor-row-resize touch-none shrink-0 flex items-center"
              >
                ⋮⋮
              </button>

              {focusedTrack && (
                <select
                  aria-label="Focused Track"
                  value={focusedTrack.id}
                  onChange={(e) => setFocusedTrackId(e.target.value)}
                  style={{
                    borderColor: focusedTrack.color,
                    color: focusedTrack.color,
                  }}
                  className="h-7 rounded-md bg-[#161A24] border px-2 font-studio-mono text-[10px] font-bold cursor-pointer shrink-0"
                >
                  {project.tracks.map((trk, idx) => (
                    <option
                      key={trk.id}
                      value={trk.id}
                      className="bg-[#12151E] text-white"
                    >
                      {idx + 1}. {trk.name}
                    </option>
                  ))}
                </select>
              )}

              {DECK_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (
                        deckSizeMode === 'collapsed' &&
                        customDeckPct === null
                      ) {
                        setDeckSizeMode('split');
                      }
                    }}
                    style={{
                      borderColor: active
                        ? (focusedTrack?.color ?? '#A855F7')
                        : 'transparent',
                    }}
                    className={`h-7 px-2.5 rounded-md font-studio-mono text-[10px] font-bold flex items-center gap-1 border transition-all cursor-pointer shrink-0 ${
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
            </div>

            {/* 4-Way Layout Ratio Selector (Matches Groovebox / Sampler Box) */}
            <div className="flex items-center gap-0.5 bg-black/50 p-0.5 rounded-md border border-white/15 shrink-0 font-studio-mono text-[9.5px]">
              {(
                [
                  { id: 'collapsed', label: 'ARR', title: 'Full Timeline Focus' },
                  { id: 'split', label: 'SPLIT', title: '62% Timeline / 38% Deck' },
                  { id: 'expanded', label: '72%', title: '72% Expanded Deck' },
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
                  className={`h-6 px-2 rounded font-bold cursor-pointer transition-all ${
                    customDeckPct === null && deckSizeMode === m.id
                      ? 'bg-purple-400 text-black shadow'
                      : 'text-gray-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Active Deck Tab Content */}
          {(customDeckPct !== null || deckSizeMode !== 'collapsed') && (
            <div className="flex-1 min-h-0 p-2 overflow-y-auto lg:overflow-hidden studio-thin-scroll">
              {activeTab === 'inspector' && (
                <ClipInspectorTab
                  project={project}
                  selectedClip={selectedClip}
                  audioBuffer={
                    selectedClip
                      ? bufferMap.get(selectedClip.sampleId)
                      : undefined
                  }
                  onBeginGesture={pushUndoSnapshot}
                  onUpdateClipLive={(clipId, updater) =>
                    updateProjectLive((prev) => ({
                      ...prev,
                      clips: prev.clips.map((c) =>
                        c.id === clipId ? updater(c) : c
                      ),
                    }))
                  }
                  onCommitClipChange={(clipId, updater) =>
                    commitProjectChange((prev) => ({
                      ...prev,
                      clips: prev.clips.map((c) =>
                        c.id === clipId ? updater(c) : c
                      ),
                    }))
                  }
                  onSplitAtPlayhead={handleSplitAtPlayhead}
                  onDuplicateClip={handleDuplicateClip}
                  onDeleteClip={handleDeleteClip}
                  onExportSelectedClipWav={(clipId) =>
                    void handleRunOfflineExport({
                      format: 'wav',
                      scope: 'selectedClip',
                      selectedClipId: clipId,
                      sampleRate: 48000,
                      includeTailSec: 0.1,
                    })
                  }
                  onPromptImportAudio={() =>
                    hiddenFileInputRef.current?.click()
                  }
                  onSelectFirstClip={() =>
                    setSelectedClipId(project.clips[0]?.id ?? null)
                  }
                />
              )}

              {activeTab === 'mixer' && (
                <MixerFxTab
                  project={project}
                  focusedTrackId={effectiveFocusedTrackId}
                  isPlaying={isPlaying}
                  getTrackPeakLevel={(tid) => engine.getTrackPeakLevel(tid)}
                  onSelectTrack={setFocusedTrackId}
                  onBeginGesture={pushUndoSnapshot}
                  onUpdateTrackLive={(trackId, updater) =>
                    updateProjectLive((prev) => ({
                      ...prev,
                      tracks: prev.tracks.map((t) =>
                        t.id === trackId ? updater(t) : t
                      ),
                    }))
                  }
                  onUpdateMasterLive={(updater) =>
                    updateProjectLive((prev) => ({
                      ...prev,
                      master: updater(prev.master),
                    }))
                  }
                />
              )}

              {activeTab === 'media' && (
                <MediaBrowserTab
                  sharedSamples={sharedSamples}
                  arrangerStems={arrangerStems}
                  onAuditionSample={(sid) => void engine.auditionSample(sid)}
                  onInsertSampleAtPlayhead={(sid, onNewTrack) => {
                    const snapPos = snapTimelineSec(
                      engine.getPlayheadSec(),
                      project.snapMode,
                      project.bpm,
                      project.beatsPerBar,
                      false
                    );
                    void placeSampleOnTimeline(
                      sid,
                      onNewTrack ? null : focusedTrackId,
                      snapPos
                    );
                  }}
                  onImportAudioFiles={(files) =>
                    void handleImportExternalFiles(files)
                  }
                  onDeleteArrangerStem={(sid) => {
                    void (async () => {
                      await arrangerStorage.deleteSampleBlob(sid);
                      await refreshStorageMetadata();
                    })();
                  }}
                />
              )}

              {activeTab === 'export' && (
                <ExportBounceTab
                  project={project}
                  selectedClip={selectedClip}
                  isExporting={isExporting}
                  isLiveWavRecording={isLiveWavRecording}
                  onRunOfflineExport={(opts) =>
                    void handleRunOfflineExport(opts)
                  }
                  onExportStems={() => void handleExportStems()}
                  onToggleLiveWavRecord={handleToggleLiveWavRecord}
                  onExportProjectJson={() =>
                    arrangerStorage.exportPatchToJsonFile(
                      `audio-arranger-${project.name.toLowerCase().replace(/\s+/g, '-')}.json`,
                      project,
                      project.name
                    )
                  }
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Project & Media Library Drawer */}
      <ArrangerLibraryDrawer
        open={libraryOpen}
        project={project}
        savedProjects={savedProjects}
        sharedSamples={sharedSamples}
        arrangerStems={arrangerStems}
        storageMetrics={storageMetrics}
        onClose={() => setLibraryOpen(false)}
        onRenameProject={(name) => updateProjectLive((p) => ({ ...p, name }))}
        onSaveProject={(asCopy = false) => {
          void (async () => {
            const id = asCopy ? `aa_${Date.now()}` : project.id;
            const saved = { ...project, id, updatedAt: Date.now() };
            setProject(saved);
            await arrangerStorage.savePatch(
              id,
              `${saved.name} (${saved.bpm} BPM)`,
              saved
            );
            await refreshStorageMetadata();
          })();
        }}
        onLoadSavedProject={(rec) => {
          engine.stop(true);
          setIsPlaying(false);
          commitProjectChange(() => rec.payload);
          setFocusedTrackId(rec.payload.tracks[0]?.id ?? '');
          setSelectedClipId(rec.payload.clips[0]?.id ?? null);
        }}
        onDeleteSavedProject={(id) => {
          void (async () => {
            await arrangerStorage.deletePatch(id);
            await refreshStorageMetadata();
          })();
        }}
        onLoadDemoSession={() => {
          engine.stop(true);
          setIsPlaying(false);
          const demo = createDemoArrangerProject();
          commitProjectChange(() => demo);
          setFocusedTrackId(demo.tracks[0].id);
          setSelectedClipId(demo.clips[0]?.id ?? null);
        }}
        onLoadStarterProject={(starterId) => {
          engine.stop(true);
          setIsPlaying(false);
          const starter = getStarterProjectById(starterId);
          commitProjectChange(() => starter);
          setFocusedTrackId(starter.tracks[0]?.id ?? '');
          setSelectedClipId(starter.clips[0]?.id ?? null);
        }}
        onNewMultiTrack={() => {
          engine.stop(true);
          setIsPlaying(false);
          const next = createEmptyMultiTrackProject(project.bpm);
          commitProjectChange(() => next);
          setFocusedTrackId(next.tracks[0].id);
          setSelectedClipId(null);
        }}
        onNewSingleClipEditor={() => {
          engine.stop(true);
          setIsPlaying(false);
          const next = createSingleClipEditorProject(project.bpm);
          commitProjectChange(() => next);
          setFocusedTrackId(next.tracks[0].id);
          setSelectedClipId(null);
        }}
        onExportProjectJson={() =>
          arrangerStorage.exportPatchToJsonFile(
            `audio-arranger-${project.name.toLowerCase().replace(/\s+/g, '-')}.json`,
            project,
            project.name
          )
        }
        onImportProjectJson={(file) => {
          void (async () => {
            try {
              const env = await arrangerStorage.importPatchFromFile(file);
              engine.stop(true);
              setIsPlaying(false);
              commitProjectChange(() => env.data);
              setFocusedTrackId(env.data.tracks[0]?.id ?? '');
              setSelectedClipId(env.data.clips[0]?.id ?? null);
              setLibraryOpen(false);
            } catch (err) {
              setModalAlert({
                title:
                  err instanceof IncompatiblePatchError
                    ? 'Incompatible Instrument File'
                    : 'Project Import Error',
                message:
                  err instanceof Error
                    ? err.message
                    : 'Failed to import project file.',
                variant: 'danger',
              });
            }
          })();
        }}
        onImportAudioFiles={(files) => void handleImportExternalFiles(files)}
        onAuditionSample={(sid) => void engine.auditionSample(sid)}
        onInsertSampleAtPlayhead={(sid, onNewTrack) => {
          const pos = snapTimelineSec(
            engine.getPlayheadSec(),
            project.snapMode,
            project.bpm,
            project.beatsPerBar,
            false
          );
          void placeSampleOnTimeline(sid, onNewTrack ? null : focusedTrackId, pos);
        }}
        onCleanUnusedStems={() => {
          void (async () => {
            const purged = await arrangerStorage.cleanUnusedSampleBlobs(
              extractArrangerSampleIds(project)
            );
            await refreshStorageMetadata();
            setModalAlert({
              title: 'Arranger Storage Cleanup Complete',
              message:
                purged > 0
                  ? `Purged ${purged} unreferenced stem/audio blob(s) from IndexedDB.`
                  : 'All stored arranger stems are actively referenced—0 unused blobs found.',
              variant: 'info',
            });
          })();
        }}
      />

      {/* Alert / Toast Modal */}
      <ConfirmModal
        open={modalAlert !== null}
        title={modalAlert?.title ?? ''}
        message={modalAlert?.message ?? ''}
        confirmLabel="OK"
        variant={modalAlert?.variant ?? 'info'}
        alertOnly
        accentColor="#A855F7"
        onConfirm={() => setModalAlert(null)}
      />
    </div>
  );
};
