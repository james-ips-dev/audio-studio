/**
 * src/instruments/sample-groovebox/components/tabs/PerformanceTab.tsx
 *
 * Exact Visual & Functional Match to Groovebox v4's `PerformanceTab.tsx`:
 * - Left/Center (`md:col-span-7 xl:col-span-8`): 8 Track Columns + Rightmost `▶ {patId}` Master Scene Column,
 *   flex-stretched row heights, `SCENES` (4/8/12/16), `QUANT`, `LEGATO LOCK`, flashing queued pads (`animate-pulse`),
 *   and `🔇` mute toggle on active pads.
 * - Right (`md:col-span-5 xl:col-span-4`): 3-Tab Isolated Performance Deck (`⚡ FX`, `🎚️ MIXER`, `🌀 KAOSS`),
 *   with Dual-Deck A/B Crossfader, 5 Punch-In FX Pads, `🔥 BUILD & DROP`, `⚡ FILL`, and `📸 CAPTURE TO SONG`.
 */

import React, { useEffect, useRef, useState } from 'react';
import { BipolarPanSlider } from '../../../../shared-ui/BipolarPanSlider';
import type {
  PerformanceMixerOverrides,
  SampleGrooveboxEngine,
} from '../../audio/SampleGrooveboxEngine';
import { PATTERN_BANK_IDS } from '../../presets/factoryProjects';
import {
  KAOSS_DEST_OPTIONS,
  type CrossfadeCurveMode,
  type KaossAxisDest,
  type LaunchQuantize,
  type PunchInFxType,
  type SamplerGrooveboxProject,
} from '../../types';
import { VerticalFader } from './MixerFxTab';

export interface PerformanceTabProps {
  project: SamplerGrooveboxProject;
  engine: SampleGrooveboxEngine;
  isExpanded?: boolean;
  onLaunchTrackClip: (trackIndex: number, patternId: string) => void | Promise<void>;
  onLaunchMasterScene: (patternId: string) => void | Promise<void>;
  onUpdatePerformance: (
    updater: (
      prev: SamplerGrooveboxProject['performance']
    ) => SamplerGrooveboxProject['performance']
  ) => void;
  onCaptureCombinationToSong: () => void;
}

const PUNCH_IN_FX_PADS: { id: PunchInFxType; label: string; color: string }[] = [
  { id: 'tape-stop', label: '🛑 TAPE STOP', color: '#F43F5E' },
  { id: 'beat-repeat', label: '🔁 BEAT REPEAT', color: '#F59E0B' },
  { id: 'dub-wash', label: '🌊 DUB WASH OUT', color: '#38BDF8' },
  { id: 'sub-drop', label: '💣 808 SUB DROP', color: '#A855F7' },
  { id: 'hpf-riser', label: '🚀 HPF RISER', color: '#34D399' },
];

const BEGINNER_SCENE_OPTIONS: { count: 4 | 8 | 12 | 16; label: string }[] = [
  { count: 4, label: '4 (A)' },
  { count: 8, label: '8 (A+B)' },
  { count: 12, label: '12 (A-C)' },
  { count: 16, label: '16 (A-D)' },
];

const PRO_SCENE_OPTIONS: { count: 8 | 12 | 16; label: string }[] = [
  { count: 8, label: '8 (A+B)' },
  { count: 12, label: '12 (A-C)' },
  { count: 16, label: '16 (A-D)' },
];

type PerfRightSubTab = 'fx' | 'mixer' | 'kaoss';

function createDefaultPerfMixer(): PerformanceMixerOverrides {
  return {
    volumes: Array(8).fill(0.8),
    pans: Array(8).fill(0),
    reverbSends: Array(8).fill(0),
    mutes: Array(8).fill(false),
    solos: Array(8).fill(false),
  };
}

