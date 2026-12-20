import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createInstrumentStorage } from '../../core/storageFactory';
import type { InstrumentComponentProps } from '../../core/types';
import { useTranslation } from '../../core/useTranslation';
import {
  GeminiStudioError,
  requestSongPatchFromGemini,
} from './ai/geminiClient';
import {
  getSavedApiKey,
  hasSkippedOnboardingThisSession,
  markOnboardingSkippedThisSession,
  maskApiKey,
} from './ai/keyStorage';
import { HumPitchRecorder } from './audio/pitchCapture';
import { VoiceStudioAudioEngine } from './audio/VoiceStudioAudioEngine';
import { ApiKeyOnboardingModal } from './components/ApiKeyOnboardingModal';
import {
  type HumTargetTrack,
  PromptCommandBar,
} from './components/PromptCommandBar';
import { StateInspectorDrawer } from './components/StateInspectorDrawer';
import { TrackMuteMixerBar } from './components/TrackMuteMixerBar';
import {
  CAMERA_LABELS,
  GEOMETRY_LABELS,
  vsT,
} from './i18n/translations';
import {
  FACTORY_SCENE_PRESETS,
  getDefaultSongState,
} from './state/factoryPresets';
import type {
  CameraMode,
  FactoryScenePreset,
  FftBandEnergy,
  GeometryPreset,
  PatchHistoryEntry,
  SongPatch,
  SongState,
  TtsVoiceName,
} from './state/types';
import './voice-studio.css';

const LazyStage3D = React.lazy(() => import('./visuals/Stage3D'));

const AUTOSAVE_DEBOUNCE_MS = 2500;

const GEOMETRY_OPTIONS: ReadonlyArray<GeometryPreset> = [
  'gradientTunnel',
  'neonGrid',
  'cyberSphere',
  'crystalRings',
  'starTunnel',
];

const CAMERA_OPTIONS: ReadonlyArray<CameraMode> = [
  'flythrough',
  'orbit',
  'pulse',
  'kaleidoscope',
];

