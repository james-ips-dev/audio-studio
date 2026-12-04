import React, { useEffect, useRef, useState } from 'react';
import {
  useStudioHost,
  type StudioTheme,
} from '../../../core/StudioHostContext';
import { useTranslation } from '../../../core/useTranslation';
import type { StoredPatchRecord } from '../../../core/types';
import {
  GROOVE_TEMPLATES,
  PATTERN_BANK_IDS,
  ROOT_NOTE_NAMES,
  SCALE_DEFINITIONS,
} from '../presets/factoryPresets';
import type { AppMode, GrooveboxProject, RecordMode } from '../types';
import type { GrooveboxLibraryTab } from './GrooveboxLibraryDrawer';

export interface TransportBarProps {
  project: GrooveboxProject;
  isPlaying: boolean;
  isRecording: boolean;
  recordMode: RecordMode;
  isWavRecording: boolean;
  pLockLatch: boolean;
  selectedStep: { trackIndex: number; stepIndex: number } | null;
  canUndo: boolean;
  canRedo: boolean;
  midiInputs: string[];
  savedProjects: StoredPatchRecord<GrooveboxProject>[];
  onConnectMidi: () => void;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
  onRecordModeChange: (mode: RecordMode) => void;
  onNewProject: () => void;
  onPanic: () => void;
  onToggleWavRecord: () => void;
  onTogglePLockLatch: () => void;
  onModeChange: (mode: AppMode) => void;
  onBpmChange: (bpm: number) => void;
  onGrooveChange: (template: string, swing: number) => void;
  onKeyScaleChange: (rootNote: number, scaleName: string) => void;
  onPatternSelect: (patternId: string) => void;
  onClonePattern: (mode?: 'next' | 'next2' | 'all') => void;
  onToggleEco: () => void;
  onToggleSafeLock: () => void;
  onSceneCrossfade: (val: number) => void;
  onMasterVolumeChange: (val: number) => void;
  getMasterAnalyser?: () => AnalyserNode | null;
  onUndo: () => void;
  onRedo: () => void;
  onLoadStarterProject: (specId: string) => void;
  onSaveProjectToDb: () => void;
  onLoadSavedProject: (rec: StoredPatchRecord<GrooveboxProject>) => void;
  onDeleteSavedProject: (id: string) => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onExportMasterWav: () => void;
  onExportStemsWav: () => void;
  onExportMidi: () => void;
  onOpenCoachMarks: () => void;
  onOpenLibraryDrawer: (tab?: GrooveboxLibraryTab) => void;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  project,
  isPlaying,
  isRecording,
  recordMode,
  isWavRecording,
  pLockLatch,
  selectedStep,
  canUndo,
  canRedo,
  midiInputs,
  savedProjects: _savedProjects,
  onConnectMidi,
  onTogglePlay,
  onToggleRecord,
  onRecordModeChange,
  onNewProject,
  onPanic,
  onToggleWavRecord,
  onTogglePLockLatch,
  onModeChange,
  onBpmChange,
  onGrooveChange,
  onKeyScaleChange,
  onPatternSelect,
  onClonePattern,
  onToggleEco,
  onToggleSafeLock,
  onSceneCrossfade,
  onMasterVolumeChange,
  getMasterAnalyser,
  onUndo,
  onRedo,
  onLoadStarterProject: _onLoadStarterProject,
  onSaveProjectToDb: _onSaveProjectToDb,
  onLoadSavedProject: _onLoadSavedProject,
  onDeleteSavedProject: _onDeleteSavedProject,
  onExportJson: _onExportJson,
  onImportJsonFile: _onImportJsonFile,
  onExportMasterWav: _onExportMasterWav,
  onExportStemsWav: _onExportStemsWav,
  onExportMidi: _onExportMidi,
  onOpenCoachMarks,
  onOpenLibraryDrawer,
}) => {
  const { t } = useTranslation();
  const host = useStudioHost();
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [patternPopoverOpen, setPatternPopoverOpen] = useState(false);
  const [safeHoldProgress, setSafeHoldProgress] = useState(0);
  const peakLedRef = useRef<HTMLSpanElement | null>(null);

  const tapTimesRef = useRef<number[]>([]);
  const safeHoldTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const led = peakLedRef.current;
    if (!isPlaying || !getMasterAnalyser) {
      if (led) {
        led.style.backgroundColor = 'rgba(255,255,255,0.2)';
        led.style.boxShadow = 'none';
      }
      return;
    }
    const buf = new Float32Array(256);
    const id = window.setInterval(() => {
      const analyser = getMasterAnalyser();
      const el = peakLedRef.current;
      if (!analyser || !el) return;
      analyser.getFloatTimeDomainData(buf);
      let pk = 0;
      for (let i = 0; i < buf.length; i += 4) {
        const a = Math.abs(buf[i]);
        if (a > pk) pk = a;
      }
      if (pk >= 0.92) {
        el.style.backgroundColor = '#F43F5E';
        el.style.boxShadow = '0 0 6px #F43F5E';
      } else if (pk >= 0.72) {
        el.style.backgroundColor = '#FBBF24';
        el.style.boxShadow = 'none';
      } else if (pk >= 0.04) {
        el.style.backgroundColor = '#34D399';
        el.style.boxShadow = 'none';
      } else {
        el.style.backgroundColor = 'rgba(255,255,255,0.2)';
        el.style.boxShadow = 'none';
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [isPlaying, getMasterAnalyser]);

  const handleTapTempo = () => {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2500);
    taps.push(now);
    tapTimesRef.current = taps;
    if (taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < taps.length; i++) {
        sum += taps[i] - taps[i - 1];
      }
      const avgMs = sum / (taps.length - 1);
      const tappedBpm = Math.min(240, Math.max(40, Math.round(60000 / avgMs)));
      onBpmChange(tappedBpm);
    }
  };

  // 3-Second Press-and-Hold for Kid-Safe / Parent Lock (`🔒 SAFE MODE`)
  const startSafeHold = () => {
    if (!project.safeLockEnabled) {
      onToggleSafeLock();
      return;
    }
    const start = performance.now();
    safeHoldTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - start;
      const pct = Math.min(100, (elapsed / 3000) * 100);
      setSafeHoldProgress(pct);
      if (elapsed >= 3000) {
        if (safeHoldTimerRef.current !== null) {
          window.clearInterval(safeHoldTimerRef.current);
          safeHoldTimerRef.current = null;
        }
        setSafeHoldProgress(0);
        onToggleSafeLock();
      }
    }, 50);
  };

  const cancelSafeHold = () => {
    if (safeHoldTimerRef.current !== null) {
      window.clearInterval(safeHoldTimerRef.current);
      safeHoldTimerRef.current = null;
    }
    setSafeHoldProgress(0);
  };

  useEffect(() => {
    return () => {
      if (safeHoldTimerRef.current !== null) {
        window.clearInterval(safeHoldTimerRef.current);
      }
    };
  }, []);

  const isPro = project.mode === 'pro';

  return (
    <header className="min-h-10 h-auto py-1.5 lg:h-10 lg:py-0 shrink-0 border-b border-white/10 bg-[#12151E] px-2 sm:px-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 relative z-30">
      {/* Left Group: Transport, Overdub Record, Panic, P-Lock, BPM, Swing, Key & Pattern */}
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onTogglePlay}
          className={`box-border h-7 px-3 rounded-md font-studio-mono text-[10px] font-bold tracking-wider leading-none transition-all cursor-pointer flex items-center gap-1 ${
            isPlaying
              ? 'bg-emerald-400 text-black shadow-[0_0_12px_rgba(52,211,153,0.5)]'
              : 'bg-white/10 hover:bg-white/15 text-white border border-white/15'
          }`}
        >
          <span>{isPlaying ? t('transport.stop', '■ STOP') : t('transport.play', '▶ PLAY')}</span>
        </button>

        <div className="box-border flex items-center bg-black/45 rounded-md border border-white/10 h-7 overflow-hidden">
          <button
            type="button"
            onClick={onToggleRecord}
            title="Overdub Live Note & Motion Recording (Shortcut: R)"
            className={`h-full px-2 font-studio-mono text-[10px] font-bold leading-none transition-all cursor-pointer flex items-center ${
              isRecording
                ? 'bg-rose-500 text-black shadow-[0_0_12px_rgba(244,63,94,0.6)]'
                : 'bg-white/5 hover:bg-white/10 text-gray-300'
            }`}
          >
            ● REC
          </button>
          <select
            aria-label="Record Target Mode"
            value={recordMode}
            onChange={(e) => onRecordModeChange(e.target.value as RecordMode)}
            title="Record Mode: Record Notes only, Motion (Knob P-Locks) only, or Both"
            className="h-full py-0 px-1.5 bg-transparent font-studio-mono text-[10px] font-bold leading-none text-rose-300 cursor-pointer border-l border-white/10"
          >
            <option value="both" className="bg-[#12151E] text-white">
              ALL
            </option>
            <option value="notes" className="bg-[#12151E] text-white">
              NOTES
            </option>
            <option value="motion" className="bg-[#12151E] text-white">
              MOTION
            </option>
          </select>
        </div>

        <button
          type="button"
          onClick={onPanic}
          title="Emergency All Notes Off (!PANIC) — Kills all active voices and delay feedback"
          className="box-border h-7 px-2 rounded-md bg-rose-500/15 hover:bg-rose-500 hover:text-black border border-rose-500/40 font-studio-mono text-[10px] font-extrabold leading-none text-rose-300 transition-colors cursor-pointer flex items-center"
        >
          !PANIC
        </button>

        <button
          type="button"
          onClick={onTogglePLockLatch}
          title="Single-Pointer Parameter Lock Latch Mode (Shortcut: L)"
          className={`box-border h-7 px-2 rounded-md font-studio-mono text-[10px] font-bold leading-none transition-all cursor-pointer border flex items-center ${
            pLockLatch
              ? 'bg-amber-400 text-black border-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.5)]'
              : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
          }`}
        >
          🔒 P-LOCK
          {selectedStep ? ` (${selectedStep.stepIndex + 1})` : ''}
        </button>

        {/* BPM + Tap */}
        <div className="box-border flex items-center bg-black/45 rounded-md border border-white/10 h-7 px-1.5 gap-1 font-studio-mono text-[10px]">
          <span className="text-gray-400">BPM</span>
          <input
            type="number"
            aria-label="Tempo BPM"
            min={40}
            max={240}
            value={project.bpm}
            onChange={(e) =>
              onBpmChange(Math.max(40, Math.min(240, Number(e.target.value) || 120)))
            }
            className="w-11 bg-transparent text-emerald-300 font-bold text-center focus:outline-none"
          />
          <button
            type="button"
            onClick={handleTapTempo}
            title="Click repeatedly to Tap Tempo"
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-gray-200 cursor-pointer"
          >
            TAP
          </button>
        </div>

        {/* Swing / Groove Selector (right next to BPM) */}
        <label
          title="Groove / Swing Template"
          className="box-border flex items-center bg-black/45 rounded-md border border-white/10 px-1.5 h-7 w-[104px]"
        >
          <select
            aria-label="Groove Swing Template"
            value={project.grooveTemplate}
            onChange={(e) => {
              const tpl = e.target.value;
              const swingVal = GROOVE_TEMPLATES[tpl]?.swing ?? 0;
              onGrooveChange(tpl, swingVal);
            }}
            className="h-full w-full truncate py-0 px-0.5 rounded bg-transparent font-studio-mono text-[10px] font-bold leading-none text-gray-200 cursor-pointer"
          >
            {Object.keys(GROOVE_TEMPLATES).map((k) => (
              <option key={k} value={k} className="bg-[#12151E]">
                {GROOVE_TEMPLATES[k].label}
              </option>
            ))}
          </select>
        </label>

        {/* Global Song Key & Scale Selector */}
        <div className="box-border hidden md:flex items-center bg-black/45 rounded-md border border-white/10 h-7 w-[104px] px-1 gap-0.5">
          <select
            aria-label="Root Note"
            value={project.rootNote}
            onChange={(e) =>
              onKeyScaleChange(Number(e.target.value), project.scaleName)
            }
            className="h-full w-10 py-0 bg-transparent font-studio-mono text-[10px] font-bold leading-none text-cyan-300 cursor-pointer"
          >
            {ROOT_NOTE_NAMES.map((n, idx) => (
              <option key={n} value={idx} className="bg-[#12151E]">
                {n}
              </option>
            ))}
          </select>
          <select
            aria-label="Scale Mode"
            value={project.scaleName}
            onChange={(e) =>
              onKeyScaleChange(project.rootNote, e.target.value)
            }
            className="h-full w-16 truncate py-0 bg-transparent font-studio-mono text-[10px] font-bold leading-none text-gray-200 cursor-pointer"
          >
            {Object.keys(SCALE_DEFINITIONS).map((s) => (
              <option key={s} value={s} className="bg-[#12151E]">
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Pattern Bank Selector (A1-D4) + Clone */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setPatternPopoverOpen((v) => !v)}
            className="box-border h-7 px-2 rounded-md bg-black/45 hover:bg-white/10 border border-white/15 font-studio-mono text-[10px] font-bold leading-none text-white flex items-center gap-1 cursor-pointer"
          >
            <span className="text-gray-400">PAT</span>
            <span className="text-rose-400">{project.activePatternId}</span>
          </button>

          {patternPopoverOpen && (() => {
            const curIdx = PATTERN_BANK_IDS.indexOf(
              project.activePatternId as (typeof PATTERN_BANK_IDS)[number]
            );
            const posInBank = curIdx >= 0 ? curIdx % 4 : 0;
            return (
              <div className="absolute left-0 mt-1.5 w-64 rounded-xl border border-white/15 bg-[#151821] p-3 shadow-2xl z-50">
                <div className="flex items-center justify-between gap-1 mb-2">
                  <span className="font-studio-mono text-[10px] font-bold uppercase text-gray-400">
                    PATTERNS (A1–D4)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onClonePattern('next');
                        setPatternPopoverOpen(false);
                      }}
                      title="Clone current pattern to the next pattern"
                      className="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 font-studio-mono text-[9px] font-bold cursor-pointer"
                    >
                      + NEXT
                    </button>
                    {posInBank === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClonePattern('next2');
                          setPatternPopoverOpen(false);
                        }}
                        title="Clone current pattern to the next 2 patterns"
                        className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-studio-mono text-[9px] font-bold cursor-pointer"
                      >
                        +2
                      </button>
                    )}
                    {posInBank <= 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClonePattern('all');
                          setPatternPopoverOpen(false);
                        }}
                        title="Clone current pattern to all 16 patterns"
                        className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 font-studio-mono text-[9px] font-bold cursor-pointer"
                      >
                        + ALL
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {PATTERN_BANK_IDS.map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        onPatternSelect(pid);
                        setPatternPopoverOpen(false);
                      }}
                      className={`py-1.5 rounded font-studio-mono text-xs font-bold transition-all cursor-pointer ${
                        project.activePatternId === pid
                          ? 'bg-rose-500 text-black shadow'
                          : 'bg-white/5 hover:bg-white/15 text-gray-200'
                      }`}
                    >
                      {pid}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Right Group: Undo/Redo, Master Vol, PLAY/STUDIO & Unified Menu Modal */}
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
          className="box-border h-7 w-7 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-30 border border-white/10 text-[10px] font-bold leading-none cursor-pointer flex items-center justify-center"
        >
          ↶
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title="Redo (Ctrl+Shift+Z)"
          className="box-border h-7 w-7 rounded-md bg-white/5 hover:bg-white/10 disabled:opacity-30 border border-white/10 text-[10px] font-bold leading-none cursor-pointer flex items-center justify-center"
        >
          ↷
        </button>

        {/* Master Volume Slider */}
        <div
          className="box-border hidden lg:flex items-center gap-1.5 bg-black/45 px-2 h-7 rounded-md border border-white/10"
          title="Master Output Volume"
        >
          <span className="font-studio-mono text-[10px] font-bold text-gray-400 leading-none">
            VOL
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={project.globalFx.masterVolume}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            className="w-16 accent-rose-500 cursor-pointer"
          />
          <span
            ref={peakLedRef}
            title="Master Output Peak LED"
            className="w-2 h-2 rounded-full shrink-0 bg-white/20"
          />
        </div>

        {/* Dual-Mode Switch: EASY vs PRO */}
        <div className="box-border flex items-center bg-black/55 rounded-md border border-white/10 h-7 overflow-hidden">
          <button
            type="button"
            onClick={() => onModeChange('beginner')}
            className={`h-full px-2 font-studio-mono text-[10px] font-bold leading-none transition-all cursor-pointer flex items-center ${
              !isPro
                ? 'bg-emerald-400 text-black shadow'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            EASY
          </button>
          <button
            type="button"
            disabled={project.safeLockEnabled}
            onClick={() => onModeChange('pro')}
            title={
              project.safeLockEnabled
                ? 'Locked in Safe Mode'
                : 'Switch to Pro Mode'
            }
            className={`h-full px-2 font-studio-mono text-[10px] font-bold leading-none transition-all cursor-pointer flex items-center ${
              isPro
                ? 'bg-sky-400 text-black shadow'
                : project.safeLockEnabled
                  ? 'text-gray-600 cursor-not-allowed'
                  : 'text-gray-400 hover:text-white'
            }`}
          >
            PRO
          </button>
        </div>

        {/* Library & Presets Drawer Trigger (Projects, Synth Presets, Import/Export) */}
        <button
          type="button"
          onClick={() => onOpenLibraryDrawer('projects')}
          className="box-border h-7 px-2.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 font-studio-mono text-[10px] font-bold leading-none text-sky-200 cursor-pointer flex items-center gap-1"
          title="Open Projects, Synth Presets & Import/Export Library"
        >
          <span>📁 LIBRARY</span>
        </button>

        {/* Simplified Groovebox Menu Modal Trigger (Simple Controls Only) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setProjectMenuOpen((v) => !v)}
            className="box-border h-7 px-2.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 font-studio-mono text-[10px] font-bold leading-none text-rose-200 cursor-pointer flex items-center gap-1"
          >
            <span>☰ MENU</span>
          </button>

          {projectMenuOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
              onClick={() => setProjectMenuOpen(false)}
            >
              <div
                className="max-w-md w-full rounded-xl border border-white/15 bg-[#151821] p-4 shadow-2xl text-left space-y-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div>
                    <div className="text-xs font-bold text-white">
                      {project.name}
                    </div>
                    <div className="text-[10px] font-studio-mono text-gray-400">
                      {midiInputs.length > 0
                        ? `MIDI: ${midiInputs[0]}`
                        : 'Web Audio 48kHz'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onNewProject();
                        setProjectMenuOpen(false);
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-500/25 border border-emerald-500/40 text-[10px] font-studio-mono font-bold text-emerald-200 hover:bg-emerald-500/40 cursor-pointer"
                      title="Initialize a blank project with all empty steps"
                    >
                      📄 NEW EMPTY
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenCoachMarks();
                        setProjectMenuOpen(false);
                      }}
                      className="px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[10px] font-studio-mono font-bold text-gray-200 hover:bg-white/20 cursor-pointer"
                    >
                      ? TOUR
                    </button>
                    <button
                      type="button"
                      onClick={onConnectMidi}
                      className="px-2 py-0.5 rounded bg-indigo-500/25 border border-indigo-500/40 text-[10px] font-studio-mono text-indigo-200 hover:bg-indigo-500/40 cursor-pointer"
                      title="Request Web MIDI API access on demand"
                    >
                      {midiInputs.length > 0 ? '✓ MIDI ON' : 'MIDI'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setProjectMenuOpen(false)}
                      className="text-xs text-gray-400 hover:text-white px-1.5 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Host Settings Condensed into Unified Menu (Theme, Language, Fullscreen) */}
                {host && (
                  <div className="grid grid-cols-3 gap-1.5 font-studio-mono text-[10px] bg-black/35 p-2 rounded-lg border border-white/10">
                    <select
                      aria-label="Color Theme"
                      value={host.theme}
                      onChange={(e) => host.setTheme(e.target.value as StudioTheme)}
                      className="py-1 px-1.5 rounded bg-[#12151E] border border-white/15 text-amber-300 font-bold cursor-pointer"
                    >
                      <option value="light">☀️ LIGHT</option>
                      <option value="soft-light">🌤️ SOFT LIGHT</option>
                      <option value="soft-dark">🌆 SOFT DARK</option>
                      <option value="dark">🌙 DARK</option>
                    </select>
                    <button
                      type="button"
                      onClick={host.toggleLanguage}
                      className="py-1 px-2 rounded bg-[#12151E] border border-white/15 text-sky-300 font-bold cursor-pointer"
                    >
                      🌐 {host.language === 'en' ? 'EN / 日本語' : '日本語 / EN'}
                    </button>
                    <button
                      type="button"
                      onClick={host.toggleFullscreen}
                      className="py-1 px-2 rounded bg-[#12151E] border border-white/15 text-gray-200 font-bold cursor-pointer"
                    >
                      ⛶ {host.isFullscreen ? 'EXIT FULL' : 'FULLSCREEN'}
                    </button>
                  </div>
                )}

                {/* WAV & ECO inside Menu */}
                <div className="grid grid-cols-2 gap-1.5 font-studio-mono text-[10px]">
                  <button
                    type="button"
                    onClick={onToggleWavRecord}
                    className={`py-1.5 px-2 rounded-lg border font-bold cursor-pointer ${
                      isWavRecording
                        ? 'bg-red-600 text-white border-red-400 animate-pulse'
                        : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
                    }`}
                  >
                    {isWavRecording ? '■ STOP .WAV' : '● REC .WAV'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleEco}
                    className={`py-1.5 px-2 rounded-lg border font-bold cursor-pointer ${
                      project.ecoMode
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
                    }`}
                  >
                    {project.ecoMode ? '🌿 ECO ON' : '🌿 ECO OFF'}
                  </button>
                </div>

                {isPro && (
                  <div className="flex items-center gap-2 bg-black/40 px-2.5 py-1.5 rounded-lg border border-white/10 font-studio-mono text-[10px]">
                    <span className="text-sky-400 font-bold">SCENE A</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={project.sceneCrossfader}
                      onChange={(e) => onSceneCrossfade(Number(e.target.value))}
                      className="flex-1 accent-sky-400 cursor-pointer"
                    />
                    <span className="text-fuchsia-400 font-bold">SCENE B</span>
                  </div>
                )}

                {/* Kid-Safe / Parent Lock (`🔒 SAFE MODE`) */}
                <div className="pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onPointerDown={startSafeHold}
                    onPointerUp={cancelSafeHold}
                    onPointerLeave={cancelSafeHold}
                    className={`w-full py-2 px-3 rounded-lg font-studio-mono text-xs font-bold border relative overflow-hidden cursor-pointer ${
                      project.safeLockEnabled
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10'
                    }`}
                  >
                    {safeHoldProgress > 0 && (
                      <span
                        className="absolute inset-y-0 left-0 bg-amber-400/35 transition-all"
                        style={{ width: `${safeHoldProgress}%` }}
                      />
                    )}
                    <span className="relative z-10">
                      {project.safeLockEnabled
                        ? '🔒 KID-SAFE LOCK ON (HOLD 3s TO UNLOCK)'
                        : '🔓 ENABLE KID-SAFE MODE'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
