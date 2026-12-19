/**
 * src/instruments/sample-groovebox/components/StepSequencerGrid.tsx
 *
 * 8-Track Touch-Friendly Step Sequencer Grid matching Groovebox v4 geometry:
 * - 1..4 Bar Pattern Support (up to 64 steps) with Auto-Follow
 * - Drag-to-Extend Multi-Step Tie Pills (`durationSteps`)
 * - Polymetric Track Lengths, Euclidean Rhythm Generator & Answer-Me Co-Play
 * - Inline Pro Step Inspector (Velocity, Micro-timing, Ratchet, Probability, Condition & Slice/Pitch badge)
 */

import React, { useEffect, useRef, useState } from 'react';
import { midiToNoteName } from '../presets/factoryProjects';
import type {
  RatchetCurve,
  SamplerGrooveboxProject,
  StepData,
  TrigCondition,
} from '../types';

export interface StepSequencerGridProps {
  project: SamplerGrooveboxProject;
  focusedTrackIndex: number;
  visibleBar: number;
  autoFollowBar: boolean;
  displayPatternId?: string;
  perTrackPatternIds?: string[];
  statusBadge?: string | null;
  currentGlobalStep?: number;
  subscribePlayheadStep?: (
    cb: (step: number, trackSteps?: number[]) => void
  ) => () => void;
  isPlaying: boolean;
  pLockLatch: boolean;
  dragExtendMode: boolean;
  selectedStep: { trackIndex: number; stepIndex: number } | null;
  onToggleDragExtendMode: () => void;
  onSelectTrack: (trackIndex: number) => void;
  onSelectBar: (barIndex: number) => void;
  onToggleAutoFollow: () => void;
  onSetPatternBars: (bars: 1 | 2 | 3 | 4) => void;
  onToggleStep: (
    trackIndex: number,
    stepIndex: number,
    forceState?: boolean
  ) => void;
  onSelectPLockStep: (trackIndex: number, stepIndex: number) => void;
  onUpdateStepData: (
    trackIndex: number,
    stepIndex: number,
    updater: (prev: StepData) => StepData
  ) => void;
  onSetTrackLength: (trackIndex: number, lengthSteps: number) => void;
  onApplyEuclidean: (
    trackIndex: number,
    steps: number,
    pulses: number,
    rotation: number
  ) => void;
  onToggleMute: (trackIndex: number) => void;
  onToggleSolo: (trackIndex: number) => void;
  onTrackVolumeChange: (trackIndex: number, volume: number) => void;
  onAnswerMeCoPlay: (trackIndex: number) => void;
  onDuplicateBar1ToAll: () => void;
  onCopyTrackBar?: (
    trackIndex: number,
    sourceBar: number,
    mode: 'next' | 'all'
  ) => void;
  onClearTrackSteps: (trackIndex: number) => void;
}

const CONDITIONS: TrigCondition[] = [
  'ALWAYS',
  '1:2',
  '2:2',
  '1:4',
  '2:4',
  '3:4',
  '4:4',
  'FILL',
  'PRE',
  '!PRE',
];

const RATCHET_VALUES: (1 | 2 | 3 | 4 | 6)[] = [1, 2, 3, 4, 6];
const RATCHET_CURVES: RatchetCurve[] = [
  'flat',
  'fade-out',
  'swell',
  'bouncing-ball',
];