export const PerformanceTab: React.FC<PerformanceTabProps> = ({
  project,
  engine,
  isExpanded = false,
  onLaunchTrackClip,
  onLaunchMasterScene,
  onUpdatePerformance,
  onCaptureCombinationToSong,
}) => {
  const isPro = project.mode === 'pro';
  const perf = project.performance;

  const [rightTab, setRightTab] = useState<PerfRightSubTab>('fx');
  const [isMixerFullWidth, setIsMixerFullWidth] = useState<boolean>(false);
  const mixerFullActive = rightTab === 'mixer' && isMixerFullWidth;

  // Performance Snapshots (S1-S4): instant recall of clip selection + perf-mixer state
  const [snapshots, setSnapshots] = useState<
    ({ activeTrackPatterns: string[]; perfMixer: PerformanceMixerOverrides } | null)[]
  >([null, null, null, null]);
  const [snapshotSaveMode, setSnapshotSaveMode] = useState<boolean>(false);

  // Performance-only isolated Mixer state (never alters main Mixer tab)
  const [perfMixer, setPerfMixer] = useState<PerformanceMixerOverrides>(
    createDefaultPerfMixer
  );
  const vuBarRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Performance-only isolated Kaoss Pad state (never alters main Kaoss tab)
  const [perfKaossAll, setPerfKaossAll] = useState<boolean>(true);
  const [perfKaossTargets, setPerfKaossTargets] = useState<number[]>([
    0, 1, 2, 3, 4, 5, 6, 7,
  ]);
  const [perfKaossXDest, setPerfKaossXDest] = useState<KaossAxisDest>('cutoff');
  const [perfKaossYDest, setPerfKaossYDest] =
    useState<KaossAxisDest>('sampleStart');
  const [perfKaossHold, setPerfKaossHold] = useState<boolean>(false);
  const [perfKaossCoords, setPerfKaossCoords] = useState<{
    x: number;
    y: number;
  }>({ x: 0.5, y: 0.5 });

  const perfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const perfPointerDownRef = useRef<boolean>(false);
  const perfTrailRef = useRef<{ x: number; y: number; alpha: number }[]>([]);
  const perfCoordsRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const perfReadoutRef = useRef<HTMLSpanElement | null>(null);
  const startKaossAnimRef = useRef<(() => void) | null>(null);

  // Sync Performance Mixer overrides to engine (only effective while activeTab === 'performance')
  useEffect(() => {
    engine.setPerformanceMixerOverrides(perfMixer);
  }, [engine, perfMixer]);

  // Clear isolated Performance overrides cleanly on unmount
  useEffect(() => {
    return () => {
      engine.setPerfKaossWarp(null);
      engine.setPerformanceMixerOverrides(null);
    };
  }, [engine]);

  // Live VU meter polling via direct DOM refs (zero React re-renders of the 144-pad matrix)
  useEffect(() => {
    if (rightTab !== 'mixer') return;
    const buf = new Float32Array(8);
    const updateBars = () => {
      engine.getTrackLevels(buf);
      for (let i = 0; i < 8; i++) {
        const el = vuBarRefs.current[i];
        if (!el) continue;
        const vu = buf[i] || 0;
        el.style.height = `${Math.min(100, Math.round(vu * 100))}%`;
        el.style.background =
          vu > 0.85 ? '#F43F5E' : (project.tracks[i]?.color ?? '#38BDF8');
      }
    };
    updateBars();
    const interval = window.setInterval(
      updateBars,
      project.ecoMode ? 80 : 45
    );
    return () => window.clearInterval(interval);
  }, [engine, rightTab, project.ecoMode, project.tracks]);

  // Render glowing Kaoss X/Y trail on demand (pauses rAF automatically when idle)
  useEffect(() => {
    if (rightTab !== 'kaoss') {
      startKaossAnimRef.current = null;
      return;
    }
    const canvas = perfCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    const drawFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#090B10';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo((w * i) / 4, 0);
        ctx.lineTo((w * i) / 4, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, (h * i) / 4);
        ctx.lineTo(w, (h * i) / 4);
        ctx.stroke();
      }

      const pts = perfTrailRef.current;
      for (let i = pts.length - 1; i >= 0; i--) {
        const pt = pts[i];
        ctx.beginPath();
        ctx.arc(pt.x * w, (1 - pt.y) * h, 5 + pt.alpha * 9, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(244, 63, 94, ${pt.alpha * 0.48})`;
        ctx.fill();
        if (!perfKaossHold) {
          pt.alpha -= 0.04;
          if (pt.alpha <= 0) pts.splice(i, 1);
        }
      }

      if (
        perfPointerDownRef.current ||
        (!perfKaossHold && pts.length > 0)
      ) {
        rafId = requestAnimationFrame(drawFrame);
      } else {
        rafId = null;
      }
    };

    startKaossAnimRef.current = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };
    drawFrame();

    return () => {
      startKaossAnimRef.current = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [rightTab, perfKaossHold]);

  const activeKaossTargets = perfKaossAll
    ? [0, 1, 2, 3, 4, 5, 6, 7]
    : perfKaossTargets;

  // Keep held Performance Kaoss warp updated if target buttons or X/Y dropdowns change
  useEffect(() => {
    if (!perfKaossHold) return;
    engine.setPerfKaossWarp({
      x: perfKaossCoords.x,
      y: perfKaossCoords.y,
      targets: perfKaossAll ? [0, 1, 2, 3, 4, 5, 6, 7] : perfKaossTargets,
      master: perfKaossAll,
      xDest: perfKaossXDest,
      yDest: perfKaossYDest,
    });
  }, [
    engine,
    perfKaossHold,
    perfKaossCoords.x,
    perfKaossCoords.y,
    perfKaossAll,
    perfKaossTargets,
    perfKaossXDest,
    perfKaossYDest,
  ]);

  const applyPerfKaossPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y =
      1 - Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    perfCoordsRef.current = { x, y };
    if (perfReadoutRef.current) {
      perfReadoutRef.current.textContent = `X:${Math.round(x * 100)}% • Y:${Math.round(y * 100)}%`;
    }
    perfTrailRef.current.push({ x, y, alpha: 1 });
    if (perfTrailRef.current.length > 28) perfTrailRef.current.shift();
    startKaossAnimRef.current?.();

    engine.setPerfKaossWarp({
      x,
      y,
      targets: activeKaossTargets,
      master: perfKaossAll,
      xDest: perfKaossXDest,
      yDest: perfKaossYDest,
    });
  };

  const togglePerfKaossTrack = (idx: number) => {
    if (perfKaossAll) {
      setPerfKaossAll(false);
      setPerfKaossTargets([idx]);
      return;
    }
    const exists = perfKaossTargets.includes(idx);
    const next = exists
      ? perfKaossTargets.filter((i) => i !== idx)
      : [...perfKaossTargets, idx];
    setPerfKaossTargets(next);
  };

  const rawSceneCount = perf.sceneCount ?? 8;
  const effectiveSceneCount: 4 | 8 | 12 | 16 = isPro
    ? rawSceneCount < 8
      ? 8
      : (rawSceneCount as 8 | 12 | 16)
    : rawSceneCount;

  const visibleRows = PATTERN_BANK_IDS.slice(0, effectiveSceneCount);
  const sceneOptions = isPro ? PRO_SCENE_OPTIONS : BEGINNER_SCENE_OPTIONS;
  const needsScroll = effectiveSceneCount > 8;

  // Keyboard shortcuts: 1-8 launch Master Scenes (Shift+1-8 for rows 9-16)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key >= '1' && e.key <= '8') {
        const idx = (e.shiftKey ? 8 : 0) + (Number(e.key) - 1);
        const patId = visibleRows[idx];
        if (patId) {
          e.preventDefault();
          void onLaunchMasterScene(patId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visibleRows, onLaunchMasterScene]);

  const handleSnapshotClick = (slotIdx: number, shiftKey: boolean) => {
    if (snapshotSaveMode || shiftKey) {
      setSnapshots((prev) =>
        prev.map((s, i) =>
          i === slotIdx
            ? {
                activeTrackPatterns: [...perf.activeTrackPatterns],
                perfMixer: {
                  volumes: [...perfMixer.volumes],
                  pans: [...perfMixer.pans],
                  reverbSends: [...perfMixer.reverbSends],
                  mutes: [...perfMixer.mutes],
                  solos: [...perfMixer.solos],
                },
              }
            : s
        )
      );
      setSnapshotSaveMode(false);
      return;
    }
    const snap = snapshots[slotIdx];
    if (!snap) return;
    setPerfMixer(snap.perfMixer);
    onUpdatePerformance((prev) => ({
      ...prev,
      activeTrackPatterns: [...snap.activeTrackPatterns],
      queuedTrackPatterns: Array(8).fill(null),
    }));
  };

  const posPct = Math.round(perf.crossfaderPosition * 100);
  const deckAPct = Math.round((1 - perf.crossfaderPosition) * 100);
  const deckBPct = Math.round(perf.crossfaderPosition * 100);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 h-full min-h-0 overflow-hidden">
      {/* Left/Center: Per-Track Clip Launch Matrix + Master Scene Launch Column */}
      {!mixerFullActive && (
        <div className="studio-module-seq md:col-span-7 xl:col-span-8 rounded-xl border border-white/10 bg-[#151821] p-1.5 flex flex-col justify-between h-full min-h-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 shrink-0">
          <span className="font-studio-mono text-[10px] font-bold uppercase text-rose-400">
            {isPro
              ? `8×${effectiveSceneCount} PER-TRACK LIVE CLIP LAUNCH MATRIX`
              : `LIVE REMIX BOARD (${effectiveSceneCount} SCENES)`}
          </span>

          <div className="flex flex-wrap items-center gap-2 font-studio-mono text-[10px]">
            {/* Scene Count Selector next to QUANT */}
            <div className="flex items-center gap-0.5 bg-black/50 p-0.5 rounded border border-white/15">
              <span className="text-gray-400 px-1 text-[9px]">SCENES:</span>
              {sceneOptions.map((opt) => (
                <button
                  key={opt.count}
                  type="button"
                  onClick={() =>
                    onUpdatePerformance((prev) => ({
                      ...prev,
                      sceneCount: opt.count,
                    }))
                  }
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                    effectiveSceneCount === opt.count
                      ? 'bg-rose-400 text-black'
                      : 'text-gray-300 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1">
              <span className="text-gray-400">QUANT:</span>
              <select
                value={perf.launchQuantize}
                onChange={(e) => {
                  const launchQuantize = e.target.value as LaunchQuantize;
                  onUpdatePerformance((prev) => ({ ...prev, launchQuantize }));
                }}
                className="bg-black/60 text-white rounded border border-white/15 px-1.5 py-0.5 cursor-pointer"
              >
                <option value="immediate" className="bg-[#12151E]">
                  IMMEDIATE
                </option>
                <option value="1/16" className="bg-[#12151E]">
                  1/16 STEP
                </option>
                <option value="1-beat" className="bg-[#12151E]">
                  1 BEAT
                </option>
                <option value="1-bar" className="bg-[#12151E]">
                  1 BAR
                </option>
                <option value="2-bars" className="bg-[#12151E]">
                  2 BARS
                </option>
              </select>
            </label>

            {isPro && (
              <button
                type="button"
                onClick={() =>
                  onUpdatePerformance((prev) => ({
                    ...prev,
                    legatoPhaseLock: !prev.legatoPhaseLock,
                  }))
                }
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  perf.legatoPhaseLock
                    ? 'bg-emerald-400 text-black'
                    : 'bg-white/10 text-gray-400'
                }`}
              >
                LEGATO LOCK
              </button>
            )}
          </div>
        </div>

        {/* Clip Launch Grid: 8 Track Columns + 1 Master Scene Column */}
        <div
          className={`flex-1 flex flex-col gap-1 min-h-0 ${
            needsScroll
              ? 'overflow-y-auto pr-1 justify-start'
              : 'overflow-y-visible justify-between'
          }`}
        >
          {visibleRows.map((patId) => (
            <div
              key={patId}
              className={`grid grid-cols-9 gap-1 items-stretch ${
                needsScroll ? 'shrink-0' : 'flex-1'
              }`}
            >
              {project.tracks.map((trk) => {
                const isActive = perf.activeTrackPatterns[trk.index] === patId;
                const isQueued = perf.queuedTrackPatterns[trk.index] === patId;
                const isActiveMuted = isActive && trk.mixer.mute;
                const isDeckA = perf.deckA[trk.index] === patId;
                const isDeckB = perf.deckB[trk.index] === patId;

                return (
                  <button
                    key={trk.index}
                    type="button"
                    onClick={() => void onLaunchTrackClip(trk.index, patId)}
                    title={
                      isActive
                        ? trk.mixer.mute
                          ? 'Click active pad to unmute track'
                          : 'Click active pad to mute track'
                        : isQueued
                          ? 'Queued for next bar — click to cancel'
                          : `Launch ${trk.name} ${patId}`
                    }
                    style={{
                      backgroundColor: isActiveMuted
                        ? 'rgba(244,63,94,0.18)'
                        : isActive
                          ? trk.color
                          : isQueued
                            ? `${trk.color}70`
                            : 'rgba(255,255,255,0.05)',
                      borderColor: isActiveMuted
                        ? '#F43F5E'
                        : isActive || isQueued
                          ? '#FFFFFF'
                          : `${trk.color}44`,
                    }}
                    className={`relative px-1 rounded border font-studio-mono text-[9px] font-bold truncate transition-all cursor-pointer flex items-center justify-center ${
                      isExpanded ? 'min-h-[42px] py-2' : 'py-1'
                    } ${
                      isActiveMuted
                        ? 'text-rose-300 opacity-75 line-through'
                        : isActive
                          ? 'text-black shadow'
                          : isQueued
                            ? 'text-white animate-pulse'
                            : 'text-gray-300 hover:bg-white/10'
                    }`}
                  >
                    {isDeckA && (
                      <span className="absolute top-0.5 left-0.5 px-0.5 rounded bg-sky-500/80 text-black text-[6.5px] leading-none font-extrabold">
                        A
                      </span>
                    )}
                    {isDeckB && (
                      <span className="absolute top-0.5 right-0.5 px-0.5 rounded bg-rose-500/80 text-black text-[6.5px] leading-none font-extrabold">
                        B
                      </span>
                    )}
                    {isActiveMuted ? '🔇 ' : ''}
                    {trk.name.slice(0, 4)} • {patId}
                  </button>
                );
              })}

              {/* Master Scene Launch Button (also starts playback if stopped) */}
              <button
                type="button"
                onClick={() => void onLaunchMasterScene(patId)}
                title={`Play Scene ${patId} across all 8 tracks`}
                className={`px-1.5 rounded bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-black border border-rose-500/40 font-studio-mono text-[9px] font-bold cursor-pointer transition-colors flex items-center justify-center ${
                  isExpanded ? 'min-h-[42px] py-2' : 'py-1'
                }`}
              >
                ▶ {patId}
              </button>
            </div>
          ))}
        </div>
        </div>
      )}

      {/* Right: 3-Tab Isolated Performance Deck (`FX`, `MIXER`, `KAOSS`) */}
      <div
        className={`studio-module-fx rounded-xl border border-white/10 bg-[#151821] p-1.5 flex flex-col justify-between gap-1.5 h-full min-h-0 overflow-hidden ${
          mixerFullActive ? 'md:col-span-12' : 'md:col-span-5 xl:col-span-4'
        }`}
      >
        {/* 3-Tab Switcher Header */}
        <div className="flex items-center justify-between gap-1 bg-black/45 p-1 rounded-lg border border-white/10 font-studio-mono text-[9.5px] shrink-0">
          <button
            type="button"
            onClick={() => setRightTab('fx')}
            className={`flex-1 py-1 rounded font-bold cursor-pointer transition-colors ${
              rightTab === 'fx'
                ? 'bg-rose-500 text-black shadow'
                : 'text-gray-300 hover:bg-white/10'
            }`}
          >
            ⚡ FX
          </button>
          <button
            type="button"
            onClick={() => setRightTab('mixer')}
            className={`flex-1 py-1 px-1.5 rounded font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5 ${
              rightTab === 'mixer'
                ? 'bg-sky-400 text-black shadow'
                : 'text-gray-300 hover:bg-white/10'
            }`}
          >
            <span>🎚️ MIXER</span>
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                setRightTab('mixer');
                setIsMixerFullWidth((v) => !v);
              }}
              title={
                isMixerFullWidth
                  ? 'Return Performance Mixer to normal split width'
                  : 'Expand Performance Mixer to full width'
              }
              className={`px-1 rounded text-[9px] leading-tight border transition-colors ${
                rightTab === 'mixer'
                  ? isMixerFullWidth
                    ? 'bg-black/20 border-black/30 text-black hover:bg-black/30'
                    : 'bg-black/10 border-black/20 text-black/80 hover:bg-black/20'
                  : 'bg-white/10 border-white/15 text-gray-200 hover:bg-white/20'
              }`}
            >
              {isMixerFullWidth ? '◧' : '⤢'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setRightTab('kaoss')}
            className={`flex-1 py-1 rounded font-bold cursor-pointer transition-colors ${
              rightTab === 'kaoss'
                ? 'bg-purple-400 text-black shadow'
                : 'text-gray-300 hover:bg-white/10'
            }`}
          >
            🌀 KAOSS
          </button>
        </div>

        {/* Performance Snapshots (S1-S4) */}
        <div className="flex items-center gap-1 font-studio-mono text-[8.5px] shrink-0">
          <button
            type="button"
            onClick={() => setSnapshotSaveMode((v) => !v)}
            className={`px-1.5 py-0.5 rounded border font-bold cursor-pointer ${
              snapshotSaveMode
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-white/5 text-gray-400 border-white/10 hover:text-white'
            }`}
            title="Toggle Save Mode (or Shift+Click any S1-S4 slot to save current clips & perf-mixer)"
          >
            {snapshotSaveMode ? '💾 PICK SLOT' : '💾 SNAP'}
          </button>
          {[0, 1, 2, 3].map((slotIdx) => {
            const hasSnap = Boolean(snapshots[slotIdx]);
            return (
              <button
                key={slotIdx}
                type="button"
                onClick={(e) => handleSnapshotClick(slotIdx, e.shiftKey)}
                className={`flex-1 py-0.5 rounded border font-bold cursor-pointer transition-colors ${
                  snapshotSaveMode
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-400 hover:text-black'
                    : hasSnap
                      ? 'bg-sky-500/20 border-sky-400/45 text-sky-200 hover:bg-sky-400 hover:text-black'
                      : 'bg-black/35 border-white/10 text-gray-500'
                }`}
                title={
                  snapshotSaveMode
                    ? `Save current Performance state to S${slotIdx + 1}`
                    : hasSnap
                      ? `Recall Snapshot S${slotIdx + 1} (Shift+Click to overwrite)`
                      : `Empty Snapshot S${slotIdx + 1} (Click 💾 SNAP or Shift+Click to save)`
                }
              >
                S{slotIdx + 1}
              </button>
            );
          })}
        </div>

        {/* SUB-TAB 1: FX (Dual-Deck A/B Crossfader, Punch-In FX Pads & Capture to Song) */}
        {rightTab === 'fx' && (
          <div className="flex-1 flex flex-col justify-between gap-2 min-h-0">
            {/* Dual-Deck A/B Pattern Crossfader */}
            <div
              className={`bg-black/35 rounded-lg border border-white/10 space-y-2 shrink-0 ${
                isExpanded ? 'p-3' : 'p-2'
              }`}
            >
              <div className="flex items-center justify-between font-studio-mono text-[10px]">
                <span className="text-sky-300 font-bold">
                  DUAL-DECK A/B CROSSFADER
                </span>
                <select
                  aria-label="Crossfade Curve Mode"
                  value={perf.crossfadeMode}
                  onChange={(e) => {
                    const crossfadeMode = e.target.value as CrossfadeCurveMode;
                    onUpdatePerformance((prev) => ({
                      ...prev,
                      crossfadeMode,
                    }));
                  }}
                  className="bg-black/60 text-amber-300 rounded border border-white/15 px-1.5 py-0.5 text-[9px] cursor-pointer"
                >
                  <option value="dj-eq-blend" className="bg-[#12151E]">
                    DJ EQ / BASS SWAP
                  </option>
                  <option value="filter-morph" className="bg-[#12151E]">
                    FILTER MORPH
                  </option>
                  <option
                    value="step-probability-morph"
                    className="bg-[#12151E]"
                  >
                    STEP PROB MORPH
                  </option>
                </select>
              </div>

              <div className="flex items-center gap-2 font-studio-mono text-[9.5px]">
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/35 font-bold shrink-0">
                  A {deckAPct}%
                </span>

                {/* Two-sided Dual-Color Crossfader Track */}
                <div className="relative flex-1 h-5 flex items-center">
                  <div className="w-full h-2.5 rounded-full overflow-hidden flex border border-white/20 bg-black/50 pointer-events-none">
                    <div
                      style={{ width: `${posPct}%` }}
                      className="h-full bg-sky-400/85 transition-none"
                    />
                    <div
                      style={{ width: `${100 - posPct}%` }}
                      className="h-full bg-rose-500/85 transition-none"
                    />
                  </div>
                  <div
                    style={{ left: `calc(${posPct}% - 6px)` }}
                    className="pointer-events-none absolute top-0.5 bottom-0.5 w-3 rounded bg-white border border-black/60 shadow"
                  />
                  <input
                    type="range"
                    aria-label="Deck A B Crossfader"
                    min={0}
                    max={1}
                    step={0.01}
                    value={perf.crossfaderPosition}
                    onDoubleClick={() =>
                      onUpdatePerformance((prev) => ({
                        ...prev,
                        crossfaderPosition: 0.5,
                      }))
                    }
                    onChange={(e) => {
                      const crossfaderPosition = Number(e.target.value);
                      onUpdatePerformance((prev) => ({
                        ...prev,
                        crossfaderPosition,
                      }));
                    }}
                    title="Crossfade between Deck A (A1) and Deck B (A2) — Double-click to center"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                  />
                </div>

                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-400/35 font-bold shrink-0">
                  B {deckBPct}%
                </span>
              </div>
            </div>

            {/* 5 Momentary Punch-In FX Pads + Build/Drop + Fill + Capture to Song */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 flex-1 min-h-0">
              {PUNCH_IN_FX_PADS.map((pad) => {
                const active = perf.activePunchInFx === pad.id;
                return (
                  <button
                    key={pad.id}
                    type="button"
                    onPointerDown={() => {
                      engine.setPunchInFx(pad.id);
                      onUpdatePerformance((prev) => ({
                        ...prev,
                        activePunchInFx: pad.id,
                      }));
                    }}
                    onPointerUp={() => {
                      engine.setPunchInFx('none');
                      onUpdatePerformance((prev) => ({
                        ...prev,
                        activePunchInFx: 'none',
                      }));
                    }}
                    onPointerLeave={() => {
                      if (active) {
                        engine.setPunchInFx('none');
                        onUpdatePerformance((prev) => ({
                          ...prev,
                          activePunchInFx: 'none',
                        }));
                      }
                    }}
                    style={{
                      borderColor: active ? pad.color : `${pad.color}55`,
                      backgroundColor: active ? pad.color : `${pad.color}18`,
                    }}
                    className={`rounded-lg border p-2 font-studio-mono text-[10px] font-bold transition-all cursor-pointer touch-none select-none flex items-center justify-center text-center h-full ${
                      active ? 'text-black scale-95 shadow-lg' : 'text-white'
                    }`}
                  >
                    {pad.label}
                  </button>
                );
              })}

              <button
                type="button"
                onPointerDown={() => engine.setBuildDropHeld(true)}
                onPointerUp={() => engine.setBuildDropHeld(false)}
                onPointerLeave={() => engine.setBuildDropHeld(false)}
                className="rounded-lg border border-orange-500/45 bg-gradient-to-r from-orange-500/20 to-rose-500/20 hover:from-orange-500/40 hover:to-rose-500/40 active:bg-orange-500 active:text-black p-2 font-studio-mono text-[10px] font-bold text-orange-300 cursor-pointer touch-none select-none flex items-center justify-center text-center h-full"
                title="Hold to high-pass low-end & trigger FILL steps; release on the beat to drop!"
              >
                🔥 BUILD &amp; DROP
              </button>

              <button
                type="button"
                onPointerDown={() => engine.setFillHeld(true)}
                onPointerUp={() => engine.setFillHeld(false)}
                onPointerLeave={() => engine.setFillHeld(false)}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/30 active:bg-amber-400 active:text-black p-2 font-studio-mono text-[10px] font-bold text-amber-300 cursor-pointer touch-none select-none flex items-center justify-center text-center h-full"
                title="Hold to trigger steps with the FILL condition"
              >
                ⚡ FILL
              </button>

              <button
                type="button"
                onClick={onCaptureCombinationToSong}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/30 p-2 font-studio-mono text-[10px] font-bold text-emerald-200 cursor-pointer flex items-center justify-center text-center h-full"
              >
                📸 CAPTURE TO SONG
              </button>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: PERF MIXER (Isolated to Performance Mode) */}
        {rightTab === 'mixer' && (
          <div className="flex-1 flex flex-col justify-between gap-1.5 min-h-0">
            <div className="flex items-center justify-between gap-2 font-studio-mono text-[9px] shrink-0">
              <span className="text-sky-300 font-bold uppercase truncate">
                PERF-ONLY MIXER (ISOLATED FROM STUDIO MIX)
              </span>
              <button
                type="button"
                onClick={() => setPerfMixer(createDefaultPerfMixer())}
                className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-gray-200 font-bold cursor-pointer shrink-0"
                title="Reset all Performance Mixer faders & M/S toggles"
              >
                ↺ RESET
              </button>
            </div>

            <div
              className={`grid grid-cols-8 flex-1 min-h-0 ${
                mixerFullActive ? 'gap-2' : 'gap-1'
              }`}
            >
              {project.tracks.map((trk, idx) => {
                const pVol = perfMixer.volumes[idx] ?? 0.8;
                const pPan = perfMixer.pans[idx] ?? 0;
                const pRev = perfMixer.reverbSends[idx] ?? 0;
                const pMute = perfMixer.mutes[idx] ?? false;
                const pSolo = perfMixer.solos[idx] ?? false;

                return (
                  <div
                    key={trk.index}
                    className={`rounded-md bg-black/35 border border-white/10 flex flex-col justify-between gap-1 h-full min-w-0 ${
                      mixerFullActive ? 'p-1.5' : 'p-1'
                    }`}
                  >
                    {/* Title + Full-width Vertical VU Meter */}
                    <div
                      className={`w-full flex flex-col gap-0.5 ${
                        isExpanded ? 'flex-[0.30] min-h-[48px]' : 'shrink-0'
                      }`}
                    >
                      <div
                        className={`font-studio-mono font-bold truncate text-center ${
                          mixerFullActive ? 'text-[10px]' : 'text-[8px]'
                        }`}
                        style={{ color: trk.color }}
                      >
                        {mixerFullActive
                          ? `${idx + 1}.${trk.name}`
                          : `${idx + 1}.${trk.name.slice(0, 4)}`}
                      </div>
                      <div
                        className={`w-full bg-black/65 rounded overflow-hidden border border-white/15 flex flex-col justify-end p-0.5 ${
                          isExpanded ? 'flex-1 min-h-[32px]' : 'h-5'
                        }`}
                      >
                        <div
                          ref={(el) => {
                            vuBarRefs.current[idx] = el;
                          }}
                          style={{
                            height: '0%',
                            background: trk.color,
                          }}
                          className="w-full rounded-xs transition-all duration-75"
                        />
                      </div>
                    </div>

                    {/* Vertical Sliders (`VOL`, `REV`) */}
                    <div
                      className={`w-full flex items-stretch justify-center ${
                        mixerFullActive ? 'gap-2' : 'gap-0.5'
                      } ${
                        isExpanded ? 'flex-[0.62] min-h-[84px]' : 'flex-1 min-h-0'
                      }`}
                    >
                      <VerticalFader
                        label="VOL"
                        value={pVol}
                        defaultValue={0.8}
                        accentColor={trk.color}
                        displayValue={`${Math.round((pVol / 0.8) * 100)}`}
                        onChange={(val) =>
                          setPerfMixer((prev) => ({
                            ...prev,
                            volumes: prev.volumes.map((v, i) =>
                              i === idx ? val : v
                            ),
                          }))
                        }
                      />
                      <VerticalFader
                        label="REV"
                        value={pRev}
                        defaultValue={0}
                        accentColor="#A855F7"
                        displayValue={`+${Math.round(pRev * 100)}`}
                        onChange={(val) =>
                          setPerfMixer((prev) => ({
                            ...prev,
                            reverbSends: prev.reverbSends.map((v, i) =>
                              i === idx ? val : v
                            ),
                          }))
                        }
                      />
                    </div>

                    {/* Horizontal Pan Slider */}
                    <div className="w-full shrink-0 pt-0.5 border-t border-white/10">
                      <BipolarPanSlider
                        value={pPan}
                        accentColor={trk.color}
                        compact={!mixerFullActive}
                        onChange={(val) =>
                          setPerfMixer((prev) => ({
                            ...prev,
                            pans: prev.pans.map((v, i) => (i === idx ? val : v)),
                          }))
                        }
                      />
                    </div>

                    {/* Bottom Mute / Solo Buttons */}
                    <div
                      className={`w-full grid grid-cols-2 shrink-0 ${
                        mixerFullActive ? 'gap-1.5' : 'gap-0.5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setPerfMixer((prev) => ({
                            ...prev,
                            mutes: prev.mutes.map((m, i) =>
                              i === idx ? !m : m
                            ),
                          }))
                        }
                        className={`rounded font-studio-mono font-bold cursor-pointer ${
                          mixerFullActive
                            ? 'h-5 text-[9px]'
                            : 'h-5 text-[8px]'
                        } ${
                          pMute
                            ? 'bg-rose-500 text-black'
                            : 'bg-white/10 text-gray-300 hover:bg-white/20'
                        }`}
                      >
                        {mixerFullActive ? 'MUTE' : 'M'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPerfMixer((prev) => ({
                            ...prev,
                            solos: prev.solos.map((s, i) =>
                              i === idx ? !s : s
                            ),
                          }))
                        }
                        className={`rounded font-studio-mono font-bold cursor-pointer ${
                          mixerFullActive
                            ? 'h-5 text-[9px]'
                            : 'h-5 text-[8px]'
                        } ${
                          pSolo
                            ? 'bg-amber-400 text-black'
                            : 'bg-white/10 text-gray-300 hover:bg-white/20'
                        }`}
                      >
                        {mixerFullActive ? 'SOLO' : 'S'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SUB-TAB 3: PERF KAOSS PAD (9 Top Target Buttons + X/Y Dropdowns + Hold + XY Surface) */}
        {rightTab === 'kaoss' && (
          <div className="flex-1 flex flex-col justify-between gap-1.5 min-h-0">
            <div className="grid grid-cols-9 gap-1 shrink-0 font-studio-mono">
              {project.tracks.map((trk, idx) => {
                const selected =
                  !perfKaossAll && perfKaossTargets.includes(idx);
                return (
                  <button
                    key={trk.index}
                    type="button"
                    onClick={() => togglePerfKaossTrack(idx)}
                    style={{
                      borderColor: selected
                        ? trk.color
                        : 'rgba(255,255,255,0.12)',
                      backgroundColor: selected
                        ? `${trk.color}38`
                        : 'rgba(0,0,0,0.4)',
                    }}
                    title={`Target ${trk.index + 1}: ${trk.name}`}
                    className="py-1 px-0.5 rounded border text-[8px] font-bold truncate text-center cursor-pointer"
                  >
                    {idx + 1}:{trk.name.slice(0, 3)}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setPerfKaossAll((prev) => !prev)}
                className={`py-1 px-0.5 rounded border text-[8px] font-bold cursor-pointer ${
                  perfKaossAll
                    ? 'bg-rose-500 text-black border-rose-400'
                    : 'bg-black/40 text-gray-300 border-white/15 hover:bg-white/10'
                }`}
              >
                ALL
              </button>
            </div>

            <div className="flex items-end gap-1.5 bg-black/35 p-1.5 rounded-lg border border-white/10 font-studio-mono text-[8.5px] shrink-0">
              <label className="flex-1 flex flex-col gap-0.5 min-w-0">
                <span className="text-sky-300 font-bold truncate">
                  X-AXIS PARAM:
                </span>
                <select
                  aria-label="Performance Kaoss X-Axis"
                  value={perfKaossXDest}
                  onChange={(e) =>
                    setPerfKaossXDest(e.target.value as KaossAxisDest)
                  }
                  className="h-5 w-full rounded bg-black/70 border border-white/15 px-1 text-white cursor-pointer"
                >
                  {KAOSS_DEST_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex-1 flex flex-col gap-0.5 min-w-0">
                <span className="text-rose-300 font-bold truncate">
                  Y-AXIS PARAM:
                </span>
                <select
                  aria-label="Performance Kaoss Y-Axis"
                  value={perfKaossYDest}
                  onChange={(e) =>
                    setPerfKaossYDest(e.target.value as KaossAxisDest)
                  }
                  className="h-5 w-full rounded bg-black/70 border border-white/15 px-1 text-white cursor-pointer"
                >
                  {KAOSS_DEST_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => {
                  const next = !perfKaossHold;
                  setPerfKaossHold(next);
                  if (!next) {
                    engine.setPerfKaossWarp(null);
                  }
                }}
                className={`h-5 px-2 rounded border font-bold shrink-0 cursor-pointer ${
                  perfKaossHold
                    ? 'bg-amber-400 text-black border-amber-300'
                    : 'bg-white/10 text-gray-200 border-white/15 hover:bg-white/15'
                }`}
              >
                ❄️ HOLD
              </button>
            </div>

            <div className="flex-1 min-h-[120px] rounded-lg border border-white/15 bg-[#090B10] relative overflow-hidden">
              <canvas
                ref={perfCanvasRef}
                width={380}
                height={180}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  perfPointerDownRef.current = true;
                  applyPerfKaossPointer(e);
                }}
                onPointerMove={(e) => {
                  if (!perfPointerDownRef.current) return;
                  applyPerfKaossPointer(e);
                }}
                onPointerUp={(e) => {
                  perfPointerDownRef.current = false;
                  setPerfKaossCoords(perfCoordsRef.current);
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  if (!perfKaossHold) {
                    engine.setPerfKaossWarp(null);
                  }
                }}
                className="w-full h-full cursor-crosshair touch-none"
              />
              <div className="pointer-events-none absolute top-1.5 left-2 right-2 flex items-center justify-between font-studio-mono text-[8.5px] text-gray-300">
                <span className="truncate">
                  {perfKaossXDest.toUpperCase()} × {perfKaossYDest.toUpperCase()}
                </span>
                <span
                  ref={perfReadoutRef}
                  className="text-white font-bold shrink-0"
                >
                  X:{Math.round(perfKaossCoords.x * 100)}% • Y:
                  {Math.round(perfKaossCoords.y * 100)}%
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