export const VoiceStudioRoot: React.FC<InstrumentComponentProps> = ({
  registerHandle,
  storageNamespace,
}) => {
  const { language } = useTranslation();

  const storage = useMemo(
    () =>
      createInstrumentStorage<SongState>(
        storageNamespace,
        'voice-studio',
        'v1.0'
      ),
    [storageNamespace]
  );

  const engineRef = useRef<VoiceStudioAudioEngine | null>(null);
  const playheadSubscribersRef = useRef<
    Set<(step: number, bar: number, pending: boolean) => void>
  >(new Set());

  const [songState, setSongState] = useState<SongState>(getDefaultSongState);
  const [activePresetId, setActivePresetId] = useState<string>(
    FACTORY_SCENE_PRESETS[0].id
  );
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [history, setHistory] = useState<PatchHistoryEntry[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // BYOK Onboarding Modal & AI Request State
  const [maskedKey, setMaskedKey] = useState<string>(() =>
    maskApiKey(getSavedApiKey())
  );
  const [keyError, setKeyError] = useState<boolean>(false);
  const [keyModalOpen, setKeyModalOpen] = useState<boolean>(
    () => !getSavedApiKey() && !hasSkippedOnboardingThisSession()
  );
  const [keyModalError, setKeyModalError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isHumming, setIsHumming] = useState<boolean>(false);
  const [isVocalBusy, setIsVocalBusy] = useState<boolean>(false);
  const [hasAiVocalCached, setHasAiVocalCached] = useState<boolean>(false);

  const autosaveTimerRef = useRef<number | null>(null);
  const latestStateRef = useRef<SongState>(songState);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const humRecorderRef = useRef<HumPitchRecorder | null>(null);

  useEffect(() => {
    latestStateRef.current = songState;
    const ready =
      engineRef.current?.hasAiVocalReady(
        songState.tracks.vocals.phrase,
        songState.tracks.vocals.voice
      ) ?? false;
    queueMicrotask(() => setHasAiVocalCached(ready));
  }, [songState]);

  // Instantiate engine, wire subscriptions, restore autosave, and register Host Shell handle
  useEffect(() => {
    let cancelled = false;
    const engine = new VoiceStudioAudioEngine(latestStateRef.current);
    engineRef.current = engine;

    const unsubState = engine.subscribeState((nextState, meta) => {
      setSongState({ ...nextState });
      if (meta?.appliedPatchSummary) {
        setStatusBanner(meta.appliedPatchSummary);
      }
    });

    const unsubPlayhead = engine.subscribePlayhead((step, bar, pending) => {
      for (const listener of playheadSubscribersRef.current) {
        listener(step, bar, pending);
      }
    });

    void storage.loadAutosave().then((saved) => {
      if (cancelled || !saved || !saved.transport || !saved.tracks) return;
      engine.replaceFullState(
        {
          ...saved,
          transport: {
            ...saved.transport,
            isPlaying: false,
          },
        },
        false
      );
    });

    registerHandle({
      suspendAndCleanup: async () => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        humRecorderRef.current?.stop();
        humRecorderRef.current = null;
        engine.setMicDucking(false);
        if (autosaveTimerRef.current !== null) {
          window.clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = null;
        }
        await storage.saveAutosave({
          ...latestStateRef.current,
          transport: {
            ...latestStateRef.current.transport,
            isPlaying: false,
          },
        });
        await engine.suspendAndCleanup();
      },
      isAudioActive: () => engine.isAudioActive(),
      panic: () => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        humRecorderRef.current?.stop();
        setIsHumming(false);
        engine.setMicDucking(false);
        engine.panic();
      },
    });

    return () => {
      cancelled = true;
      abortControllerRef.current?.abort();
      humRecorderRef.current?.stop();
      unsubState();
      unsubPlayhead();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
      void engine.suspendAndCleanup();
    };
  }, [registerHandle, storage]);

  // 2.5s debounced IndexedDB autosave (prevents main-thread jitter during live audio)
  useEffect(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      const toSave: SongState = {
        ...latestStateRef.current,
        transport: {
          ...latestStateRef.current.transport,
          isPlaying: false,
        },
      };
      void storage.saveAutosave(toSave);
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [songState, storage]);

  const handleTogglePlay = useCallback(() => {
    void engineRef.current?.togglePlay();
  }, []);

  const handlePanic = useCallback(() => {
    engineRef.current?.panic();
  }, []);

  const handleImmediatePatch = useCallback((patch: SongPatch) => {
    engineRef.current?.applyImmediatePatch(patch);
  }, []);

  const handleGenerateAndAuditionVocal = useCallback(
    async (phrase: string, voice: TtsVoiceName) => {
      const engine = engineRef.current;
      if (!engine) return;

      const clean = phrase.trim();
      if (!clean) return;

      engine.applyImmediatePatch({
        vocals: { phrase: clean, voice },
      });

      if (!getSavedApiKey()) {
        await engine.auditionVocalChop();
        setStatusBanner(
          vsT(
            language,
            'Playing offline vocoder chop — connect free Gemini key for real AI TTS voices!',
            'オフラインボコーダー再生中（無料AIキー接続でリアルTTS音声を生成）'
          )
        );
        return;
      }

      setIsVocalBusy(true);
      setStatusBanner(
        vsT(
          language,
          `🎤 Generating Gemini TTS voice (${voice}): "${clean}"...`,
          `🎤 Gemini TTS音声を生成中 (${voice}): "${clean}"...`
        )
      );

      try {
        const t0 = performance.now();
        const ok = await engine.prepareVocalPhrase(clean, voice);
        const ms = Math.round(performance.now() - t0);
        setHasAiVocalCached(ok);
        await engine.auditionVocalChop();

        if (ok) {
          setHistory((prev) =>
            [
              {
                id: `${Date.now()}-tts`,
                timestamp: Date.now(),
                prompt: `${voice}: "${clean}"`,
                summary: `Gemini TTS vocal synthesized (${voice})`,
                latencyMs: ms,
                source: 'tts' as const,
              },
              ...prev,
            ].slice(0, 24)
          );
          setStatusBanner(
            vsT(
              language,
              `✅ Gemini TTS ready (${ms} ms): "${clean}"`,
              `✅ Gemini TTS音声準備完了 (${ms} ms): "${clean}"`
            )
          );
        } else {
          setStatusBanner(
            vsT(
              language,
              'TTS unavailable for this model/key — using robotic vocoder fallback.',
              'TTSモデル非対応のためボコーダー音源を使用します。'
            )
          );
        }
      } finally {
        setIsVocalBusy(false);
      }
    },
    [language]
  );

  const handleSubmitPrompt = useCallback(
    async (promptText: string, source: 'text' | 'voice' | 'hum' = 'text') => {
      const engine = engineRef.current;
      if (!engine) return;

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsGenerating(true);
      setStatusBanner(
        vsT(language, `Gemini thinking: "${promptText}"`, `Gemini生成中: "${promptText}"`)
      );

      try {
        const { patch, latencyMs } = await requestSongPatchFromGemini(
          promptText,
          engine.getState(),
          controller.signal
        );

        const summary =
          patch.summary?.trim() ||
          vsT(language, 'AI patch queued for next bar', '次小節にAIパッチを適用');

        // If the AI patch introduces or updates a TTS vocal phrase, pre-synthesize it in parallel!
        const nextPhrase =
          patch.vocals?.phrase?.trim() ?? engine.getState().tracks.vocals.phrase;
        const nextVoice =
          patch.vocals?.voice ?? engine.getState().tracks.vocals.voice;
        const hasVocalHits =
          patch.vocals?.steps?.some((v) => v > 0.02) ||
          patch.vocals?.phrase !== undefined;

        if (
          hasVocalHits &&
          nextPhrase &&
          !engine.hasAiVocalReady(nextPhrase, nextVoice)
        ) {
          setIsVocalBusy(true);
          void engine
            .prepareVocalPhrase(nextPhrase, nextVoice, controller.signal)
            .then((ok) => {
              setHasAiVocalCached(ok);
            })
            .finally(() => {
              setIsVocalBusy(false);
            });
        }

        engine.queueBarQuantizedPatch({ ...patch, summary });
        setKeyError(false);

        setHistory((prev) =>
          [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              timestamp: Date.now(),
              prompt: promptText,
              summary,
              latencyMs,
              source,
            },
            ...prev,
          ].slice(0, 24)
        );

        setStatusBanner(
          engine.getState().transport.isPlaying
            ? `⏳ ${summary} (${latencyMs} ms)`
            : `✅ ${summary} (${latencyMs} ms)`
        );
      } catch (err) {
        if (controller.signal.aborted) return;

        if (err instanceof GeminiStudioError) {
          if (err.kind === 'auth' || err.kind === 'missing-key') {
            setKeyError(true);
            setKeyModalError(err.message);
            setKeyModalOpen(true);
          } else {
            setStatusBanner(`⚠️ ${err.message}`);
          }
        } else {
          setStatusBanner(
            err instanceof Error ? `⚠️ ${err.message}` : '⚠️ AI request failed.'
          );
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsGenerating(false);
      }
    },
    [language]
  );

  const handleStartHum = useCallback(async () => {
    if (!humRecorderRef.current) {
      humRecorderRef.current = new HumPitchRecorder();
    }
    try {
      engineRef.current?.setMicDucking(true);
      await humRecorderRef.current.start();
      setIsHumming(true);
      setStatusBanner(
        vsT(
          language,
          '🎵 Humming... sing/hum 1-2 bars, then click SEND HUM',
          '🎵 ハミング録音中…1〜2小節歌って「送信」を押してください'
        )
      );
    } catch {
      engineRef.current?.setMicDucking(false);
      setIsHumming(false);
      setStatusBanner(
        vsT(
          language,
          '⚠️ Microphone permission denied or unavailable.',
          '⚠️ マイクへのアクセスが許可されていません。'
        )
      );
    }
  }, [language]);

  const handleStopHum = useCallback(
    (targetTrack: HumTargetTrack) => {
      const engine = engineRef.current;
      const recorder = humRecorderRef.current;
      engine?.setMicDucking(false);
      setIsHumming(false);

      if (!engine || !recorder) return;
      const st = engine.getState();
      const notes = recorder.stopAndQuantize(
        st.transport.bpm,
        st.transport.rootNote,
        st.transport.scale
      );

      if (notes.length === 0) {
        setStatusBanner(
          vsT(
            language,
            'No clear pitch detected—try humming closer to the mic.',
            '音程が検出できませんでした。マイクに近づいて試してください。'
          )
        );
        return;
      }

      const humPrompt = `Turn this hummed melody (already quantized to ${st.transport.rootNote} ${st.transport.scale}) into a polished ${targetTrack} part and harmonize gently if helpful: ${JSON.stringify(notes)}`;
      void handleSubmitPrompt(humPrompt, 'hum');
    },
    [language, handleSubmitPrompt]
  );

  const handleSelectScenePreset = useCallback(
    (preset: FactoryScenePreset) => {
      const engine = engineRef.current;
      if (!engine) return;

      setActivePresetId(preset.id);
      const summary =
        language === 'ja'
          ? `シーン切替: ${preset.nameJa} (${preset.badge})`
          : `Scene loaded: ${preset.nameEn} (${preset.badge})`;

      const isPlaying = engine.getState().transport.isPlaying;
      engine.replaceFullState(preset.state, true);

      setHistory((prev) =>
        [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: Date.now(),
            prompt: preset.nameEn,
            summary: isPlaying
              ? `${summary} • ${vsT(language, 'Synced on Bar', '次小節に同期')}`
              : summary,
            latencyMs: null,
            source: 'preset' as const,
          },
          ...prev,
        ].slice(0, 24)
      );

      if (!isPlaying) {
        setStatusBanner(summary);
      }
    },
    [language]
  );

  const handleExportJson = useCallback(() => {
    const cleanPayload: SongState = {
      ...latestStateRef.current,
      transport: {
        ...latestStateRef.current.transport,
        isPlaying: false,
      },
    };
    storage.exportPatchToJsonFile(
      `voice-3d-studio-${Date.now()}.json`,
      cleanPayload,
      'Voice 3D Studio Scene'
    );
  }, [storage]);

  const handleImportJson = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      try {
        const envelope = await storage.importPatchFromFile(file);
        if (envelope.data && envelope.data.transport && envelope.data.tracks) {
          engineRef.current?.replaceFullState(envelope.data, true);
          setStatusBanner(
            vsT(
              language,
              `Imported scene: ${envelope.name ?? file.name}`,
              `シーン読込完了: ${envelope.name ?? file.name}`
            )
          );
        }
      } catch (err) {
        setStatusBanner(
          err instanceof Error
            ? err.message
            : vsT(language, 'Failed to import JSON patch.', 'JSON読込に失敗しました。')
        );
      }
    },
    [language, storage]
  );

  const subscribePlayhead = useCallback(
    (cb: (step: number, bar: number, pending: boolean) => void) => {
      playheadSubscribersRef.current.add(cb);
      return () => {
        playheadSubscribersRef.current.delete(cb);
      };
    },
    []
  );

  const readFftEnergy = useCallback((out: FftBandEnergy) => {
    engineRef.current?.readFftEnergy(out);
  }, []);

  return (
    <div className="inst-voicestudio h-full w-full flex flex-col overflow-hidden select-none">
      {/* Top Studio Transport & Preset Bar */}
      <div className="vs-panel shrink-0 px-3 py-1.5 border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2 z-20">
        {/* Left: Identity + Play/Stop + BPM + Key */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 mr-1">
            <span className="w-2 h-2 rounded-full bg-lime-400 shadow-[0_0_8px_#84CC16]" />
            <span className="font-studio-mono text-[11px] font-black tracking-wider text-lime-400">
              VOICE 3D STUDIO
            </span>
          </div>

          <button
            type="button"
            onClick={handleTogglePlay}
            className={`px-3 py-1 rounded font-studio-mono text-[10px] font-black tracking-wider cursor-pointer transition-colors border ${
              songState.transport.isPlaying
                ? 'bg-rose-500 text-white border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.45)]'
                : 'bg-lime-500 text-slate-950 border-lime-300 shadow-[0_0_12px_rgba(132,204,22,0.4)] hover:bg-lime-400'
            }`}
          >
            {songState.transport.isPlaying
              ? vsT(language, '■ STOP', '■ 停止')
              : vsT(language, '▶ PLAY GROOVE', '▶ 再生')}
          </button>

          {/* BPM Control */}
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/30 border border-white/10">
            <span className="font-studio-mono text-[9px] text-gray-400">BPM</span>
            <input
              type="range"
              min={60}
              max={180}
              step={1}
              value={songState.transport.bpm}
              aria-label="Tempo BPM"
              onChange={(e) =>
                handleImmediatePatch({
                  transport: { bpm: parseInt(e.target.value, 10) },
                })
              }
              className="w-16 accent-lime-400 cursor-pointer"
            />
            <span className="font-studio-mono text-[10px] font-bold w-7 text-right">
              {Math.round(songState.transport.bpm)}
            </span>
          </div>

          {/* Root & Scale Badge */}
          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-studio-mono text-[9.5px] font-semibold">
            🎵 {songState.transport.rootNote} • {songState.transport.scale}
          </span>
        </div>

        {/* Center: Bar-Quantized Starter Scene Selector */}
        <div className="flex flex-wrap items-center gap-1">
          {FACTORY_SCENE_PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectScenePreset(preset)}
                title={
                  songState.transport.isPlaying
                    ? vsT(
                        language,
                        'Queues scene transition cleanly on the next bar downbeat',
                        '次の小節の頭でスムーズにシーンを切り替えます'
                      )
                    : preset.badge
                }
                className={`px-2 py-1 rounded font-studio-mono text-[9.5px] font-bold cursor-pointer border transition-colors ${
                  isSelected
                    ? 'bg-lime-500/25 border-lime-400/70 text-lime-300'
                    : 'bg-white/5 border-white/10 hover:bg-white/15 opacity-85 hover:opacity-100'
                }`}
              >
                {language === 'ja' ? preset.nameJa : preset.nameEn}
              </button>
            );
          })}
        </div>

        {/* Right: Master Volume + JSON Vault + Inspector + !PANIC */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="font-studio-mono text-[9px] text-gray-400">MST</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={songState.transport.masterVolume}
              aria-label="Master Volume"
              onChange={(e) =>
                handleImmediatePatch({
                  transport: { masterVolume: parseFloat(e.target.value) },
                })
              }
              className="w-14 accent-lime-400 cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setKeyModalError(null);
              setKeyModalOpen(true);
            }}
            className={`px-2.5 py-1 rounded border font-studio-mono text-[9px] font-bold cursor-pointer transition-colors ${
              keyError
                ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                : maskedKey
                  ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/25'
                  : 'vs-queued-badge bg-lime-500/25 border-lime-400/70 text-lime-200 hover:bg-lime-500/35'
            }`}
            title={vsT(language, 'Gemini API Key Settings', 'Gemini APIキー設定')}
          >
            {keyError
              ? vsT(language, '⚠️ Check API Key', '⚠️ キー確認')
              : maskedKey
                ? `🟢 AI (${maskedKey})`
                : vsT(language, '🔑 Setup Free AI Key', '🔑 無料AIキー設定')}
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="px-2 py-1 rounded border border-white/15 bg-white/5 hover:bg-white/15 font-studio-mono text-[9px] font-bold cursor-pointer"
            title={vsT(language, 'Export scene JSON', 'シーンをJSON保存')}
          >
            ⬇ .JSON
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="px-2 py-1 rounded border border-white/15 bg-white/5 hover:bg-white/15 font-studio-mono text-[9px] font-bold cursor-pointer"
            title={vsT(language, 'Import scene JSON', 'JSONシーンを読込')}
          >
            📂 {vsT(language, 'LOAD', '読込')}
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            className={`px-2 py-1 rounded border font-studio-mono text-[9px] font-bold cursor-pointer ${
              inspectorOpen
                ? 'bg-lime-500/25 border-lime-400/60 text-lime-300'
                : 'bg-white/5 border-white/15'
            }`}
          >
            {vsT(language, 'JSON / LOG', '状態ログ')}
          </button>

          <button
            type="button"
            onClick={handlePanic}
            title={vsT(language, 'Emergency audio kill switch', '緊急音声停止')}
            className="px-2 py-1 rounded border border-rose-500/60 bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-studio-mono text-[9px] font-black cursor-pointer"
          >
            !PANIC
          </button>
        </div>
      </div>

      {/* Center Audio-Reactive 3D Stage + Floating Visual Controls + Optional State Drawer */}
      <div className="relative flex-1 min-h-0 w-full flex overflow-hidden">
        <div className="relative flex-1 min-h-0 h-full overflow-hidden">
          <Suspense
            fallback={
              <div className="vs-stage-wrap absolute inset-0 flex items-center justify-center font-studio-mono text-xs text-lime-300">
                {vsT(language, 'Initializing 3D Stage...', '3Dステージ初期化中...')}
              </div>
            }
          >
            <LazyStage3D
              visuals={songState.visuals}
              isPlaying={songState.transport.isPlaying}
              bpm={songState.transport.bpm}
              readFftEnergy={readFftEnergy}
            />
          </Suspense>

          {/* Floating Top-Left 3D Visual Scene Pill (always dark glass over WebGL) */}
          <div className="vs-stage-hud-pill absolute top-3 left-3 z-10 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-2 shadow-lg">
            <span className="font-studio-mono text-[9px] font-bold uppercase tracking-wider opacity-75">
              {vsT(language, '3D STAGE', '3D演出')}
            </span>

            <select
              value={songState.visuals.geometry}
              aria-label="3D Geometry Preset"
              onChange={(e) =>
                handleImmediatePatch({
                  visuals: { geometry: e.target.value as GeometryPreset },
                })
              }
              className="bg-black/50 border border-white/15 rounded px-1.5 py-0.5 font-studio-mono text-[9.5px] cursor-pointer"
            >
              {GEOMETRY_OPTIONS.map((geo) => (
                <option key={geo} value={geo} className="bg-slate-900 text-white">
                  {GEOMETRY_LABELS[geo][language]}
                </option>
              ))}
            </select>

            <select
              value={songState.visuals.cameraMode}
              aria-label="3D Camera Mode"
              onChange={(e) =>
                handleImmediatePatch({
                  visuals: { cameraMode: e.target.value as CameraMode },
                })
              }
              className="bg-black/50 border border-white/15 rounded px-1.5 py-0.5 font-studio-mono text-[9.5px] cursor-pointer"
            >
              {CAMERA_OPTIONS.map((cam) => (
                <option key={cam} value={cam} className="bg-slate-900 text-white">
                  {CAMERA_LABELS[cam][language]}
                </option>
              ))}
            </select>

            {/* Primary & Secondary Color Pickers */}
            <label
              className="flex items-center gap-1 cursor-pointer"
              title={vsT(language, 'Primary Neon Color', 'メインカラー')}
            >
              <input
                type="color"
                value={songState.visuals.primaryColor}
                onChange={(e) =>
                  handleImmediatePatch({
                    visuals: { primaryColor: e.target.value },
                  })
                }
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </label>
            <label
              className="flex items-center gap-1 cursor-pointer"
              title={vsT(language, 'Secondary Accent Color', 'サブカラー')}
            >
              <input
                type="color"
                value={songState.visuals.secondaryColor}
                onChange={(e) =>
                  handleImmediatePatch({
                    visuals: { secondaryColor: e.target.value },
                  })
                }
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </label>
          </div>

          {/* Floating Status Toast Banner */}
          {statusBanner && (
            <div className="vs-stage-hud-pill absolute top-3 right-3 z-10 rounded-full px-3 py-1 flex items-center gap-2 shadow-lg max-w-md">
              <span className="w-1.5 h-1.5 rounded-full bg-lime-400 shrink-0" />
              <span className="font-studio-mono text-[9.5px] truncate">
                {statusBanner}
              </span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="opacity-70 hover:opacity-100 font-studio-mono text-[9px] cursor-pointer pl-1"
              >
                ✕
              </button>
            </div>
          )}

          {/* Floating AI Voice, Hum & Text Command Bar + Quick Inspiration Chips */}
          <PromptCommandBar
            language={language}
            isGenerating={isGenerating}
            hasApiKey={Boolean(maskedKey) && !keyError}
            isHumming={isHumming}
            onSubmitPrompt={(p, src) => void handleSubmitPrompt(p, src)}
            onStartHum={() => void handleStartHum()}
            onStopHum={handleStopHum}
            onOpenKeyModal={() => {
              setKeyModalError(null);
              setKeyModalOpen(true);
            }}
          />
        </div>

        {/* Collapsible Live JSON & Transition Inspector */}
        {inspectorOpen && (
          <StateInspectorDrawer
            songState={songState}
            history={history}
            language={language}
            onClose={() => setInspectorOpen(false)}
          />
        )}
      </div>

      {/* Bottom 16-Step Playhead + 5-Track Hardware Mixer + Arp/FX + Macro Knobs */}
      <TrackMuteMixerBar
        songState={songState}
        language={language}
        isVocalBusy={isVocalBusy}
        hasAiVocalCached={hasAiVocalCached}
        subscribePlayhead={subscribePlayhead}
        onImmediatePatch={handleImmediatePatch}
        onGenerateAndAuditionVocal={(phrase, voice) =>
          void handleGenerateAndAuditionVocal(phrase, voice)
        }
      />

      {/* Guided 3-Step Free Gemini API Key Onboarding Modal */}
      <ApiKeyOnboardingModal
        isOpen={keyModalOpen}
        language={language}
        initialError={keyModalError}
        onClose={(skipped) => {
          if (skipped) markOnboardingSkippedThisSession();
          setKeyModalOpen(false);
          setKeyModalError(null);
        }}
        onKeySaved={(nextMasked) => {
          setMaskedKey(nextMasked);
          setKeyError(false);
          setStatusBanner(
            vsT(language, 'Gemini AI connected!', 'Gemini AIに接続しました！')
          );
        }}
        onKeyCleared={() => {
          setMaskedKey('');
          setKeyError(false);
        }}
      />
    </div>
  );
};
