/**
 * src/instruments/audio-arranger/components/TransportBar.tsx
 *
 * Top HUD Transport Bar for AUDIO ARRANGER maintaining 100% visual & ergonomic parity
 * with Groovebox v4 and Sampler Box v1.0:
 * - Play/Stop, Return-to-Zero, Mic Punch-In Record, !PANIC, Loop Toggle
 * - 60fps DOM-driven Time Readout (Bars.Beats.16ths / MM:SS.ms click-to-toggle)
 * - BPM + Tap Tempo, Time Signature, Snap-to-Grid, Tool Switcher (Select / Split / Auto Line)
 * - Undo/Redo, Zoom (- / + / FIT), Master Vol + Peak LED, Library Drawer, Quick WAV Bounce & Menu
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  useStudioHost,
  type StudioTheme,
} from '../../../core/StudioHostContext';
import {
  formatBarsBeatsSixteenths,
  formatMinutesSecondsMs,
  type ArrangerProject,
  type ArrangerToolMode,
  type SnapGridMode,
} from '../types';

export interface TransportBarProps {
  project: ArrangerProject;
  isPlaying: boolean;
  isMicRecording: boolean;
  micElapsedSec: number;
  micLevel: number;
  isLiveWavRecording: boolean;
  toolMode: ArrangerToolMode;
  hasSelection: boolean;
  hasClipboard: boolean;
  canUndo: boolean;
  canRedo: boolean;
  getPlayheadSec: () => number;
  getMasterAnalyser: () => AnalyserNode | null;
  onTogglePlay: () => void;
  onReturnToZero: () => void;
  onToggleMicRecord: () => void;
  onPanic: () => void;
  onToggleLoop: () => void;
  onToggleTimeDisplay: () => void;
  onBpmChange: (bpm: number) => void;
  onBeatsPerBarChange: (beatsPerBar: 3 | 4 | 6) => void;
  onSnapModeChange: (snap: SnapGridMode) => void;
  onToolModeChange: (tool: ArrangerToolMode) => void;
  onSplitAtPlayhead: () => void;
  onCutSelection: () => void;
  onCopySelection: () => void;
  onPasteAtPlayhead: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onMasterVolumeChange: (val: number) => void;
  onQuickExportWav: () => void;
  onOpenLibrary: () => void;
  onNewMultiTrack: () => void;
  onNewSingleClipEditor: () => void;
  onLoadDemoSession: () => void;
  onToggleLiveWavRecord: () => void;
  onToggleEco: () => void;
  onToggleSafeLock: () => void;
}

const SNAP_OPTIONS: { value: SnapGridMode; label: string }[] = [
  { value: 'bar', label: 'SNAP: BAR' },
  { value: '1/2', label: 'SNAP: 1/2' },
  { value: 'beat', label: 'SNAP: BEAT' },
  { value: '1/8', label: 'SNAP: 1/8' },
  { value: '1/16', label: 'SNAP: 1/16' },
  { value: '0.1s', label: 'SNAP: 0.1s' },
  { value: 'off', label: 'SNAP: OFF' },
];

export const TransportBar: React.FC<TransportBarProps> = ({
  project,
  isPlaying,
  isMicRecording,
  micElapsedSec,
  micLevel,
  isLiveWavRecording,
  toolMode,
  hasSelection,
  hasClipboard,
  canUndo,
  canRedo,
  getPlayheadSec,
  getMasterAnalyser,
  onTogglePlay,
  onReturnToZero,
  onToggleMicRecord,
  onPanic,
  onToggleLoop,
  onToggleTimeDisplay,
  onBpmChange,
  onBeatsPerBarChange,
  onSnapModeChange,
  onToolModeChange,
  onSplitAtPlayhead,
  onCutSelection,
  onCopySelection,
  onPasteAtPlayhead,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onUndo,
  onRedo,
  onMasterVolumeChange,
  onQuickExportWav,
  onOpenLibrary,
  onNewMultiTrack,
  onNewSingleClipEditor,
  onLoadDemoSession,
  onToggleLiveWavRecord,
  onToggleEco,
  onToggleSafeLock,
}) => {
  const host = useStudioHost();
  const [menuOpen, setMenuOpen] = useState(false);
  const [safeHoldProgress, setSafeHoldProgress] = useState(0);

  const timeSpanRef = useRef<HTMLSpanElement | null>(null);
  const peakLedRef = useRef<HTMLSpanElement | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const safeHoldTimerRef = useRef<number | null>(null);

  const latestTimeFmtRef = useRef({
    bpm: project.bpm,
    beatsPerBar: project.beatsPerBar,
    timeDisplay: project.timeDisplay,
    getPlayheadSec,
  });
  useEffect(() => {
    latestTimeFmtRef.current = {
      bpm: project.bpm,
      beatsPerBar: project.beatsPerBar,
      timeDisplay: project.timeDisplay,
      getPlayheadSec,
    };
  }, [project.bpm, project.beatsPerBar, project.timeDisplay, getPlayheadSec]);

  // 60fps zero-React-rerender timecode display
  useEffect(() => {
    let rafId = 0;
    const updateCounter = () => {
      const el = timeSpanRef.current;
      if (el) {
        const { bpm, beatsPerBar, timeDisplay, getPlayheadSec: readSec } =
          latestTimeFmtRef.current;
        const sec = readSec();
        const nextText =
          timeDisplay === 'bars'
            ? formatBarsBeatsSixteenths(sec, bpm, beatsPerBar)
            : formatMinutesSecondsMs(sec);
        if (el.textContent !== nextText) {
          el.textContent = nextText;
        }
      }
      rafId = window.requestAnimationFrame(updateCounter);
    };
    rafId = window.requestAnimationFrame(updateCounter);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Master Output Peak LED
  useEffect(() => {
    const led = peakLedRef.current;
    if (!isPlaying) {
      if (led) {
        led.style.backgroundColor = 'rgba(255,255,255,0.2)';
        led.style.boxShadow = 'none';
      }
      return;
    }
    const buf = new Float32Array(256);
    const timer = window.setInterval(() => {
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
      } else if (pk >= 0.03) {
        el.style.backgroundColor = '#A855F7';
        el.style.boxShadow = '0 0 5px #A855F7';
      } else {
        el.style.backgroundColor = 'rgba(255,255,255,0.2)';
        el.style.boxShadow = 'none';
      }
    }, 80);
    return () => window.clearInterval(timer);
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

  return (
    <header className="min-h-10 h-auto py-1 shrink-0 border-b border-white/10 bg-[#12151E] px-2 sm:px-2.5 flex flex-wrap items-center justify-between gap-1.5 relative z-30">
      {/* Left Cluster: Transport, Mic Rec, Loop, Timecode, BPM, Meter, Snap & Tools */}
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onReturnToZero}
          title="Return Playhead to Start (Home / W)"
          className="h-7 px-2 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-gray-200 font-studio-mono text-[10px] font-bold cursor-pointer"
        >
          ⏮
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          title="Play / Pause Arrangement (Spacebar)"
          className={`box-border inline-grid place-items-center h-7 px-3 rounded-md border font-studio-mono text-[10px] font-bold tracking-wider leading-none transition-all cursor-pointer ${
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

        <button
          type="button"
          onClick={onToggleMicRecord}
          title="Record Microphone Take onto Armed/Focused Track at Playhead"
          className={`h-7 px-2.5 rounded-md font-studio-mono text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 border ${
            isMicRecording
              ? 'bg-rose-500 text-black border-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.65)] animate-pulse'
              : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
          }`}
        >
          <span>
            {isMicRecording
              ? `● REC ${micElapsedSec.toFixed(1)}s`
              : '● REC'}
          </span>
          {isMicRecording && (
            <span
              className="w-1.5 h-3 rounded-xs bg-black/50 overflow-hidden flex items-end"
              title="Mic Level"
            >
              <span
                className="w-full bg-white"
                style={{ height: `${Math.round(micLevel * 100)}%` }}
              />
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onPanic}
          title="Silence All Voices & Flush FX (!PANIC)"
          className="h-7 px-2 rounded-md bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 text-rose-300 font-studio-mono text-[9.5px] font-bold cursor-pointer"
        >
          !PANIC
        </button>

        <button
          type="button"
          onClick={onToggleLoop}
          title="Toggle Loop Region Cycle (Shortcut: L)"
          className={`h-7 px-2 rounded-md font-studio-mono text-[9.5px] font-bold border transition-all cursor-pointer ${
            project.loopEnabled
              ? 'bg-purple-400 text-black border-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.45)]'
              : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
          }`}
        >
          🔁 LOOP
        </button>

        {/* Clickable Digital Position Counter */}
        <button
          type="button"
          onClick={onToggleTimeDisplay}
          title="Click to toggle Bars.Beats.16ths vs MM:SS.ms Timecode"
          className="h-7 px-2.5 rounded-md bg-black/60 hover:bg-black/80 border border-purple-400/35 font-studio-mono text-[11px] font-bold text-purple-300 tracking-wider cursor-pointer flex items-center gap-1.5"
        >
          <span ref={timeSpanRef}>001.1.1</span>
          <span className="text-[8px] text-gray-400 uppercase">
            {project.timeDisplay === 'bars' ? 'BAR' : 'SEC'}
          </span>
        </button>

        {/* BPM + Tap + Meter */}
        <div className="flex items-center bg-black/45 rounded-md border border-white/10 h-7 px-1.5 gap-1 font-studio-mono text-[10px]">
          <span className="text-gray-400">BPM</span>
          <input
            type="number"
            min={40}
            max={240}
            value={project.bpm}
            onChange={(e) =>
              onBpmChange(
                Math.max(40, Math.min(240, Number(e.target.value) || 120))
              )
            }
            className="w-11 bg-transparent text-purple-300 font-bold text-center focus:outline-none"
          />
          <button
            type="button"
            onClick={handleTapTempo}
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9px] font-bold text-gray-200 cursor-pointer"
          >
            TAP
          </button>
          <select
            aria-label="Time Signature"
            value={project.beatsPerBar}
            onChange={(e) =>
              onBeatsPerBarChange(Number(e.target.value) as 3 | 4 | 6)
            }
            className="h-5 rounded px-1 text-[9px] font-bold cursor-pointer border border-white/10"
          >
            <option value={4}>4/4</option>
            <option value={3}>3/4</option>
            <option value={6}>6/8</option>
          </select>
        </div>

        {/* Snap Grid */}
        <select
          aria-label="Timeline Snap Grid"
          value={project.snapMode}
          onChange={(e) => onSnapModeChange(e.target.value as SnapGridMode)}
          title="Snap-to-Grid interval (Hold Alt while dragging clips to bypass snap)"
          className="h-7 rounded-md border border-white/10 px-1.5 font-studio-mono text-[9.5px] font-bold cursor-pointer"
        >
          {SNAP_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Editing Tool Selector + Cut/Copy/Paste/Split Actions */}
        <div className="flex items-center bg-black/50 p-0.5 rounded-md border border-white/15 font-studio-mono text-[9.5px]">
          {(
            [
              {
                id: 'select',
                label: '🖱️ MOVE',
                title: 'Move, Trim, Fade & Loop Clips (Shortcut: 1)',
              },
              {
                id: 'range',
                label: '⌶ SELECT',
                title:
                  'Drag across waveform to highlight a section for Cut (Ctrl+X), Copy (Ctrl+C), Paste (Ctrl+V) & Delete (Shortcut: 2)',
              },
              {
                id: 'split',
                label: '✂️ RAZOR',
                title: 'Click any clip to split/slice at cursor (Shortcut: 3)',
              },
              {
                id: 'automation',
                label: '📈 LINE',
                title: 'Show & Edit Track Volume Automation Lines (Shortcut: 4)',
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onToolModeChange(t.id)}
              title={t.title}
              className={`h-6 px-2 rounded font-bold cursor-pointer transition-all ${
                toolMode === t.id
                  ? t.id === 'range'
                    ? 'bg-cyan-400 text-black shadow'
                    : 'bg-purple-400 text-black shadow'
                  : 'text-gray-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Split Selected Clip (or Focused Track Clip) at Playhead (Shortcut: S)"
            className="h-6 px-1.5 ml-0.5 rounded bg-white/5 hover:bg-purple-500/25 text-purple-200 border-l border-white/10 font-bold cursor-pointer"
          >
            SPLIT
          </button>
          <button
            type="button"
            disabled={!hasSelection}
            onClick={onCutSelection}
            title="Cut Highlighted Range or Selected Clip (Ctrl+X)"
            className="h-6 px-1.5 rounded hover:bg-cyan-500/20 text-cyan-200 disabled:opacity-35 font-bold cursor-pointer"
          >
            CUT
          </button>
          <button
            type="button"
            disabled={!hasSelection}
            onClick={onCopySelection}
            title="Copy Highlighted Range or Selected Clip (Ctrl+C)"
            className="h-6 px-1.5 rounded hover:bg-cyan-500/20 text-cyan-200 disabled:opacity-35 font-bold cursor-pointer"
          >
            COPY
          </button>
          <button
            type="button"
            disabled={!hasClipboard}
            onClick={onPasteAtPlayhead}
            title="Paste Clipboard at Playhead (Ctrl+V)"
            className="h-6 px-1.5 rounded hover:bg-emerald-500/20 text-emerald-200 disabled:opacity-35 font-bold cursor-pointer"
          >
            PASTE
          </button>
        </div>
      </div>

      {/* Right Cluster: Undo/Redo, Zoom, Master Vol, Library, Bounce & Menu */}
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 font-studio-mono text-[9.5px]">
        {/* Undo / Redo */}
        <div className="flex items-center bg-black/45 rounded-md border border-white/10 h-7 overflow-hidden">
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
            title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
            className="h-full px-2 border-l border-white/10 font-bold disabled:opacity-35 hover:bg-white/10 cursor-pointer"
          >
            ↷
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center bg-black/45 rounded-md border border-white/10 h-7 overflow-hidden">
          <button
            type="button"
            onClick={onZoomOut}
            title="Zoom Out Timeline (-)"
            className="h-full px-2 font-bold hover:bg-white/10 cursor-pointer"
          >
            −
          </button>
          <button
            type="button"
            onClick={onZoomFit}
            title="Zoom to Fit Arrangement"
            className="h-full px-1.5 border-x border-white/10 font-bold text-gray-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            FIT
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            title="Zoom In Timeline (+)"
            className="h-full px-2 font-bold hover:bg-white/10 cursor-pointer"
          >
            +
          </button>
        </div>

        {/* Master Output Volume + Peak LED */}
        <div
          className="hidden xl:flex items-center gap-1.5 bg-black/45 rounded-md border border-white/10 h-7 px-2"
          title="Master Output Volume"
        >
          <span className="text-gray-400 font-bold">VOL</span>
          <input
            type="range"
            aria-label="Master Volume"
            min={0}
            max={1}
            step={0.01}
            value={project.master.volume}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            className="w-16 accent-purple-400 cursor-pointer"
          />
          <span
            ref={peakLedRef}
            title="Master Output Peak LED"
            className="w-2 h-2 rounded-full shrink-0 bg-white/20"
          />
        </div>

        {/* Library & Project Drawer */}
        <button
          type="button"
          onClick={onOpenLibrary}
          className="h-7 px-2.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 font-bold cursor-pointer transition-all"
        >
          📁 LIBRARY
        </button>

        {/* 1-Click WAV Export */}
        <button
          type="button"
          onClick={onQuickExportWav}
          title="Bounce Arrangement to 16-bit 48kHz Stereo WAV"
          className="h-7 px-2.5 rounded-md bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/45 text-purple-200 font-bold cursor-pointer transition-all"
        >
          💾 WAV
        </button>

        {/* Menu Modal Trigger */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="h-7 px-2.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-bold cursor-pointer flex items-center gap-1"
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
                    <div className="text-xs font-bold text-white">
                      {project.name}
                    </div>
                    <div className="text-[10px] font-studio-mono text-gray-400">
                      AUDIO ARRANGER • 48kHz Non-Destructive Engine
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="text-xs text-gray-400 hover:text-white px-1.5 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* Quick Session Templates */}
                <div className="grid grid-cols-3 gap-1.5 font-studio-mono text-[10px]">
                  <button
                    type="button"
                    disabled={project.safeLockEnabled}
                    onClick={() => {
                      onNewSingleClipEditor();
                      setMenuOpen(false);
                    }}
                    className="py-2 px-2 rounded-lg bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/40 text-purple-200 font-bold disabled:opacity-40 cursor-pointer"
                    title="Audacity-style 1-track workspace for editing and exporting a single audio clip"
                  >
                    🎙️ 1-CLIP EDIT
                  </button>
                  <button
                    type="button"
                    disabled={project.safeLockEnabled}
                    onClick={() => {
                      onNewMultiTrack();
                      setMenuOpen(false);
                    }}
                    className="py-2 px-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 font-bold disabled:opacity-40 cursor-pointer"
                    title="Initialize a blank 4-track arrangement"
                  >
                    📄 NEW EMPTY
                  </button>
                  <button
                    type="button"
                    disabled={project.safeLockEnabled}
                    onClick={() => {
                      onLoadDemoSession();
                      setMenuOpen(false);
                    }}
                    className="py-2 px-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    🎬 DEMO SONG
                  </button>
                </div>

                {/* Studio Host Settings (Theme, Language, Fullscreen) */}
                {host && (
                  <div className="grid grid-cols-3 gap-1.5 font-studio-mono text-[10px] bg-black/35 p-2 rounded-lg border border-white/10">
                    <select
                      aria-label="Color Theme"
                      value={host.theme}
                      onChange={(e) =>
                        host.setTheme(e.target.value as StudioTheme)
                      }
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

                {/* Live WAV Capture & Eco Mode */}
                <div className="grid grid-cols-2 gap-1.5 font-studio-mono text-[10px]">
                  <button
                    type="button"
                    onClick={onToggleLiveWavRecord}
                    className={`py-1.5 px-2 rounded-lg font-bold border cursor-pointer ${
                      isLiveWavRecording
                        ? 'bg-red-600 text-white border-red-400 animate-pulse'
                        : 'bg-white/5 hover:bg-white/10 text-gray-200 border-white/15'
                    }`}
                  >
                    {isLiveWavRecording ? '■ STOP LIVE WAV' : '● LIVE REC WAV'}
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

                {/* Safe Lock */}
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
                      {project.safeLockEnabled
                        ? '🔒 HOLD 3s TO UNLOCK'
                        : '🔓 SAFE LOCK'}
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
