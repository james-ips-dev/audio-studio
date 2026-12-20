import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSampleInstrumentStorage } from '../../../core/sampleStorage';
import type { InstrumentHandle } from '../../../core/types';
import { DEMO_LOOP_SPECS, renderDemoLoop } from '../audio/demoLoopsGenerator';
import { MixerEngine } from '../audio/MixerEngine';
import { analyzeAudioBlob, computeBlobHash } from '../audio/waveformUtils';
import {
  type DeckId,
  type DeckState,
  type DjAutosavePayload,
  type DjTrackRecord,
  type MixerPrefs,
  type MixerTelemetry,
  type TrackMetaOverride,
  clamp,
  createDefaultDeckState,
  createDefaultLoopState,
  createDefaultMixerPrefs,
} from '../types';

const AUTOSAVE_DEBOUNCE_MS = 1200;
const ACCEPTED_EXT_RE = /\.(mp3|wav|m4a|flac|ogg|aac)$/i;

const EMPTY_TELEMETRY: MixerTelemetry = {
  A: { currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1, vuLevel: 0 },
  B: { currentTime: 0, duration: 0, isPlaying: false, playbackRate: 1, vuLevel: 0 },
  masterVu: 0,
};

function parseFilenameToMeta(filename: string): { title: string; artist: string } {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim();
  const dashIdx = base.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < base.length - 3) {
    return {
      artist: base.slice(0, dashIdx).trim(),
      title: base.slice(dashIdx + 3).trim(),
    };
  }
  return {
    title: base || 'Untitled Track',
    artist: 'Local Import',
  };
}

function buildInitialDemoRecords(): DjTrackRecord[] {
  return DEMO_LOOP_SPECS.map((spec, idx) => ({
    id: spec.id,
    title: spec.title,
    artist: spec.artist,
    source: 'demo',
    mimeType: 'audio/wav',
    durationSec: (spec.bars * 4 * 60) / spec.bpm,
    bpm: spec.bpm,
    beatOffsetSec: 0,
    overviewPeaks: [],
    detailPeaks: [],
    hotCues: [null, null, null, null],
    createdAt: 1000 + idx,
    sizeBytes: 0,
    demoId: spec.id,
    isAnalyzed: false,
  }));
}

export interface UseDjMixerResult {
  tracks: DjTrackRecord[];
  deckA: DeckState;
  deckB: DeckState;
  prefs: MixerPrefs;
  importingCount: number;
  errorBanner: string | null;
  clearError: () => void;
  getTelemetry: () => MixerTelemetry;
  loadTrackToDeck: (trackId: string, deckId: DeckId) => Promise<void>;
  togglePlay: (deckId: DeckId) => Promise<void>;
  cueDeck: (deckId: DeckId) => void;
  syncDeck: (deckId: DeckId) => void;
  setDeckParam: <K extends keyof DeckState>(
    deckId: DeckId,
    key: K,
    value: DeckState[K]
  ) => void;
  setPrefs: <K extends keyof MixerPrefs>(key: K, value: MixerPrefs[K]) => void;
  resetCrossfader: () => void;
  seekDeck: (deckId: DeckId, timeSec: number) => void;
  nudgeDeck: (deckId: DeckId, multiplier: number) => void;
  triggerHotCue: (deckId: DeckId, slotIndex: number) => void;
  clearHotCue: (deckId: DeckId, slotIndex: number) => void;
  toggleBeatLoop: (deckId: DeckId, beats: number) => void;
  exitLoop: (deckId: DeckId) => void;
  adjustDeckBpm: (deckId: DeckId, delta: number) => void;
  importFiles: (files: FileList | File[]) => Promise<void>;
  deleteUserTrack: (trackId: string) => Promise<void>;
  panic: () => void;
}