export const StepSequencerGrid: React.FC<StepSequencerGridProps> = ({
  project,
  focusedTrackIndex,
  visibleBar,
  autoFollowBar,
  displayPatternId,
  perTrackPatternIds,
  statusBadge,
  currentGlobalStep: propGlobalStep = 0,
  subscribePlayheadStep,
  isPlaying,
  pLockLatch,
  dragExtendMode,
  selectedStep,
  onToggleDragExtendMode,
  onSelectTrack,
  onSelectBar,
  onToggleAutoFollow,
  onSetPatternBars,
  onToggleStep,
  onSelectPLockStep,
  onUpdateStepData,
  onSetTrackLength,
  onApplyEuclidean,
  onToggleMute,
  onToggleSolo,
  onTrackVolumeChange,
  onAnswerMeCoPlay,
  onDuplicateBar1ToAll,
  onCopyTrackBar,
  onClearTrackSteps,
}) => {
  const [euclidTrack, setEuclidTrack] = useState<number | null>(null);
  const [euclidPulses, setEuclidPulses] = useState<number>(5);
  const [euclidRot, setEuclidRot] = useState<number>(0);
  const [copyBarTrack, setCopyBarTrack] = useState<number | null>(null);
  const [expandedTitleTrack, setExpandedTitleTrack] = useState<number | null>(
    null
  );

  interface StepGesturePreview {
    trackIndex: number;
    originStep: number;
    currentStep: number;
    paintState: boolean;
    mode: 'tie' | 'paint';
  }
  const [gesturePreview, setGesturePreview] =
    useState<StepGesturePreview | null>(null);
  const gestureRef = useRef<StepGesturePreview | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [quickEditStep, setQuickEditStep] = useState<{
    trackIndex: number;
    stepIndex: number;
    x: number;
    y: number;
  } | null>(null);
  const callbacksRef = useRef({ onToggleStep, onUpdateStepData });
  useEffect(() => {
    callbacksRef.current = { onToggleStep, onUpdateStepData };
  }, [onToggleStep, onUpdateStepData]);

  useEffect(() => {
    const clearLongPress = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    const commitGesture = () => {
      clearLongPress();
      const g = gestureRef.current;
      if (!g) return;
      gestureRef.current = null;
      setGesturePreview(null);

      const { onToggleStep: toggle, onUpdateStepData: update } =
        callbacksRef.current;
      if (g.mode === 'tie') {
        if (g.paintState) {
          const dur = Math.max(1, g.currentStep - g.originStep + 1);
          update(g.trackIndex, g.originStep, (prev) => ({
            ...prev,
            active: true,
            notes: prev.notes.map((n, idx) =>
              idx === 0 ? { ...n, durationSteps: dur } : n
            ),
          }));
        } else {
          toggle(g.trackIndex, g.originStep, false);
        }
      } else {
        const lo = Math.min(g.originStep, g.currentStep);
        const hi = Math.max(g.originStep, g.currentStep);
        for (let s = lo; s <= hi; s++) {
          toggle(g.trackIndex, s, g.paintState);
        }
      }
    };

    window.addEventListener('pointerup', commitGesture);
    window.addEventListener('pointercancel', commitGesture);
    return () => {
      clearLongPress();
      window.removeEventListener('pointerup', commitGesture);
      window.removeEventListener('pointercancel', commitGesture);
    };
  }, []);

  const primaryPatId = displayPatternId ?? project.activePatternId;
  const pat =
    project.patterns[primaryPatId] ??
    project.patterns[project.activePatternId] ??
    Object.values(project.patterns)[0];
  const effectiveVisibleBar = Math.min(
    visibleBar,
    Math.max(0, (pat?.bars ?? 1) - 1)
  );
  const [localGlobalStep, setLocalGlobalStep] = useState<number>(propGlobalStep);
  const [localTrackSteps, setLocalTrackSteps] = useState<number[] | null>(null);
  useEffect(() => {
    if (!subscribePlayheadStep) return;
    return subscribePlayheadStep((step, trackSteps) => {
      setLocalGlobalStep(step);
      setLocalTrackSteps(trackSteps ?? null);
    });
  }, [subscribePlayheadStep]);
  const currentGlobalStep = subscribePlayheadStep ? localGlobalStep : propGlobalStep;

  const isPro = project.mode === 'pro';

  const resolveTrackPattern = (trackIndex: number) => {
    const pid = perTrackPatternIds?.[trackIndex] ?? primaryPatId;
    return project.patterns[pid] ?? pat;
  };

  const inspectedStepData =
    selectedStep && pat
      ? resolveTrackPattern(selectedStep.trackIndex)?.tracks[
          selectedStep.trackIndex
        ]?.steps[selectedStep.stepIndex]
      : null;

  const [slicePickerStep, setSlicePickerStep] = useState<{
    trackIndex: number;
    stepIndex: number;
  } | null>(null);

  return (
    <div className="h-full w-full flex flex-col bg-[#0E1015] border-b border-white/10 overflow-hidden">
      {/* Top Sequencer Control Ribbon */}
      <div className="h-8 shrink-0 px-2.5 bg-[#141822] border-b border-white/8 flex items-center justify-between gap-2 overflow-x-auto font-studio-mono text-[9.5px]">
        <div className="flex items-center gap-1.5 shrink-0">
          {statusBadge && (
            <span className="h-5 px-2 rounded bg-amber-400/15 border border-amber-400/40 text-amber-300 font-bold flex items-center">
              {statusBadge}
            </span>
          )}
          <span className="text-gray-400 font-bold">BARS:</span>
          {([1, 2, 3, 4] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => onSetPatternBars(b)}
              className={`h-5 px-2 rounded font-bold cursor-pointer ${
                pat.bars === b
                  ? 'bg-emerald-400 text-black'
                  : 'bg-white/5 text-gray-400 hover:text-white'
              }`}
            >
              {b}B
            </button>
          ))}

          <span className="text-gray-600 mx-0.5">|</span>
          <span className="text-gray-400 font-bold">VIEW:</span>
          {Array.from({ length: pat.bars }, (_, bIdx) => (
            <button
              key={bIdx}
              type="button"
              onClick={() => onSelectBar(bIdx)}
              className={`h-5 px-2 rounded font-bold cursor-pointer ${
                effectiveVisibleBar === bIdx
                  ? 'bg-sky-400 text-black'
                  : 'bg-white/5 text-gray-400 hover:text-white'
              }`}
            >
              BAR {bIdx + 1}
            </button>
          ))}

          <button
            type="button"
            onClick={onToggleAutoFollow}
            className={`h-5 px-2 rounded font-bold cursor-pointer border ${
              autoFollowBar
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                : 'bg-white/5 text-gray-400 border-white/10'
            }`}
          >
            FOLLOW
          </button>

          {pat.bars > 1 && (
            <button
              type="button"
              onClick={onDuplicateBar1ToAll}
              className="h-5 px-2 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 font-bold cursor-pointer"
            >
              DUP BAR 1→ALL
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDragExtendMode}
            title="Toggle between Drag-Extend Sustain Ties vs Drag-Paint Steps"
            className={`h-5 px-2 rounded border font-bold cursor-pointer ${
              dragExtendMode
                ? 'bg-purple-500/25 text-purple-200 border-purple-400/50'
                : 'bg-white/5 text-gray-400 border-white/10'
            }`}
          >
            {dragExtendMode ? '━ TIE DRAG' : '🖌️ PAINT DRAG'}
          </button>
        </div>

        {/* Inline Selected Step Inspector (Pro Mode or P-Lock Latch active) */}
        {(isPro || pLockLatch) && selectedStep && inspectedStepData && (
          <div className="flex items-center gap-1.5 shrink-0 bg-black/45 px-2 py-0.5 rounded border border-white/10">
            <span className="text-amber-300 font-bold">
              T{selectedStep.trackIndex + 1}•S{selectedStep.stepIndex + 1}
            </span>
            <label className="flex items-center gap-1 text-gray-400">
              VEL
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={inspectedStepData.velocity}
                onChange={(e) =>
                  onUpdateStepData(
                    selectedStep.trackIndex,
                    selectedStep.stepIndex,
                    (prev) => ({ ...prev, velocity: Number(e.target.value) })
                  )
                }
                className="w-12 accent-emerald-400 cursor-pointer"
              />
            </label>
            <label className="flex items-center gap-1 text-gray-400">
              PROB
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.1}
                value={inspectedStepData.probability}
                onChange={(e) =>
                  onUpdateStepData(
                    selectedStep.trackIndex,
                    selectedStep.stepIndex,
                    (prev) => ({ ...prev, probability: Number(e.target.value) })
                  )
                }
                className="w-12 accent-sky-400 cursor-pointer"
              />
            </label>
            <select
              aria-label="Ratchet Sub-Triggers"
              value={inspectedStepData.ratchet}
              onChange={(e) =>
                onUpdateStepData(
                  selectedStep.trackIndex,
                  selectedStep.stepIndex,
                  (prev) => ({
                    ...prev,
                    ratchet: Number(e.target.value) as StepData['ratchet'],
                  })
                )
              }
              className="h-5 rounded border border-white/15 px-1 cursor-pointer"
            >
              {RATCHET_VALUES.map((rv) => (
                <option key={rv} value={rv}>
                  {rv}× RAT
                </option>
              ))}
            </select>
            {inspectedStepData.ratchet > 1 && (
              <select
                value={inspectedStepData.ratchetCurve}
                onChange={(e) =>
                  onUpdateStepData(
                    selectedStep.trackIndex,
                    selectedStep.stepIndex,
                    (prev) => ({
                      ...prev,
                      ratchetCurve: e.target.value as RatchetCurve,
                    })
                  )
                }
                className="h-5 rounded border border-white/15 px-1 cursor-pointer"
              >
                {RATCHET_CURVES.map((rc) => (
                  <option key={rc} value={rc}>
                    {rc}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Step Condition"
              value={inspectedStepData.condition}
              onChange={(e) =>
                onUpdateStepData(
                  selectedStep.trackIndex,
                  selectedStep.stepIndex,
                  (prev) => ({
                    ...prev,
                    condition: e.target.value as TrigCondition,
                  })
                )
              }
              className="h-5 rounded border border-white/15 px-1 cursor-pointer"
            >
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 8-Track Step Rows */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-1 flex flex-col justify-between gap-1">
        {project.tracks.map((trk) => {
          const rowPatId = perTrackPatternIds?.[trk.index] ?? primaryPatId;
          const rowPat = project.patterns[rowPatId] ?? pat;
          const seq = rowPat.tracks[trk.index] ?? pat.tracks[trk.index];
          const isFocused = focusedTrackIndex === trk.index;
          const rowPatBars = Math.max(1, rowPat?.bars || 1);
          const rowVisibleBar = Math.min(effectiveVisibleBar, rowPatBars - 1);
          const rowBarOffset = rowVisibleBar * 16;
          const polyLen =
            !seq?.lengthSteps || seq.lengthSteps === 16
              ? rowPatBars * 16
              : seq.lengthSteps;
          const trackPlayStep =
            subscribePlayheadStep &&
            localTrackSteps &&
            localTrackSteps[trk.index] !== undefined
              ? localTrackSteps[trk.index]
              : currentGlobalStep % Math.max(1, polyLen);
          const isSliceMode =
            trk.sample.keyMappingMode === 'slice' && trk.sample.slices.length > 0;

          // Build covered tie map for current 16-step bar
          const coveredByTie = new Set<number>();
          for (let s = 0; s < 16; s++) {
            const gIdx = rowBarOffset + s;
            const st = seq.steps[gIdx];
            if (st?.active) {
              const dur = Math.max(1, st.notes[0]?.durationSteps ?? 1);
              for (let k = 1; k < dur && s + k < 16; k++) {
                coveredByTie.add(s + k);
              }
            }
          }

          return (
            <div
              key={trk.index}
              className={`flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 border transition-all min-h-[34px] flex-1 ${
                isFocused
                  ? 'bg-[#181D2A] border-white/20'
                  : 'bg-[#12151E]/85 border-white/5 hover:border-white/12'
              }`}
            >
              {/* Left Track Header Controls */}
              <div className="relative w-44 sm:w-52 shrink-0 flex items-center justify-between gap-1 font-studio-mono text-[9.5px]">
                <div
                  className="relative min-w-0 flex-1 h-6 flex items-center group/title"
                  onPointerEnter={() => setExpandedTitleTrack(trk.index)}
                  onPointerLeave={() =>
                    setExpandedTitleTrack((cur) =>
                      cur === trk.index ? null : cur
                    )
                  }
                  onPointerDown={() => setExpandedTitleTrack(trk.index)}
                  onPointerUp={() =>
                    setExpandedTitleTrack((cur) =>
                      cur === trk.index ? null : cur
                    )
                  }
                >
                  <button
                    type="button"
                    onClick={() => onSelectTrack(trk.index)}
                    className="flex items-center gap-1 min-w-0 w-full text-left cursor-pointer"
                  >
                    <span
                      className="w-2 h-5 rounded-xs shrink-0"
                      style={{ backgroundColor: trk.color }}
                    />
                    <span className="font-bold text-white truncate">
                      {trk.index + 1}.{trk.name}
                    </span>
                    {isSliceMode && (
                      <span className="px-1 rounded bg-amber-400/20 text-amber-300 text-[8px] font-bold shrink-0">
                        ✂{trk.sample.slices.length}
                      </span>
                    )}
                    {perTrackPatternIds && (
                      <span className="px-1 rounded bg-sky-400/15 border border-sky-400/35 text-sky-300 text-[8px] font-bold shrink-0">
                        {rowPatId}
                      </span>
                    )}
                  </button>

                  {/* Left-to-Right Expanding Full Name Overlay on Hover / Touch */}
                  <button
                    type="button"
                    onClick={() => onSelectTrack(trk.index)}
                    style={{ borderColor: `${trk.color}88` }}
                    className={`absolute left-0 top-0 bottom-0 z-30 flex items-center gap-1.5 px-1.5 rounded bg-[#1B2132] border shadow-lg whitespace-nowrap cursor-pointer transition-all duration-150 origin-left ${
                      expandedTitleTrack === trk.index
                        ? 'opacity-100 scale-x-100 pointer-events-auto'
                        : 'opacity-0 scale-x-90 pointer-events-none group-hover/title:opacity-100 group-hover/title:scale-x-100 group-hover/title:pointer-events-auto'
                    }`}
                  >
                    <span
                      className="w-2 h-4 rounded-xs shrink-0"
                      style={{ backgroundColor: trk.color }}
                    />
                    <span className="font-bold text-white">
                      {trk.index + 1}. {trk.name}
                    </span>
                    {isSliceMode && (
                      <span className="px-1 rounded bg-amber-400/20 text-amber-300 text-[8px] font-bold">
                        ✂{trk.sample.slices.length}
                      </span>
                    )}
                    {perTrackPatternIds && (
                      <span className="px-1 rounded bg-sky-400/20 text-sky-300 text-[8px] font-bold">
                        {rowPatId}
                      </span>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleMute(trk.index)}
                    title="Mute Track"
                    className={`w-5 h-5 rounded text-[9px] font-bold cursor-pointer ${
                      trk.mixer.mute
                        ? 'bg-rose-500 text-black'
                        : 'bg-white/8 text-gray-400 hover:text-white'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSolo(trk.index)}
                    title="Solo Track"
                    className={`w-5 h-5 rounded text-[9px] font-bold cursor-pointer ${
                      trk.mixer.solo
                        ? 'bg-amber-400 text-black'
                        : 'bg-white/8 text-gray-400 hover:text-white'
                    }`}
                  >
                    S
                  </button>
                  <input
                    type="range"
                    aria-label={`${trk.name} Volume`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={trk.mixer.volume}
                    onChange={(e) =>
                      onTrackVolumeChange(trk.index, Number(e.target.value))
                    }
                    className="w-8 accent-emerald-400 cursor-pointer hidden sm:block"
                  />
                  {isPro && (
                    <select
                      aria-label="Polymetric Track Step Length"
                      value={seq.lengthSteps}
                      onChange={(e) =>
                        onSetTrackLength(trk.index, Number(e.target.value))
                      }
                      className="h-5 rounded border border-white/10 text-[8.5px] px-0.5 cursor-pointer"
                      title="Polymetric Track Step Length"
                    >
                      {[8, 12, 14, 15, 16, 24, 32, 64].map((ln) => (
                        <option key={ln} value={ln}>
                          {ln}
                        </option>
                      ))}
                    </select>
                  )}
                  {onCopyTrackBar && rowPatBars > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        if (rowPatBars === 2) {
                          onCopyTrackBar(trk.index, rowVisibleBar, 'next');
                          setCopyBarTrack(null);
                        } else if (e.shiftKey) {
                          onCopyTrackBar(trk.index, rowVisibleBar, 'all');
                          setCopyBarTrack(null);
                        } else {
                          setEuclidTrack(null);
                          setCopyBarTrack((prev) =>
                            prev === trk.index ? null : trk.index
                          );
                        }
                      }}
                      title={
                        rowPatBars === 2
                          ? `Copy Bar ${rowVisibleBar + 1} → Bar ${((rowVisibleBar + 1) % 2) + 1} (${trk.name})`
                          : `Copy Bar ${rowVisibleBar + 1} to next bar(s) on ${trk.name} (Shift+Click copies to all bars)`
                      }
                      className={`w-5 h-5 rounded text-[9px] font-bold cursor-pointer ${
                        copyBarTrack === trk.index
                          ? 'bg-sky-400 text-black'
                          : 'bg-white/5 hover:bg-sky-400/25 text-gray-300 hover:text-sky-200'
                      }`}
                    >
                      ⧉
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCopyBarTrack(null);
                      setEuclidTrack((prev) =>
                        prev === trk.index ? null : trk.index
                      );
                    }}
                    title="Euclidean Rhythm Generator"
                    className="w-5 h-5 rounded bg-white/5 hover:bg-white/15 text-gray-300 text-[9px] cursor-pointer"
                  >
                    ◎
                  </button>
                  <button
                    type="button"
                    onClick={() => onAnswerMeCoPlay(trk.index)}
                    title="Answer-Me Co-Play Groove Generator"
                    className="w-5 h-5 rounded bg-white/5 hover:bg-white/15 text-gray-300 text-[9px] cursor-pointer"
                  >
                    🤖
                  </button>
                  <button
                    type="button"
                    onClick={() => onClearTrackSteps(trk.index)}
                    title="Clear Track Steps"
                    className="w-5 h-5 rounded bg-white/5 hover:bg-rose-500/25 text-gray-400 hover:text-rose-300 text-[9px] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* 16 Step Buttons (Live range preview while dragging; commits only on release) */}
              <div
                className="grid grid-cols-16 gap-1 flex-1 h-full items-center touch-none"
                onPointerMove={(e) => {
                  const g = gestureRef.current;
                  if (!g || g.trackIndex !== trk.index) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rel = Math.max(
                    0,
                    Math.min(0.9999, (e.clientX - rect.left) / Math.max(1, rect.width))
                  );
                  const hoveredStep = rowBarOffset + Math.floor(rel * 16);
                  if (hoveredStep !== g.currentStep) {
                    if (longPressTimerRef.current !== null) {
                      window.clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                    const updated = { ...g, currentStep: hoveredStep };
                    gestureRef.current = updated;
                    setGesturePreview(updated);
                  }
                }}
              >
                {Array.from({ length: 16 }, (_, col) => {
                  const stepIdx = rowBarOffset + col;
                  const st = seq.steps[stepIdx];
                  const rawActive = Boolean(st?.active);
                  const rawTieContinuation = coveredByTie.has(col);

                  let active = rawActive;
                  let isTieContinuation = rawTieContinuation;
                  if (gesturePreview && gesturePreview.trackIndex === trk.index) {
                    if (gesturePreview.mode === 'paint') {
                      const lo = Math.min(
                        gesturePreview.originStep,
                        gesturePreview.currentStep
                      );
                      const hi = Math.max(
                        gesturePreview.originStep,
                        gesturePreview.currentStep
                      );
                      if (stepIdx >= lo && stepIdx <= hi) {
                        active = gesturePreview.paintState;
                        if (!gesturePreview.paintState) isTieContinuation = false;
                      }
                    } else if (gesturePreview.paintState) {
                      const hi = Math.max(
                        gesturePreview.originStep,
                        gesturePreview.currentStep
                      );
                      if (stepIdx === gesturePreview.originStep) {
                        active = true;
                      } else if (
                        stepIdx > gesturePreview.originStep &&
                        stepIdx <= hi
                      ) {
                        isTieContinuation = true;
                      }
                    } else if (stepIdx === gesturePreview.originStep) {
                      active = false;
                    }
                  }

                  const isPlayhead = isPlaying && trackPlayStep === stepIdx;
                  const isSelectedPLock =
                    selectedStep?.trackIndex === trk.index &&
                    selectedStep?.stepIndex === stepIdx;
                  const hasPLocks =
                    st && Object.keys(st.pLocks).length > 0;
                  const beyondTrackLen =
                    seq.lengthSteps !== 16 && stepIdx >= seq.lengthSteps;

                  const primaryMidi = st?.notes[0]?.midiNote ?? 60;
                  const resolvedSliceIdx = isSliceMode
                    ? Math.max(
                        0,
                        Math.min(
                          trk.sample.slices.length - 1,
                          st?.pLocks.sliceIndex !== undefined
                            ? Math.round(st.pLocks.sliceIndex)
                            : primaryMidi - 48
                        )
                      )
                    : 0;
                  const stepLabel = active
                    ? isSliceMode
                      ? `S${resolvedSliceIdx + 1}`
                      : !trk.isDrum
                        ? midiToNoteName(primaryMidi)
                        : ''
                    : '';
                  const isSlicePickerOpen =
                    slicePickerStep?.trackIndex === trk.index &&
                    slicePickerStep?.stepIndex === stepIdx;

                  return (
                    <div
                      key={col}
                      className={`relative h-full ${
                        col > 0 && col % 4 === 0
                          ? "ml-1.5 before:content-[''] before:absolute before:-left-[5px] before:inset-y-0 before:w-[2px] before:rounded-full before:bg-white/30"
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onSelectTrack(trk.index);
                          onSelectPLockStep(trk.index, stepIdx);
                          if (rawActive) {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setQuickEditStep({
                              trackIndex: trk.index,
                              stepIndex: stepIdx,
                              x: rect.left + rect.width / 2,
                              y: rect.top,
                            });
                          }
                        }}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          if (e.button === 2) return;
                          setQuickEditStep(null);
                          if (e.shiftKey || pLockLatch) {
                            onSelectTrack(trk.index);
                            onSelectPLockStep(trk.index, stepIdx);
                            if (!rawActive) onToggleStep(trk.index, stepIdx, true);
                            return;
                          }
                          onSelectTrack(trk.index);
                          onSelectPLockStep(trk.index, stepIdx);
                          if (rawActive) {
                            const rect = e.currentTarget.getBoundingClientRect();
                            if (longPressTimerRef.current !== null) {
                              window.clearTimeout(longPressTimerRef.current);
                            }
                            longPressTimerRef.current = window.setTimeout(() => {
                              longPressTimerRef.current = null;
                              gestureRef.current = null;
                              setGesturePreview(null);
                              setQuickEditStep({
                                trackIndex: trk.index,
                                stepIndex: stepIdx,
                                x: rect.left + rect.width / 2,
                                y: rect.top,
                              });
                            }, 380);
                          }
                          const nextGesture: StepGesturePreview = {
                            trackIndex: trk.index,
                            originStep: stepIdx,
                            currentStep: stepIdx,
                            paintState: !rawActive,
                            mode: dragExtendMode ? 'tie' : 'paint',
                          };
                          gestureRef.current = nextGesture;
                          setGesturePreview(nextGesture);
                        }}
                        style={{
                          backgroundColor: active
                            ? trk.color
                            : isTieContinuation
                              ? `${trk.color}55`
                              : Math.floor(col / 4) % 2 === 0
                                ? '#2E3856'
                                : '#0F131E',
                          borderColor: isPlayhead
                            ? '#FFFFFF'
                            : isSelectedPLock
                              ? '#FACC15'
                              : active
                                ? '#FFFFFF66'
                                : 'rgba(255,255,255,0.07)',
                        }}
                        className={`relative w-full h-full min-h-[28px] rounded-md border font-studio-mono text-[8.5px] font-bold cursor-pointer flex items-center justify-center select-none ${
                          active ? 'text-black shadow-xs' : 'text-gray-500'
                        } ${beyondTrackLen ? 'opacity-35' : ''} ${
                          isPlayhead ? 'scale-[1.04] ring-1 ring-white' : ''
                        }`}
                      >
                        {isSliceMode && active ? (
                          <span
                            role="button"
                            tabIndex={-1}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              onSelectTrack(trk.index);
                              onSelectPLockStep(trk.index, stepIdx);
                              setSlicePickerStep((cur) =>
                                cur?.trackIndex === trk.index &&
                                cur?.stepIndex === stepIdx
                                  ? null
                                  : { trackIndex: trk.index, stepIndex: stepIdx }
                              );
                            }}
                            title="Tap to pick slice"
                            className="px-1 py-0.5 rounded bg-black/20 hover:bg-black/35 truncate cursor-pointer"
                          >
                            {stepLabel}
                          </span>
                        ) : (
                          <span className="truncate px-0.5">{stepLabel}</span>
                        )}
                        {st && st.ratchet > 1 && active && (
                          <span
                            className="absolute top-0.5 left-0.5 px-0.5 rounded bg-black/75 text-amber-300 text-[7px] leading-tight font-extrabold"
                            title={`Ratchet ${st.ratchet}×`}
                          >
                            {st.ratchet}×
                          </span>
                        )}
                        {hasPLocks && (
                          <span
                            className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-300 border border-black"
                            title="Parameter Lock Active"
                          />
                        )}
                        {st && st.probability < 1 && active && (
                          <span
                            className="absolute bottom-0.5 left-0.5 px-0.5 rounded bg-black/65 text-sky-300 text-[6.5px] leading-tight font-bold"
                            title={`Probability ${Math.round(st.probability * 100)}%`}
                          >
                            {Math.round(st.probability * 100)}%
                          </span>
                        )}
                      </button>

                      {isSlicePickerOpen && (
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1 z-40 rounded-lg border border-white/20 bg-[#151821] p-1.5 shadow-2xl flex flex-wrap gap-1 w-max max-w-[180px]"
                        >
                          {trk.sample.slices.map((_, sIdx) => (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => {
                                onUpdateStepData(trk.index, stepIdx, (prev) => ({
                                  ...prev,
                                  active: true,
                                  pLocks: { ...prev.pLocks, sliceIndex: sIdx },
                                }));
                                setSlicePickerStep(null);
                              }}
                              className={`h-6 min-w-[26px] px-1.5 rounded font-studio-mono text-[9px] font-bold cursor-pointer ${
                                resolvedSliceIdx === sIdx
                                  ? 'bg-emerald-400 text-black'
                                  : 'bg-white/10 hover:bg-white/20 text-white'
                              }`}
                            >
                              S{sIdx + 1}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setSlicePickerStep(null)}
                            className="h-6 px-1.5 rounded bg-rose-500/20 text-rose-300 font-studio-mono text-[9px] font-bold cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Inline Per-Track Copy Bar Popover (for 3–4 bar patterns) */}
              {onCopyTrackBar && copyBarTrack === trk.index && rowPatBars > 2 && (
                <div className="flex items-center gap-1 bg-[#1D2333] px-2 py-1 rounded border border-sky-400/40 font-studio-mono text-[9px] shrink-0">
                  <span className="text-sky-300 font-bold">COPY:</span>
                  <button
                    type="button"
                    onClick={() => {
                      onCopyTrackBar(trk.index, rowVisibleBar, 'next');
                      setCopyBarTrack(null);
                    }}
                    className="px-1.5 py-0.5 rounded bg-sky-400 text-black font-bold cursor-pointer"
                  >
                    B{rowVisibleBar + 1}→B{((rowVisibleBar + 1) % rowPatBars) + 1}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCopyTrackBar(trk.index, rowVisibleBar, 'all');
                      setCopyBarTrack(null);
                    }}
                    className="px-1.5 py-0.5 rounded bg-emerald-400 text-black font-bold cursor-pointer"
                  >
                    B{rowVisibleBar + 1}→ALL
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopyBarTrack(null)}
                    className="px-1 py-0.5 rounded bg-white/10 text-gray-300 hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Inline Euclidean Popover when active for this track */}
              {euclidTrack === trk.index && (
                <div className="flex items-center gap-1 bg-[#1D2333] px-2 py-1 rounded border border-emerald-400/40 font-studio-mono text-[9px] shrink-0">
                  <span>HITS:</span>
                  <input
                    type="number"
                    min={0}
                    max={seq.lengthSteps}
                    value={euclidPulses}
                    onChange={(e) => setEuclidPulses(Number(e.target.value))}
                    className="w-8 bg-black/50 rounded px-1 text-white"
                  />
                  <span>ROT:</span>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={euclidRot}
                    onChange={(e) => setEuclidRot(Number(e.target.value))}
                    className="w-8 bg-black/50 rounded px-1 text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onApplyEuclidean(
                        trk.index,
                        seq.lengthSteps,
                        euclidPulses,
                        euclidRot
                      );
                      setEuclidTrack(null);
                    }}
                    className="px-1.5 py-0.5 rounded bg-emerald-400 text-black font-bold cursor-pointer"
                  >
                    APPLY
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Floating Quick-Edit Popover (Long-Press or Right-Click on any active step) */}
      {quickEditStep && pat && (() => {
        const qPat = resolveTrackPattern(quickEditStep.trackIndex);
        const qStep = qPat.tracks[quickEditStep.trackIndex]?.steps[quickEditStep.stepIndex];
        const qTrack = project.tracks[quickEditStep.trackIndex];
        if (!qStep || !qTrack) return null;
        const left = Math.max(12, Math.min(window.innerWidth - 270, quickEditStep.x - 130));
        const top = Math.max(12, quickEditStep.y - 195);
        return (
          <div
            className="fixed inset-0 z-50"
            onPointerDown={() => setQuickEditStep(null)}
          >
            <div
              style={{ left, top }}
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed w-[260px] rounded-xl border border-amber-400/50 bg-[#141822] p-2.5 shadow-2xl font-studio-mono text-[9.5px] space-y-2"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-1">
                <span className="font-bold text-amber-300">
                  TRK {qTrack.index + 1} • STEP {quickEditStep.stepIndex + 1}
                  {!qTrack.isDrum && qStep.notes[0]
                    ? ` (${midiToNoteName(qStep.notes[0].midiNote)})`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setQuickEditStep(null)}
                  className="text-gray-400 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div>
                <div className="text-[8.5px] text-gray-400 mb-1">RATCHET</div>
                <div className="grid grid-cols-5 gap-1">
                  {([1, 2, 3, 4, 6] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() =>
                        onUpdateStepData(
                          quickEditStep.trackIndex,
                          quickEditStep.stepIndex,
                          (prev) => ({ ...prev, ratchet: r })
                        )
                      }
                      className={`py-1 rounded font-bold cursor-pointer ${
                        qStep.ratchet === r
                          ? 'bg-amber-400 text-black'
                          : 'bg-white/10 text-gray-200 hover:bg-white/20'
                      }`}
                    >
                      {r}×
                    </button>
                  ))}
                </div>
                {qStep.ratchet > 1 && (
                  <div className="grid grid-cols-4 gap-1 mt-1.5">
                    {(
                      [
                        { id: 'flat', label: 'FLAT' },
                        { id: 'fade-out', label: 'FADE' },
                        { id: 'swell', label: 'SWELL' },
                        { id: 'bouncing-ball', label: 'BOUNCE' },
                      ] as const
                    ).map((curve) => (
                      <button
                        key={curve.id}
                        type="button"
                        onClick={() =>
                          onUpdateStepData(
                            quickEditStep.trackIndex,
                            quickEditStep.stepIndex,
                            (prev) => ({ ...prev, ratchetCurve: curve.id })
                          )
                        }
                        className={`py-0.5 rounded text-[8px] font-bold cursor-pointer ${
                          qStep.ratchetCurve === curve.id
                            ? 'bg-amber-300 text-black'
                            : 'bg-white/10 text-gray-300 hover:bg-white/20'
                        }`}
                      >
                        {curve.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-[8.5px] text-gray-400 mb-1">
                  <span>PROBABILITY</span>
                  <span className="text-sky-300 font-bold">
                    {Math.round(qStep.probability * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Quick Step Probability"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={qStep.probability}
                  onChange={(e) =>
                    onUpdateStepData(
                      quickEditStep.trackIndex,
                      quickEditStep.stepIndex,
                      (prev) => ({ ...prev, probability: Number(e.target.value) })
                    )
                  }
                  className="w-full h-3 appearance-none rounded-full bg-white/15 border border-white/20 accent-sky-400 cursor-pointer studio-thick-slider"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[8.5px] text-gray-400 mb-1">
                  <span>VELOCITY</span>
                  <span className="text-emerald-300 font-bold">
                    {Math.round(qStep.velocity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Quick Step Velocity"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={qStep.velocity}
                  onChange={(e) => {
                    const vel = Number(e.target.value);
                    onUpdateStepData(
                      quickEditStep.trackIndex,
                      quickEditStep.stepIndex,
                      (prev) => ({
                        ...prev,
                        velocity: vel,
                        notes: prev.notes.map((n) => ({ ...n, velocity: vel })),
                      })
                    );
                  }}
                  className="w-full h-3 appearance-none rounded-full bg-white/15 border border-white/20 accent-emerald-400 cursor-pointer studio-thick-slider"
                />
              </div>

              {/* Quick Reverse & Pitch Nudge P-Locks */}
              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateStepData(
                      quickEditStep.trackIndex,
                      quickEditStep.stepIndex,
                      (prev) => {
                        const nextRev = (prev.pLocks.reverse ?? 0) >= 0.5 ? 0 : 1;
                        return {
                          ...prev,
                          pLocks: { ...prev.pLocks, reverse: nextRev },
                        };
                      }
                    )
                  }
                  className={`px-2 py-0.5 rounded border text-[8.5px] font-bold cursor-pointer ${
                    (qStep.pLocks.reverse ?? 0) >= 0.5
                      ? 'bg-rose-500 text-black border-rose-400'
                      : 'bg-white/10 text-gray-300 border-white/15 hover:bg-white/20'
                  }`}
                >
                  ↺ REV
                </button>
                <div className="flex items-center gap-1 text-[8.5px]">
                  <span className="text-gray-400">PITCH:</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStepData(
                        quickEditStep.trackIndex,
                        quickEditStep.stepIndex,
                        (prev) => ({
                          ...prev,
                          pLocks: {
                            ...prev.pLocks,
                            pitch: Math.max(-24, (prev.pLocks.pitch ?? 0) - 1),
                          },
                        })
                      )
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                  >
                    -1
                  </button>
                  <span className="w-6 text-center text-sky-300 font-bold">
                    {(qStep.pLocks.pitch ?? 0) > 0
                      ? `+${qStep.pLocks.pitch}`
                      : (qStep.pLocks.pitch ?? 0)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStepData(
                        quickEditStep.trackIndex,
                        quickEditStep.stepIndex,
                        (prev) => ({
                          ...prev,
                          pLocks: {
                            ...prev.pLocks,
                            pitch: Math.min(24, (prev.pLocks.pitch ?? 0) + 1),
                          },
                        })
                      )
                    }
                    className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                  >
                    +1
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10">
                <select
                  aria-label="Quick Step Condition"
                  value={qStep.condition}
                  onChange={(e) =>
                    onUpdateStepData(
                      quickEditStep.trackIndex,
                      quickEditStep.stepIndex,
                      (prev) => ({
                        ...prev,
                        condition: e.target.value as TrigCondition,
                      })
                    )
                  }
                  className="bg-black/60 border border-white/15 rounded px-1.5 py-1 text-emerald-300 font-bold cursor-pointer"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c} className="bg-[#12151E]">
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    onToggleStep(quickEditStep.trackIndex, quickEditStep.stepIndex, false);
                    setQuickEditStep(null);
                  }}
                  className="px-2 py-1 rounded bg-rose-500/25 hover:bg-rose-500/45 border border-rose-400/40 text-rose-200 font-bold cursor-pointer"
                >
                  🗑️ DELETE
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
