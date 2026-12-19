/**
 * src/instruments/sample-groovebox/components/TransportBar.tsx
 *
 * Top HUD Transport Bar maintaining 100% visual & ergonomic parity with Groovebox v4,
 * adding 1-click access to the unified 3-tab `LibraryProjectDrawer` and Live Resampler.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  useStudioHost,
  type StudioTheme,
} from '../../../core/StudioHostContext';
import {
  GROOVE_TEMPLATES,
  PATTERN_BANK_IDS,
  ROOT_NOTE_NAMES,
  SCALE_DEFINITIONS,
} from '../presets/factoryProjects';
import type {
  AppMode,
  RecordMode,
  SamplerGrooveboxProject,
} from '../types';
import type { LibraryDrawerTab } from './LibraryProjectDrawer';

export interface TransportBarProps {
  project: SamplerGrooveboxProject;
  isPlaying: boolean;
  isRecording: boolean;
  recordMode: RecordMode;
  isWavRecording: boolean;
  isResamplingToTrack: boolean;
  pLockLatch: boolean;
  selectedStep: { trackIndex: number; stepIndex: number } | null;
  canUndo: boolean;
  canRedo: boolean;
  midiInputs: string[];
  onConnectMidi: () => void;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
  onRecordModeChange: (mode: RecordMode) => void;
  onNewProject: () => void;
  onPanic: () => void;
  onToggleWavRecord: () => void;
  onToggleResampleToLibrary: () => void;
  onTogglePLockLatch: () => void;
  onModeChange: (mode: AppMode) => void;
  onBpmChange: (bpm: number) => void;
  onGrooveChange: (template: string, swing: number) => void;
  onKeyScaleChange: (rootNote: number, scaleName: string) => void;
  onPatternSelect: (patternId: string) => void;
  onClonePattern: (mode?: 'next' | 'next2' | 'all') => void;
  onToggleEco: () => void;
  onToggleSafeLock: () => void;
  onMasterVolumeChange: (val: number) => void;
  getMasterAnalyser?: () => AnalyserNode | null;
  onUndo: () => void;
  onRedo: () => void;
  onOpenLibraryDrawer: (tab?: LibraryDrawerTab) => void;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  project,
  isPlaying,
  isRecording,
  recordMode,
  isWavRecording,
  isResamplingToTrack,
  pLockLatch,
  selectedStep,
  canUndo,
  canRedo,
  midiInputs,
  onConnectMidi,
  onTogglePlay,
  onToggleRecord,
  onRecordModeChange,
  onNewProject,
  onPanic,
  onToggleWavRecord,
  onToggleResampleToLibrary,
  onTogglePLockLatch,
  onModeChange,
  onBpmChange,
  onGrooveChange,
  onKeyScaleChange,
  onPatternSelect,
  onClonePattern,
  onToggleEco,
  onToggleSafeLock,
  onMasterVolumeChange,
  getMasterAnalyser,
  onUndo,
  onRedo,
  onOpenLibraryDrawer,
}) => {
  const host = useStudioHost();
  const [patternPopoverOpen, setPatternPopoverOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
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
      for (let i = 1; i < taps.length; i++) sum += taps[i] - taps[i - 1];
      const avgMs = sum / (taps.length - 1);
      onBpmChange(Math.min(240, Math.max(40, Math.round(60000 / avgMs))));
    }
  };

  const startSafeHold = () => {
    if (!project.safeLockEnabled) {
      onToggleSafeLock();
      return;
    }
    const start = performance.now();
    safeHoldTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setSafeHoldProgress(Math.min(100, (elapsed / 3000) * 100));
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
    <header className="min-h-8 h-auto py-1.5 lg:h-8 lg:py-0 shrink-0 border-b border-white/10 bg-[#12151E] px-2 sm:px-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 relative z-30">
      {/* Left Cluster: Transport, Overdub, Panic, P-Lock, BPM, Swing, Key & Pattern */}
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onTogglePlay}
          className={`box-border inline-grid place-items-center h-5 px-3 rounded-md border font-studio-mono text-[10px] font-bold tracking-wider leading-none transition-all cursor-pointer ${
            isPlaying
              ? 'bg-emerald-400 border-emerald-300 text-black shadow-[0_0_12px_rgba(52,211,153,0.5)]'
              : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
          }`}
        >
          <span
            aria-hidden={!isPlaying}
            className={`col-start-1 row-start-1 ${
              isPlaying ? '' : 'invisible pointer-events-none select-none'
            }`}
          >
            ■ STOP
          </span>
          <span
            aria-hidden={isPlaying}
            className={`col-start-1 row-start-1 ${
              !isPlaying ? '' : 'invisible pointer-events-none select-none'
            }`}
          >
            ▶ PLAY
          </span>
        </button>

        <div className="box-border flex items-center bg-black/45 rounded-md border border-white/10 h-5 overflow-hidden">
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
            className="h-full px-1 font-studio-mono text-[9.5px] font-bold border-l border-white/10 cursor-pointer"
          >
            <option value="both">ALL</option>
            <option value="notes">NOTES</option>
            <option value="motion">MOTION</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onPanic}
          title="All Notes & Samples Off (!PANIC)"
          className="h-5 px-2 rounded-md bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 text-rose-300 font-studio-mono text-[9.5px] font-bold cursor-pointer"
        >
          !PANIC
        </button>

        <button
          type="button"
          onClick={onTogglePLockLatch}
          title="Latch Step Parameter Locks (Lock pitch, slice, filter, start offset per step)"
          className={`h-5 px-2 rounded-md font-studio-mono text-[9.5px] font-bold border transition-all cursor-pointer ${
            pLockLatch
              ? 'bg-amber-400 text-black border-amber-300 shadow'
              : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
          }`}
        >
          🔒 P-LOCK{selectedStep ? ` (${selectedStep.stepIndex + 1})` : ''}
        </button>

        {/* BPM + Tap */}
        <div className="flex items-center bg-black/45 rounded-md border border-white/10 h-5 px-1.5 gap-1 font-studio-mono text-[10px]">
          <span className="text-gray-400">BPM</span>
          <input
            type="number"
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
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-gray-200 cursor-pointer"
          >
            TAP
          </button>
        </div>

        {/* Groove / Swing */}
        <select
          aria-label="Groove Swing Template"
          value={project.grooveTemplate}
          onChange={(e) => {
            const tpl = e.target.value;
            const sw = GROOVE_TEMPLATES[tpl]?.swing ?? 0;
            onGrooveChange(tpl, sw);
          }}
          className="h-5 w-[104px] truncate rounded-md border border-white/10 px-1.5 font-studio-mono text-[9.5px] font-bold cursor-pointer"
        >
          {Object.entries(GROOVE_TEMPLATES).map(([id, g]) => (
            <option key={id} value={id}>
              {g.label}
            </option>
          ))}
        </select>

        {/* Key & Scale */}
        <div className="flex items-center bg-black/45 rounded-md border border-white/10 h-5 w-[104px] px-1 gap-0.5 font-studio-mono text-[9.5px]">
          <select
            aria-label="Root Note"
            value={project.rootNote}
            onChange={(e) =>
              onKeyScaleChange(Number(e.target.value), project.scaleName)
            }
            className="h-6 w-10 rounded px-0.5 font-bold cursor-pointer"
          >
            {ROOT_NOTE_NAMES.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
          <select
            aria-label="Musical Scale"
            value={project.scaleName}
            onChange={(e) =>
              onKeyScaleChange(project.rootNote, e.target.value)
            }
            className="h-6 w-10 rounded px-0.5 font-bold cursor-pointer"
          >
            {Object.keys(SCALE_DEFINITIONS).map((sc) => (
              <option key={sc} value={sc}>
                {sc}
              </option>
            ))}
          </select>
        </div>

        {/* Pattern Selector + Clone */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setPatternPopoverOpen((v) => !v)}
            className="h-5 px-2.5 rounded-md bg-[#1C202C] hover:bg-[#252B3B] border border-emerald-400/40 font-studio-mono text-[10px] font-bold text-emerald-300 cursor-pointer flex items-center gap-1"
          >
            <span>PAT {project.activePatternId}</span>
            <span className="text-[8px]">▼</span>
          </button>

          {patternPopoverOpen && (() => {
            const curIdx = PATTERN_BANK_IDS.indexOf(project.activePatternId);
            const posInBank = curIdx >= 0 ? curIdx % 4 : 0;
            return (
              <div className="absolute left-0 top-8 z-40 w-64 rounded-xl border border-white/15 bg-[#151821] p-2.5 shadow-2xl">
                <div className="flex items-center justify-between gap-1 mb-1.5 font-studio-mono text-[9.5px]">
                  <span className="text-gray-400 font-bold">16 PATTERNS</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onClonePattern('next');
                        setPatternPopoverOpen(false);
                      }}
                      title="Clone current pattern to the next pattern"
                      className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 font-bold cursor-pointer"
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
                        className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold cursor-pointer"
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
                        className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold cursor-pointer"
                      >
                        + ALL
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1 font-studio-mono text-[10px]">
                  {PATTERN_BANK_IDS.map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        onPatternSelect(pid);
                        setPatternPopoverOpen(false);
                      }}
                      className={`h-5 rounded font-bold cursor-pointer border ${
                        project.activePatternId === pid
                          ? 'bg-emerald-400 text-black border-emerald-300'
                          : 'bg-black/40 text-gray-300 border-white/10 hover:bg-white/10'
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

      {/* Right Cluster: Undo/Redo, Master Vol, EASY/PRO, Library & Menu (matches Groovebox 1:1) */}
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 font-studio-mono text-[9.5px]">
        {/* Undo / Redo */}
        <div className="flex items-center bg-black/45 rounded-md border border-white/10 h-5 overflow-hidden">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            className="h-full px-2 font-bold disabled:opacity-35 hover:bg-white/10 cursor-pointer"
          >
            ↶
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="h-full px-2 border-l border-white/10 font-bold disabled:opacity-35 hover:bg-white/10 cursor-pointer"
          >
            ↷
          </button>
        </div>

        {/* Perceptual Master Volume */}
        <div
          className="hidden lg:flex items-center gap-1.5 bg-black/45 rounded-md border border-white/10 h-5 px-2"
          title="Master Output Volume"
        >
          <span className="text-gray-400 font-bold">VOL</span>
          <input
            type="range"
            aria-label="Master Volume"
            min={0}
            max={1}
            step={0.01}
            value={project.globalFx.masterVolume}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            className="w-16 accent-emerald-400 cursor-pointer"
          />
          <span
            ref={peakLedRef}
            title="Master Output Peak LED"
            className="w-2 h-2 rounded-full shrink-0 bg-white/20"
          />
        </div>

        {/* Beginner / Pro Dual-Persona Switch */}
        <div className="flex items-center bg-black/50 p-0.5 rounded-md border border-white/15">
          <button
            type="button"
            onClick={() => onModeChange('beginner')}
            className={`h-6 px-2 rounded font-bold cursor-pointer ${
              !isPro ? 'bg-emerald-400 text-black' : 'text-gray-400 hover:text-white'
            }`}
          >
            EASY
          </button>
          <button
            type="button"
            onClick={() => onModeChange('pro')}
            disabled={project.safeLockEnabled}
            className={`h-6 px-2 rounded font-bold cursor-pointer ${
              isPro
                ? 'bg-sky-400 text-black'
                : project.safeLockEnabled
                  ? 'text-gray-600 cursor-not-allowed'
                  : 'text-gray-400 hover:text-white'
            }`}
          >
            PRO
          </button>
        </div>

        {/* Unified 3-Tab Library & Project Drawer Trigger */}
        <button
          type="button"
          onClick={() => onOpenLibraryDrawer('projects')}
          className="h-5 px-2.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 font-bold cursor-pointer transition-all"
        >
          📁 LIBRARY
        </button>

        {/* Menu Modal Trigger (holds Resample, WAV, MIDI, Eco, Safe Lock & New) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="h-5 px-2.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-bold cursor-pointer flex items-center gap-1"
          >
            <span>☰ MENU</span>
          </button>

          {menuOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
              onClick={() => setMenuOpen(false)}
            >
              <div
                className="max-w-md w-full rounded-xl border border-white/15 bg-[#151821] p-4 shadow-2xl text-left space-y-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <div>
                    <div className="text-xs font-bold text-white">{project.name}</div>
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
                        setMenuOpen(false);
                      }}
                      disabled={project.safeLockEnabled}
                      className="px-2 py-0.5 rounded bg-emerald-500/25 border border-emerald-500/40 text-[10px] font-studio-mono font-bold text-emerald-200 hover:bg-emerald-500/40 disabled:opacity-40 cursor-pointer"
                      title="Initialize a blank project"
                    >
                      📄 NEW EMPTY
                    </button>
                    <button
                      type="button"
                      onClick={() => setMenuOpen(false)}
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
                      onClick={() => setMenuOpen(false)}
                      className="text-xs text-gray-400 hover:text-white px-1.5 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Host Settings (Theme, Language, Fullscreen) matching Groovebox */}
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

                <div className="grid grid-cols-3 gap-1.5 font-studio-mono text-[10px]">
                  <button
                    type="button"
                    onClick={onToggleResampleToLibrary}
                    className={`py-1.5 px-2 rounded-lg font-bold border cursor-pointer ${
                      isResamplingToTrack
                        ? 'bg-rose-500 text-black border-rose-300 animate-pulse'
                        : 'bg-fuchsia-500/15 hover:bg-fuchsia-500/30 text-fuchsia-200 border-fuchsia-400/35'
                    }`}
                  >
                    {isResamplingToTrack ? '■ SAVE CHOP' : '🎙️ RESAMPLE'}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleWavRecord}
                    className={`py-1.5 px-2 rounded-lg font-bold border cursor-pointer ${
                      isWavRecording
                        ? 'bg-red-600 text-white border-red-400 animate-pulse'
                        : 'bg-white/5 hover:bg-white/10 text-gray-200 border-white/15'
                    }`}
                  >
                    {isWavRecording ? '■ STOP WAV' : '● REC WAV'}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleEco}
                    className={`py-1.5 px-2 rounded-lg font-bold border cursor-pointer ${
                      project.ecoMode
                        ? 'bg-lime-400 text-black border-lime-300'
                        : 'bg-white/5 hover:bg-white/10 text-gray-200 border-white/15'
                    }`}
                  >
                    🍃 ECO {project.ecoMode ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Row 4: Kid / Safe Lock (matches Groovebox) */}
                <div className="pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onPointerDown={startSafeHold}
                    onPointerUp={cancelSafeHold}
                    onPointerLeave={cancelSafeHold}
                    className={`relative w-full py-2 px-3 rounded-lg font-studio-mono text-xs font-bold border overflow-hidden cursor-pointer ${
                      project.safeLockEnabled
                        ? 'bg-amber-500/25 text-amber-200 border-amber-400/50'
                        : 'bg-white/5 hover:bg-white/10 text-gray-200 border-white/15'
                    }`}
                  >
                    {safeHoldProgress > 0 && (
                      <span
                        className="absolute inset-y-0 left-0 bg-amber-400/40"
                        style={{ width: `${safeHoldProgress}%` }}
                      />
                    )}
                    <span className="relative z-10">
                      {project.safeLockEnabled ? '🔒 HOLD 3s TO UNLOCK' : '🔓 SAFE LOCK'}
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