export function useDjMixer(
  registerHandle: (handle: InstrumentHandle) => void,
  storageNamespace: string
): UseDjMixerResult {
  const storage = useMemo(
    () =>
      createSampleInstrumentStorage<DjAutosavePayload, unknown>(
        storageNamespace,
        'dj-mixer',
        'v1.0'
      ),
    [storageNamespace]
  );

  const [tracks, setTracks] = useState<DjTrackRecord[]>(() =>
    buildInitialDemoRecords()
  );
  const [deckA, setDeckA] = useState<DeckState>(() => createDefaultDeckState());
  const [deckB, setDeckB] = useState<DeckState>(() => createDefaultDeckState());
  const [prefs, setPrefsState] = useState<MixerPrefs>(() =>
    createDefaultMixerPrefs()
  );
  const [importingCount, setImportingCount] = useState<number>(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [booted, setBooted] = useState<boolean>(false);

  const engineRef = useRef<MixerEngine | null>(null);
  const objectUrlsRef = useRef<Map<string, string>>(new Map());
  const tracksRef = useRef<DjTrackRecord[]>(tracks);
  const deckARef = useRef<DeckState>(deckA);
  const deckBRef = useRef<DeckState>(deckB);
  const prefsRef = useRef<MixerPrefs>(prefs);
  const metaOverridesRef = useRef<Record<string, TrackMetaOverride>>({});
  const autosaveTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);
  const loadSeqRef = useRef<Record<DeckId, number>>({ A: 0, B: 0 });

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);
  useEffect(() => {
    deckARef.current = deckA;
  }, [deckA]);
  useEffect(() => {
    deckBRef.current = deckB;
  }, [deckB]);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  const buildAutosavePayload = useCallback((): DjAutosavePayload => {
    const overrides: Record<string, TrackMetaOverride> = {
      ...metaOverridesRef.current,
    };
    for (const tr of tracksRef.current) {
      overrides[tr.id] = {
        bpm: tr.bpm,
        beatOffsetSec: tr.beatOffsetSec,
        hotCues: [...tr.hotCues],
      };
    }
    return {
      prefs: prefsRef.current,
      crateOrder: tracksRef.current.map((t) => t.id),
      trackMetaOverrides: overrides,
      loadedDeckA: deckARef.current.trackId,
      loadedDeckB: deckBRef.current.trackId,
    };
  }, []);

  const flushAutosave = useCallback(async () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    try {
      await storage.saveAutosave(buildAutosavePayload(), 'last_session');
    } catch {
      // Ignore transient storage errors
    }
  }, [storage, buildAutosavePayload]);

  const scheduleAutosave = useCallback(() => {
    if (!booted) return;
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void storage.saveAutosave(buildAutosavePayload(), 'last_session');
    }, AUTOSAVE_DEBOUNCE_MS);
  }, [booted, storage, buildAutosavePayload]);

  const ensureBlobUrlForTrack = useCallback(
    async (
      track: DjTrackRecord
    ): Promise<{ url: string; updatedTrack: DjTrackRecord } | null> => {
      const existingUrl = objectUrlsRef.current.get(track.id);
      if (existingUrl && track.detailPeaks.length > 0 && track.isAnalyzed) {
        return { url: existingUrl, updatedTrack: track };
      }

      if (track.source === 'demo' && track.demoId) {
        const rendered = await renderDemoLoop(track.demoId);
        let url = objectUrlsRef.current.get(track.id);
        if (!url) {
          url = URL.createObjectURL(rendered.blob);
          objectUrlsRef.current.set(track.id, url);
        }
        const override = metaOverridesRef.current[track.id];
        const updatedTrack: DjTrackRecord = {
          ...track,
          durationSec: rendered.durationSec,
          overviewPeaks: rendered.overviewPeaks,
          detailPeaks: rendered.detailPeaks,
          sizeBytes: rendered.blob.size,
          bpm: override?.bpm ?? track.bpm,
          beatOffsetSec: override?.beatOffsetSec ?? track.beatOffsetSec,
          hotCues: override?.hotCues ?? track.hotCues,
          isAnalyzed: true,
        };
        if (mountedRef.current) {
          setTracks((prev) =>
            prev.map((item) => (item.id === track.id ? updatedTrack : item))
          );
        }
        return { url, updatedTrack };
      }

      // User track: fetch blob from IndexedDB
      const stored = await storage.getSampleBlob(track.id);
      if (!stored) return null;

      let url = existingUrl;
      if (!url) {
        url = URL.createObjectURL(stored.blob);
        objectUrlsRef.current.set(track.id, url);
      }

      if (track.detailPeaks.length === 0 || !track.isAnalyzed) {
        const override = metaOverridesRef.current[track.id];
        const analyzed = await analyzeAudioBlob(stored.blob, override?.bpm);
        const updatedTrack: DjTrackRecord = {
          ...track,
          durationSec: analyzed.durationSec,
          bpm: override?.bpm ?? analyzed.bpm,
          beatOffsetSec: override?.beatOffsetSec ?? analyzed.beatOffsetSec,
          overviewPeaks: analyzed.overviewPeaks,
          detailPeaks: analyzed.detailPeaks,
          hotCues: override?.hotCues ?? track.hotCues,
          isAnalyzed: true,
        };
        if (mountedRef.current) {
          setTracks((prev) =>
            prev.map((item) => (item.id === track.id ? updatedTrack : item))
          );
        }
        return { url, updatedTrack };
      }

      return { url, updatedTrack: track };
    },
    [storage]
  );

  const loadTrackToDeck = useCallback(
    async (trackId: string, deckId: DeckId) => {
      const target = tracksRef.current.find((t) => t.id === trackId);
      if (!target) return;

      const seq = ++loadSeqRef.current[deckId];
      const setDeck = deckId === 'A' ? setDeckA : setDeckB;

      setDeck((prev) => ({
        ...prev,
        isLoading: true,
        isPlaying: false,
        loop: createDefaultLoopState(),
        syncLocked: false,
      }));

      try {
        const prepared = await ensureBlobUrlForTrack(target);
        if (!mountedRef.current || loadSeqRef.current[deckId] !== seq) return;
        if (!prepared) {
          setDeck((prev) => ({ ...prev, isLoading: false }));
          setErrorBanner('Could not load audio data for this track.');
          return;
        }

        const engine = engineRef.current;
        const repeatTrack =
          deckId === 'A' ? deckARef.current.repeatTrack : deckBRef.current.repeatTrack;
        engine?.getDeck(deckId).loadSource(prepared.url, repeatTrack);

        setDeck((prev) => ({
          ...prev,
          trackId: prepared.updatedTrack.id,
          isLoading: false,
          isPlaying: false,
          playbackRate: 1,
          mainCueSec: 0,
          loop: createDefaultLoopState(),
          syncLocked: false,
        }));
      } catch (err) {
        if (!mountedRef.current || loadSeqRef.current[deckId] !== seq) return;
        setDeck((prev) => ({ ...prev, isLoading: false }));
        setErrorBanner(
          err instanceof Error ? err.message : 'Failed to load track.'
        );
      }
    },
    [ensureBlobUrlForTrack]
  );

  // Sync React state -> MixerEngine whenever deck/prefs change
  useEffect(() => {
    engineRef.current?.syncState(deckA, deckB, prefs);
  }, [deckA, deckB, prefs]);

  // Debounced autosave on state changes after boot
  useEffect(() => {
    if (!booted) return;
    scheduleAutosave();
  }, [booted, prefs, deckA.trackId, deckB.trackId, tracks, scheduleAutosave]);

  // Mount lifecycle: instantiate MixerEngine, register Host handle, hydrate crate
  useEffect(() => {
    let effectActive = true;
    mountedRef.current = true;
    const engine = new MixerEngine({
      onPlaybackChange: (deckId, isPlaying) => {
        if (!mountedRef.current) return;
        const setDeck = deckId === 'A' ? setDeckA : setDeckB;
        setDeck((prev) => (prev.isPlaying === isPlaying ? prev : { ...prev, isPlaying }));
      },
      onEnded: (deckId) => {
        if (!mountedRef.current) return;
        const setDeck = deckId === 'A' ? setDeckA : setDeckB;
        setDeck((prev) => ({ ...prev, isPlaying: false }));
      },
      onLoadedMetadata: (deckId, durationSec) => {
        if (!mountedRef.current) return;
        const loadedId =
          deckId === 'A' ? deckARef.current.trackId : deckBRef.current.trackId;
        if (!loadedId) return;
        setTracks((prev) =>
          prev.map((tr) =>
            tr.id === loadedId && Math.abs(tr.durationSec - durationSec) > 0.2
              ? { ...tr, durationSec }
              : tr
          )
        );
      },
    });
    engineRef.current = engine;
    engine.syncState(deckARef.current, deckBRef.current, prefsRef.current);

    const revokeAllUrls = () => {
      for (const url of objectUrlsRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current.clear();
    };

    const cleanupAll = async () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      try {
        await storage.saveAutosave(buildAutosavePayload(), 'last_session');
      } catch {
        // Ignore
      }
      await engine.dispose();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
      // Only revoke shared Object URLs if no newer mount has replaced this one
      if (!mountedRef.current) {
        revokeAllUrls();
      }
    };

    registerHandle({
      suspendAndCleanup: cleanupAll,
      isAudioActive: () => engineRef.current?.isAudioActive() ?? false,
      panic: () => {
        engineRef.current?.panic();
        setDeckA((prev) => ({ ...prev, isPlaying: false, loop: createDefaultLoopState() }));
        setDeckB((prev) => ({ ...prev, isPlaying: false, loop: createDefaultLoopState() }));
      },
    });

    const idleTimers: number[] = [];

    const hydrate = async () => {
      let saved: DjAutosavePayload | null = null;
      let storedBlobs: Awaited<ReturnType<typeof storage.listSampleBlobs>> = [];
      try {
        [saved, storedBlobs] = await Promise.all([
          storage.loadAutosave<DjAutosavePayload>('last_session'),
          storage.listSampleBlobs(),
        ]);
      } catch {
        // Continue with defaults if IndexedDB unavailable
      }
      if (!effectActive || !mountedRef.current) return;

      if (saved?.trackMetaOverrides) {
        metaOverridesRef.current = { ...saved.trackMetaOverrides };
      }

      if (saved?.prefs) {
        setPrefsState((prev) => ({ ...prev, ...saved.prefs }));
      }

      const demoRecords = buildInitialDemoRecords().map((demo) => {
        const ov = metaOverridesRef.current[demo.id];
        if (!ov) return demo;
        return {
          ...demo,
          bpm: ov.bpm ?? demo.bpm,
          beatOffsetSec: ov.beatOffsetSec ?? demo.beatOffsetSec,
          hotCues: ov.hotCues ?? demo.hotCues,
        };
      });

      const userRecords: DjTrackRecord[] = storedBlobs
        .filter((rec) => !rec.isFactory)
        .map((rec) => {
          const ov = metaOverridesRef.current[rec.sampleId];
          const meta = parseFilenameToMeta(rec.name);
          return {
            id: rec.sampleId,
            title: meta.title,
            artist: meta.artist,
            source: 'user',
            mimeType: rec.mimeType || 'audio/mpeg',
            durationSec: rec.durationSec || 0,
            bpm: ov?.bpm ?? 120,
            beatOffsetSec: ov?.beatOffsetSec ?? 0,
            overviewPeaks: rec.peaks ?? [],
            detailPeaks: [],
            hotCues: ov?.hotCues ?? [null, null, null, null],
            createdAt: rec.createdAt,
            sizeBytes: rec.sizeBytes || rec.blob.size,
            isAnalyzed: false,
          };
        });

      const combinedMap = new Map<string, DjTrackRecord>();
      for (const tr of [...userRecords, ...demoRecords]) {
        combinedMap.set(tr.id, tr);
      }

      const ordered: DjTrackRecord[] = [];
      if (saved?.crateOrder) {
        for (const id of saved.crateOrder) {
          const found = combinedMap.get(id);
          if (found) {
            ordered.push(found);
            combinedMap.delete(id);
          }
        }
      }
      for (const rem of combinedMap.values()) {
        ordered.push(rem);
      }

      tracksRef.current = ordered;
      setTracks(ordered);
      setBooted(true);

      // Load saved decks or default to Classic Electro Break (128) & Acid Breakbeat (130)
      const initialA =
        (saved?.loadedDeckA && ordered.some((t) => t.id === saved.loadedDeckA)
          ? saved.loadedDeckA
          : null) ?? 'demo-classic-electro';
      const initialB =
        (saved?.loadedDeckB && ordered.some((t) => t.id === saved.loadedDeckB)
          ? saved.loadedDeckB
          : null) ?? 'demo-acid-breakbeat';

      await Promise.all([
        loadTrackToDeck(initialA, 'A'),
        loadTrackToDeck(initialB, 'B'),
      ]);

      // Pre-render the remaining 4 demo loops in the background with staggered yields
      const remainingDemos = DEMO_LOOP_SPECS.map((s) => s.id).filter(
        (id) => id !== initialA && id !== initialB
      );
      remainingDemos.forEach((demoId, idx) => {
        const timerId = window.setTimeout(() => {
          if (!effectActive || !mountedRef.current) return;
          const rec = tracksRef.current.find((t) => t.id === demoId);
          if (rec && !rec.isAnalyzed) {
            void ensureBlobUrlForTrack(rec);
          }
        }, 180 + idx * 160);
        idleTimers.push(timerId);
      });
    };

    void hydrate();

    return () => {
      effectActive = false;
      mountedRef.current = false;
      for (const tId of idleTimers) window.clearTimeout(tId);
      void cleanupAll();
    };
  }, [registerHandle, storage, buildAutosavePayload, loadTrackToDeck, ensureBlobUrlForTrack]);

  const togglePlay = useCallback(async (deckId: DeckId) => {
    const engine = engineRef.current;
    if (!engine) return;
    const deck = deckId === 'A' ? deckARef.current : deckBRef.current;
    if (!deck.trackId) return;

    if (engine.getDeck(deckId).isPlaying()) {
      engine.pauseDeck(deckId);
    } else {
      const ok = await engine.playDeck(deckId);
      if (!ok && mountedRef.current) {
        setErrorBanner('Audio playback could not start. Tap Play again to unlock audio.');
      }
    }
  }, []);

  const cueDeck = useCallback((deckId: DeckId) => {
    const engine = engineRef.current;
    if (!engine) return;
    const deck = deckId === 'A' ? deckARef.current : deckBRef.current;
    const setDeck = deckId === 'A' ? setDeckA : setDeckB;
    if (!deck.trackId) return;

    const deckEngine = engine.getDeck(deckId);
    if (deckEngine.isPlaying()) {
      deckEngine.pause();
      deckEngine.seek(deck.mainCueSec);
      setDeck((prev) => ({ ...prev, isPlaying: false }));
    } else {
      const nowTime = deckEngine.getCurrentTime();
      if (Math.abs(nowTime - deck.mainCueSec) > 0.08) {
        setDeck((prev) => ({ ...prev, mainCueSec: nowTime }));
      } else {
        deckEngine.seek(deck.mainCueSec);
      }
    }
  }, []);

  const syncDeck = useCallback((targetId: DeckId) => {
    const engine = engineRef.current;
    if (!engine) return;
    const otherId: DeckId = targetId === 'A' ? 'B' : 'A';
    const targetDeck = targetId === 'A' ? deckARef.current : deckBRef.current;
    const otherDeck = otherId === 'A' ? deckARef.current : deckBRef.current;
    const setTarget = targetId === 'A' ? setDeckA : setDeckB;

    const targetTrack = tracksRef.current.find((t) => t.id === targetDeck.trackId);
    const otherTrack = tracksRef.current.find((t) => t.id === otherDeck.trackId);
    if (!targetTrack || !otherTrack) return;

    const newRate = engine.computeSyncTargetRate(
      targetId,
      targetTrack.bpm,
      otherTrack.bpm,
      targetTrack.beatOffsetSec,
      otherTrack.beatOffsetSec,
      true
    );

    setTarget((prev) => ({ ...prev, playbackRate: newRate, syncLocked: true }));
  }, []);

  const setDeckParam = useCallback(
    <K extends keyof DeckState>(deckId: DeckId, key: K, value: DeckState[K]) => {
      const setDeck = deckId === 'A' ? setDeckA : setDeckB;
      setDeck((prev) => ({
        ...prev,
        [key]: value,
        ...(key === 'playbackRate' ? { syncLocked: false } : {}),
      }));
    },
    []
  );

  const setPrefs = useCallback(
    <K extends keyof MixerPrefs>(key: K, value: MixerPrefs[K]) => {
      setPrefsState((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const resetCrossfader = useCallback(() => {
    setPrefsState((prev) => ({ ...prev, crossfader: 0 }));
  }, []);

  const seekDeck = useCallback((deckId: DeckId, timeSec: number) => {
    engineRef.current?.seekDeck(deckId, timeSec);
  }, []);

  const nudgeDeck = useCallback((deckId: DeckId, multiplier: number) => {
    engineRef.current?.getDeck(deckId).setTempNudge(multiplier);
  }, []);

  const triggerHotCue = useCallback((deckId: DeckId, slotIndex: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const deck = deckId === 'A' ? deckARef.current : deckBRef.current;
    if (!deck.trackId) return;

    const track = tracksRef.current.find((t) => t.id === deck.trackId);
    if (!track) return;

    const existing = track.hotCues[slotIndex] ?? null;
    if (existing === null) {
      const nowTime = engine.getDeck(deckId).getCurrentTime();
      const nextCues = [...track.hotCues];
      nextCues[slotIndex] = Number(nowTime.toFixed(3));
      setTracks((prev) =>
        prev.map((tr) => (tr.id === track.id ? { ...tr, hotCues: nextCues } : tr))
      );
      metaOverridesRef.current[track.id] = {
        ...metaOverridesRef.current[track.id],
        hotCues: nextCues,
      };
    } else {
      engine.seekDeck(deckId, existing);
    }
  }, []);

  const clearHotCue = useCallback((deckId: DeckId, slotIndex: number) => {
    const deck = deckId === 'A' ? deckARef.current : deckBRef.current;
    if (!deck.trackId) return;
    const track = tracksRef.current.find((t) => t.id === deck.trackId);
    if (!track) return;
    const nextCues = [...track.hotCues];
    nextCues[slotIndex] = null;
    setTracks((prev) =>
      prev.map((tr) => (tr.id === track.id ? { ...tr, hotCues: nextCues } : tr))
    );
    metaOverridesRef.current[track.id] = {
      ...metaOverridesRef.current[track.id],
      hotCues: nextCues,
    };
  }, []);

  const toggleBeatLoop = useCallback((deckId: DeckId, beats: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const deck = deckId === 'A' ? deckARef.current : deckBRef.current;
    const setDeck = deckId === 'A' ? setDeckA : setDeckB;
    const track = tracksRef.current.find((t) => t.id === deck.trackId);
    if (!track) return;

    if (deck.loop.active && deck.loop.beats === beats) {
      const nextLoop = createDefaultLoopState();
      engine.getDeck(deckId).setLoop(nextLoop);
      setDeck((prev) => ({ ...prev, loop: nextLoop }));
      return;
    }

    const startSec = engine.getDeck(deckId).getCurrentTime();
    const beatSec = 60 / Math.max(40, track.bpm);
    const maxDur = engine.getDeck(deckId).getDuration() || track.durationSec;
    const endSec = Math.min(maxDur, startSec + beats * beatSec);
    if (endSec <= startSec + 0.05) return;

    const nextLoop = {
      active: true,
      beats,
      startSec,
      endSec,
    };
    engine.getDeck(deckId).setLoop(nextLoop);
    setDeck((prev) => ({ ...prev, loop: nextLoop }));
  }, []);

  const exitLoop = useCallback((deckId: DeckId) => {
    const nextLoop = createDefaultLoopState();
    engineRef.current?.getDeck(deckId).setLoop(nextLoop);
    const setDeck = deckId === 'A' ? setDeckA : setDeckB;
    setDeck((prev) => ({ ...prev, loop: nextLoop }));
  }, []);

  const adjustDeckBpm = useCallback((deckId: DeckId, delta: number) => {
    const deck = deckId === 'A' ? deckARef.current : deckBRef.current;
    if (!deck.trackId) return;
    setTracks((prev) =>
      prev.map((tr) => {
        if (tr.id !== deck.trackId) return tr;
        const nextBpm = Number(clamp(tr.bpm + delta, 50, 200).toFixed(1));
        metaOverridesRef.current[tr.id] = {
          ...metaOverridesRef.current[tr.id],
          bpm: nextBpm,
        };
        return { ...tr, bpm: nextBpm };
      })
    );
  }, []);

  const importFiles = useCallback(
    async (files: FileList | File[]) => {
      const arr = Array.from(files).filter(
        (file) =>
          ACCEPTED_EXT_RE.test(file.name) ||
          (file.type && file.type.startsWith('audio/'))
      );
      if (arr.length === 0) {
        setErrorBanner('Please select .mp3, .wav, .m4a, or .flac audio files.');
        return;
      }

      setImportingCount((c) => c + arr.length);
      setErrorBanner(null);

      for (const file of arr) {
        try {
          const sampleId = await computeBlobHash(file);
          const already = tracksRef.current.find((t) => t.id === sampleId);
          if (already) continue;

          const analyzed = await analyzeAudioBlob(file);
          const meta = parseFilenameToMeta(file.name);

          await storage.saveSampleBlob({
            sampleId,
            name: file.name,
            mimeType: file.type || 'audio/mpeg',
            sampleRate: 44100,
            channels: 2,
            durationSec: analyzed.durationSec,
            sizeBytes: file.size,
            tags: ['dj-mixer', 'user'],
            isFactory: false,
            peaks: analyzed.overviewPeaks,
            createdAt: Date.now(),
            blob: file,
          });

          const url = URL.createObjectURL(file);
          objectUrlsRef.current.set(sampleId, url);

          const newRecord: DjTrackRecord = {
            id: sampleId,
            title: meta.title,
            artist: meta.artist,
            source: 'user',
            mimeType: file.type || 'audio/mpeg',
            durationSec: analyzed.durationSec,
            bpm: analyzed.bpm,
            beatOffsetSec: analyzed.beatOffsetSec,
            overviewPeaks: analyzed.overviewPeaks,
            detailPeaks: analyzed.detailPeaks,
            hotCues: [null, null, null, null],
            createdAt: Date.now(),
            sizeBytes: file.size,
            isAnalyzed: true,
          };

          metaOverridesRef.current[sampleId] = {
            bpm: analyzed.bpm,
            beatOffsetSec: analyzed.beatOffsetSec,
            hotCues: [null, null, null, null],
          };

          if (mountedRef.current) {
            setTracks((prev) => [newRecord, ...prev]);
          }
        } catch (err) {
          if (mountedRef.current) {
            setErrorBanner(
              `Failed to import "${file.name}": ${
                err instanceof Error ? err.message : 'Decode error'
              }`
            );
          }
        } finally {
          if (mountedRef.current) {
            setImportingCount((c) => Math.max(0, c - 1));
          }
        }
      }

      void flushAutosave();
    },
    [storage, flushAutosave]
  );

  const deleteUserTrack = useCallback(
    async (trackId: string) => {
      const target = tracksRef.current.find((t) => t.id === trackId);
      if (!target || target.source !== 'user') return;

      if (deckARef.current.trackId === trackId) {
        engineRef.current?.getDeck('A').clearSource();
        setDeckA((prev) => ({
          ...prev,
          trackId: null,
          isPlaying: false,
          loop: createDefaultLoopState(),
        }));
      }
      if (deckBRef.current.trackId === trackId) {
        engineRef.current?.getDeck('B').clearSource();
        setDeckB((prev) => ({
          ...prev,
          trackId: null,
          isPlaying: false,
          loop: createDefaultLoopState(),
        }));
      }

      const url = objectUrlsRef.current.get(trackId);
      if (url) {
        URL.revokeObjectURL(url);
        objectUrlsRef.current.delete(trackId);
      }

      delete metaOverridesRef.current[trackId];
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
      try {
        await storage.deleteSampleBlob(trackId);
      } catch {
        // Ignore
      }
    },
    [storage]
  );

  const panic = useCallback(() => {
    engineRef.current?.panic();
    setDeckA((prev) => ({
      ...prev,
      isPlaying: false,
      loop: createDefaultLoopState(),
    }));
    setDeckB((prev) => ({
      ...prev,
      isPlaying: false,
      loop: createDefaultLoopState(),
    }));
  }, []);

  const getTelemetry = useCallback((): MixerTelemetry => {
    return engineRef.current?.getTelemetry() ?? EMPTY_TELEMETRY;
  }, []);

  const clearError = useCallback(() => setErrorBanner(null), []);

  return {
    tracks,
    deckA,
    deckB,
    prefs,
    importingCount,
    errorBanner,
    clearError,
    getTelemetry,
    loadTrackToDeck,
    togglePlay,
    cueDeck,
    syncDeck,
    setDeckParam,
    setPrefs,
    resetCrossfader,
    seekDeck,
    nudgeDeck,
    triggerHotCue,
    clearHotCue,
    toggleBeatLoop,
    exitLoop,
    adjustDeckBpm,
    importFiles,
    deleteUserTrack,
    panic,
  };
}
