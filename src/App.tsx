import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from './core/useTranslation';
import { audioGuard } from './core/audioGuard';
import { DEFAULT_INSTRUMENT_ID, INSTRUMENT_REGISTRY } from './core/registry';
import {
  StudioHostContext,
  type StudioTheme,
} from './core/StudioHostContext';
import type { InstrumentHandle } from './core/types';
import { useGlobalRangePrecision } from './core/useGlobalRangePrecision';

const LAST_ACTIVE_TAB_KEY = 'studio_suite_last_active_tab';
const STUDIO_THEME_KEY = 'studio_suite_theme';

const STUDIO_THEMES: ReadonlyArray<{
  value: StudioTheme;
  labelEn: string;
  labelJa: string;
}> = [
  { value: 'light', labelEn: '☀️ LIGHT', labelJa: '☀️ ライト' },
  { value: 'soft-light', labelEn: '🌤️ SOFT LIGHT', labelJa: '🌤️ ソフトライト' },
  { value: 'soft-dark', labelEn: '🌆 SOFT DARK', labelJa: '🌆 ソフトダーク' },
  { value: 'dark', labelEn: '🌙 DARK', labelJa: '🌙 ダーク' },
];

function getInitialInstrumentId(): string {
  try {
    const saved = localStorage.getItem(LAST_ACTIVE_TAB_KEY);
    if (saved && INSTRUMENT_REGISTRY.some((item) => item.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore localStorage security errors
  }
  return DEFAULT_INSTRUMENT_ID;
}

function getInitialTheme(): StudioTheme {
  try {
    const saved = localStorage.getItem(STUDIO_THEME_KEY);
    if (
      saved === 'light' ||
      saved === 'soft-light' ||
      saved === 'soft-dark' ||
      saved === 'dark'
    ) {
      return saved;
    }
  } catch {
    // Ignore
  }
  return 'dark';
}

export const App: React.FC = () => {
  useGlobalRangePrecision();

  const { language, toggleLanguage, t } = useTranslation();
  const [activeInstrumentId, setActiveInstrumentId] = useState<string>(
    getInitialInstrumentId
  );
  const [theme, setTheme] = useState<StudioTheme>(getInitialTheme);
  const [isSwitching, setIsSwitching] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [audioStatus, setAudioStatus] = useState(() =>
    audioGuard.getStatusSnapshot()
  );

  const currentHandleRef = useRef<InstrumentHandle | null>(null);

  // Sync theme attribute to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STUDIO_THEME_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  // Subscribe to live AudioIsolationGuard telemetry
  useEffect(() => {
    return audioGuard.subscribe(() => {
      setAudioStatus(audioGuard.getStatusSnapshot());
    });
  }, []);

  // Track browser fullscreen state
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () =>
      document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Callback passed to the mounted instrument to register its lifecycle handle
  const registerHandle = useCallback((handle: InstrumentHandle) => {
    currentHandleRef.current = handle;
  }, []);

  /**
   * Section 7: Deterministic 5-Step Atomic Transition Sequence
   */
  const handleSwitchInstrument = useCallback(
    async (targetId: string) => {
      // Step 1: Intercept Switch Request
      if (targetId === activeInstrumentId || isSwitching) {
        return;
      }

      // Step 2: Lock Switcher UI (150ms minimum debounce lock)
      setIsSwitching(true);

      try {
        // Step 3: Execute Outgoing Teardown (20ms gain ramp -> close AudioContext -> clear timers)
        if (currentHandleRef.current) {
          await currentHandleRef.current.suspendAndCleanup();
          currentHandleRef.current = null;
        }
        await audioGuard.closeAllContexts(20);

        // Step 4: Unmount Outgoing React Tree & Mount Incoming Tree
        try {
          localStorage.setItem(LAST_ACTIVE_TAB_KEY, targetId);
        } catch {
          // Ignore storage quota errors
        }
        setActiveInstrumentId(targetId);

        // Enforce 150ms debounce lock to prevent rapid double-click race conditions
        await new Promise<void>((resolve) => setTimeout(resolve, 150));
      } finally {
        // Step 5: Unlock Switcher UI
        setIsSwitching(false);
      }
    },
    [activeInstrumentId, isSwitching]
  );

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {});
    } else {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  const activeInstrument =
    INSTRUMENT_REGISTRY.find((inst) => inst.id === activeInstrumentId) ??
    INSTRUMENT_REGISTRY[0];

  const ActiveComponent = activeInstrument.component;

  return (
    <div className="w-screen h-dvh flex flex-col bg-[#07080B] text-[#F3F4F6] overflow-hidden select-none">
      {/* ====================================================================
          TIER 1 (OUTER): 36px (h-9) Host Shell Top Launcher Bar
          ==================================================================== */}
      <header className="h-9 min-h-[36px] max-h-[36px] w-full z-50 bg-[#07080B] border-b border-white/[0.08] px-3 flex items-center justify-between gap-2 shrink-0">
        {/* Left Branding */}
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: activeInstrument.badge.accentHex,
              boxShadow: `0 0 8px ${activeInstrument.badge.accentHex}`,
            }}
          />
          <span className="hidden sm:inline font-studio-mono text-[10px] font-bold uppercase tracking-widest text-gray-300 truncate">
            {t('shell.title', 'STUDIO SUITE // WORKSTATION')}
          </span>
        </div>

        {/* Center Instrument Switcher Dropdown */}
        <nav
          aria-label="Studio Instrument Switcher"
          className="flex items-center gap-1.5 bg-[#0E1017] px-1.5 py-0.5 rounded-md border border-white/[0.07]"
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{
              backgroundColor: activeInstrument.badge.accentHex,
              boxShadow: `0 0 6px ${activeInstrument.badge.accentHex}`,
            }}
          />
          <select
            aria-label="Select Studio Instrument"
            value={activeInstrument.id}
            disabled={isSwitching}
            onChange={(e) => void handleSwitchInstrument(e.target.value)}
            style={{
              borderColor: `${activeInstrument.badge.accentHex}66`,
            }}
            className={`h-5 py-0 leading-none rounded bg-[#161A24] border px-2 font-studio-mono text-[10px] font-bold text-white tracking-wider cursor-pointer ${
              isSwitching ? 'opacity-60 cursor-wait' : ''
            }`}
          >
            {INSTRUMENT_REGISTRY.map((inst) => (
              <option
                key={inst.id}
                value={inst.id}
                className="bg-[#12151E] text-white"
              >
                {inst.name} ({inst.version})
              </option>
            ))}
          </select>
        </nav>

        {/* Right Utility Slot: Unified Settings Menu */}
        <div className="flex items-center gap-1.5">
          {activeInstrumentId !== 'groovebox' && (
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              title={language === 'ja' ? 'スタジオ設定メニュー' : 'Studio Settings Menu'}
              className="h-6 px-2.5 rounded flex items-center justify-center gap-1 bg-[#10131C] hover:bg-white/10 border border-white/[0.14] text-gray-200 hover:text-white font-studio-mono text-[10px] font-bold transition-all cursor-pointer"
            >
              ⚙️ {language === 'ja' ? 'メニュー' : 'MENU'}
            </button>
          )}
        </div>
      </header>

      {/* Unified Host Studio Settings Modal */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="max-w-sm w-full rounded-xl border border-white/15 bg-[#151821] p-4 shadow-2xl space-y-3 font-studio-mono"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-bold text-white uppercase">
                ⚙️ {language === 'ja' ? 'スタジオ設定' : 'STUDIO SETTINGS'}
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="text-xs text-gray-400 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>

            {/* Audio Telemetry */}
            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-black/40 border border-white/10 text-[10px]">
              <span className="text-gray-400">AUDIO ENGINE</span>
              <span className="flex items-center gap-1.5 text-gray-200 font-bold">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isSwitching
                      ? 'bg-amber-400 animate-ping'
                      : audioStatus.runningCount > 0
                        ? 'bg-emerald-400 shadow-[0_0_6px_#34D399]'
                        : 'bg-gray-500'
                  }`}
                />
                {isSwitching
                  ? t('shell.teardown', 'TEARDOWN...')
                  : audioStatus.runningCount > 0
                    ? `${t('shell.audioActive', 'ACTIVE')} (${Math.round((audioStatus.sampleRate ?? 48000) / 1000)}kHz)`
                    : t('shell.audioIsolated', 'ISOLATED • READY')}
              </span>
            </div>

            {/* 4-Mode Theme Selector */}
            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-black/40 border border-white/10 text-[10px]">
              <span className="text-gray-400">
                {language === 'ja' ? 'カラーテーマ' : 'COLOR THEME'}
              </span>
              <select
                aria-label={language === 'ja' ? 'テーマ選択' : 'Select Studio Theme'}
                value={theme}
                onChange={(e) => setTheme(e.target.value as StudioTheme)}
                className="h-7 px-2 rounded bg-[#10131C] border border-white/15 text-amber-300 font-bold cursor-pointer outline-none"
              >
                {STUDIO_THEMES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {language === 'ja' ? opt.labelJa : opt.labelEn}
                  </option>
                ))}
              </select>
            </div>

            {/* Language Toggle */}
            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-black/40 border border-white/10 text-[10px]">
              <span className="text-gray-400">
                {language === 'ja' ? '言語 / LANGUAGE' : 'LANGUAGE'}
              </span>
              <button
                type="button"
                onClick={toggleLanguage}
                className="h-7 px-2.5 rounded bg-[#10131C] hover:bg-white/10 border border-white/15 text-sky-300 font-bold cursor-pointer"
              >
                🌐 {language === 'en' ? 'EN / 日本語' : '日本語 / EN'}
              </button>
            </div>

            {/* Fullscreen Toggle */}
            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-black/40 border border-white/10 text-[10px]">
              <span className="text-gray-400">DISPLAY</span>
              <button
                type="button"
                onClick={() => {
                  toggleFullscreen();
                  setMenuOpen(false);
                }}
                className="h-7 px-2.5 rounded bg-[#10131C] hover:bg-white/10 border border-white/15 text-gray-200 font-bold cursor-pointer"
              >
                ⛶ {isFullscreen ? 'EXIT FULLSCREEN' : 'ENTER FULLSCREEN'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          WORKSPACE VIEWPORT: Flex-1 Hosting Active Instrument (Zero Clipping)
          ==================================================================== */}
      <StudioHostContext.Provider
        value={{
          theme,
          setTheme,
          language,
          toggleLanguage,
          isFullscreen,
          toggleFullscreen,
          audioRunningCount: audioStatus.runningCount,
          audioSampleRate: audioStatus.sampleRate,
          isSwitching,
        }}
      >
        <div className="flex-1 min-h-0 w-full overflow-hidden relative">
          <ActiveComponent
            key={activeInstrument.id}
            registerHandle={registerHandle}
            storageNamespace={`suite_${activeInstrument.id}`}
          />
        </div>
      </StudioHostContext.Provider>
    </div>
  );
};

export default App;
