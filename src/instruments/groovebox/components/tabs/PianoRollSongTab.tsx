import React, { useEffect, useRef, useState } from 'react';
import {
  getNoteGravity,
  getScaleNotes,
  midiToNoteName,
} from '../../presets/factoryPresets';
import type { GrooveboxProject, StepData, TrackConfig } from '../../types';

export interface PianoRollSongTabProps {
  project: GrooveboxProject;
  focusedTrack: TrackConfig;
  visibleBar: number;
  currentGlobalStep?: number;
  subscribePlayheadStep?: (cb: (step: number) => void) => () => void;
  isPlaying: boolean;
  isExpanded?: boolean;
  dragExtendMode: boolean;
  onToggleDragExtendMode: () => void;
  onUpdateStepData: (
    trackIndex: number,
    stepIndex: number,
    updater: (prev: StepData) => StepData
  ) => void;
  onAnswerMeCoPlay: (trackIndex: number) => void;
  onApplyVelocityTool: (
    tool: 'accent' | 'up' | 'down' | 'alternate' | 'humanize'
  ) => void;
  onPreviewNote?: (
    trackIndex: number,
    midiNote: number,
    velocity?: number
  ) => void;
}

export const PianoRollSongTab: React.FC<PianoRollSongTabProps> = ({
  project,
  focusedTrack,
  visibleBar,
  currentGlobalStep: propGlobalStep = 0,
  subscribePlayheadStep,
  isPlaying,
  isExpanded = false,
  dragExtendMode,
  onToggleDragExtendMode,
  onUpdateStepData,
  onAnswerMeCoPlay,
  onApplyVelocityTool,
  onPreviewNote,
}) => {
  const [localGlobalStep, setLocalGlobalStep] = useState<number>(propGlobalStep);
  useEffect(() => {
    if (!subscribePlayheadStep) return;
    return subscribePlayheadStep((step) => setLocalGlobalStep(step));
  }, [subscribePlayheadStep]);
  const currentGlobalStep = subscribePlayheadStep ? localGlobalStep : propGlobalStep;

  const activePattern =
    project.patterns[project.activePatternId] ??
    Object.values(project.patterns)[0];
  const seq = activePattern.tracks[focusedTrack.index];
  const barOffset = visibleBar * 16;

  // Piano Roll Live Gesture Preview (commits only on pointer release)
  interface PianoRollGesture {
    trackIndex: number;
    originStep: number;
    currentStep: number;
    midi: number;
    paintState: boolean;
    mode: 'tie' | 'paint';
    colNotes: Record<number, number>;
  }
  const [prGesture, setPrGesture] = useState<PianoRollGesture | null>(null);
  const prGestureRef = useRef<PianoRollGesture | null>(null);
  const updateCbRef = useRef(onUpdateStepData);
  useEffect(() => {
    updateCbRef.current = onUpdateStepData;
  }, [onUpdateStepData]);

  useEffect(() => {
    const commitPrGesture = () => {
      const g = prGestureRef.current;
      if (!g) return;
      prGestureRef.current = null;
      setPrGesture(null);

      const update = updateCbRef.current;
      if (g.mode === 'tie') {
        if (g.paintState) {
          const dur = Math.min(16, Math.max(1, g.currentStep - g.originStep + 1));
          update(g.trackIndex, g.originStep, (prev) => ({
            ...prev,
            active: true,
            notes: [
              {
                midiNote: g.midi,
                velocity: prev.velocity || 0.85,
                durationSteps: dur,
                glide: false,
              },
            ],
          }));
        } else {
          update(g.trackIndex, g.originStep, (prev) => ({
            ...prev,
            active: false,
            notes: prev.notes.map((n) => ({ ...n, durationSteps: 1 })),
          }));
        }
      } else {
        const lo = Math.min(g.originStep, g.currentStep);
        const hi = Math.max(g.originStep, g.currentStep);
        for (let s = lo; s <= hi; s++) {
          const targetMidi = g.colNotes[s] ?? g.midi;
          update(g.trackIndex, s, (prev) => ({
            ...prev,
            active: g.paintState,
            notes: g.paintState
              ? [
                  {
                    midiNote: targetMidi,
                    velocity: prev.velocity || 0.85,
                    durationSteps: 1,
                    glide: false,
                  },
                ]
              : prev.notes,
          }));
        }
      }
    };

    window.addEventListener('pointerup', commitPrGesture);
    window.addEventListener('pointercancel', commitPrGesture);
    return () => {
      window.removeEventListener('pointerup', commitPrGesture);
      window.removeEventListener('pointercancel', commitPrGesture);
    };
  }, []);

  // Velocity Bar Drag-Paint Wave & Fine Control State
  const velDragRef = useRef<{
    mode: 'paint' | 'fine';
    stepIdx: number;
    lastCol: number;
    lastVel: number;
    lastY: number;
    accumVel: number;
  } | null>(null);
  const velLaneRef = useRef<HTMLDivElement | null>(null);
  const [activeVelStep, setActiveVelStep] = useState<number | null>(null);
  const [velFineMode, setVelFineMode] = useState<boolean>(false);
  const [focusedOctaveShift, setFocusedOctaveShift] = useState<-1 | 0 | 1>(0);
  const pianoRollScrollRef = useRef<HTMLDivElement | null>(null);
  const normalOctaveTopRowRef = useRef<HTMLDivElement | null>(null);

  // 3-Octave Folded Scale Grid (Low Octave, Normal Octave, High Octave — 22 in-key pitches from high to low)
  const normalBaseOctave = focusedTrack.index === 4 ? 2 : 4;
  const lowBaseOctave = Math.max(1, normalBaseOctave - 1);
  const scalePitches = getScaleNotes(
    project.rootNote,
    project.scaleName,
    lowBaseOctave,
    22
  ).reverse();

  // Normal scale pitches (middle octave) for visual highlighting & initial focus
  const normalScaleSet = new Set(
    getScaleNotes(project.rootNote, project.scaleName, normalBaseOctave, 8)
  );

  const scrollToOctaveZone = (shift: -1 | 0 | 1) => {
    setFocusedOctaveShift(shift);
    const container = pianoRollScrollRef.current;
    if (!container) return;
    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    if (shift === 1) {
      container.scrollTop = 0;
    } else if (shift === -1) {
      container.scrollTop = maxScroll;
    } else {
      // Center on the Normal Scale (middle octave, rows 7..14 of 22)
      if (normalOctaveTopRowRef.current) {
        container.scrollTop = Math.max(
          0,
          normalOctaveTopRowRef.current.offsetTop - 4
        );
      } else {
        container.scrollTop = Math.round(maxScroll * 0.5);
      }
    }
  };

  // Always start focused on the Normal Scale octave when opening Piano Roll or switching tracks
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      scrollToOctaveZone(0);
    });
    return () => cancelAnimationFrame(raf);
  }, [focusedTrack.index, project.rootNote, project.scaleName]);

  const applyStepVelocity = (stepIdx: number, nextVel: number) => {
    const clamped = Number(Math.max(0.05, Math.min(1, nextVel)).toFixed(4));
    onUpdateStepData(focusedTrack.index, stepIdx, (prev) => ({
      ...prev,
      active: true,
      velocity: clamped,
      notes: prev.notes.map((n) => ({
        ...n,
        velocity: clamped,
      })),
    }));
  };

  return (
    <div className="h-full min-h-0 overflow-hidden flex flex-col">
      {/* Full-Width Folded Scale Piano Roll + Docked Visual Velocity Lane (Columns pixel-aligned with Sequencer Grid above) */}
      <div className="studio-module-synth rounded-xl border border-white/10 bg-[#151821] px-1.5 py-1.5 flex flex-col justify-between flex-1 h-full min-h-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-0.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <span
              className="px-2 py-0.5 rounded font-studio-mono text-[10px] font-bold text-black"
              style={{ backgroundColor: focusedTrack.color }}
            >
              FOLDED SCALE PIANO ROLL // {focusedTrack.name}
            </span>
            <button
              type="button"
              onClick={onToggleDragExtendMode}
              className={`px-2 py-0.5 rounded font-studio-mono text-[10px] font-bold border transition-colors cursor-pointer ${
                dragExtendMode
                  ? 'bg-amber-400/20 text-amber-300 border-amber-400/50'
                  : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
              }`}
              title="Synced with Sequencer DRAG button: Toggle between dragging multi-step sustaining note ties vs painting 1-step notes"
            >
              {dragExtendMode
                ? '↔ DRAG: EXTEND TIE'
                : '✏️ DRAG: PAINT STEPS'}
            </button>
            <button
              type="button"
              onClick={() => onAnswerMeCoPlay(focusedTrack.index)}
              className="px-2 py-0.5 rounded bg-violet-500/25 hover:bg-violet-500/40 text-violet-200 border border-violet-400/40 font-studio-mono text-[10px] font-bold cursor-pointer"
            >
              🪄 ANSWER ME
            </button>

            {/* 3-Octave Range Quick Focus Switcher (Always starts focused on Normal Scale) */}
            <div className="flex items-center gap-0.5 bg-black/50 p-0.5 rounded border border-white/10 font-studio-mono text-[9px]">
              <button
                type="button"
                onClick={() => scrollToOctaveZone(1)}
                title="Scroll to High Octave (+1 Oct)"
                className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                  focusedOctaveShift === 1
                    ? 'bg-sky-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                ▲ +1 OCT
              </button>
              <button
                type="button"
                onClick={() => scrollToOctaveZone(0)}
                title="Focus Normal Scale Octave (Default)"
                className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                  focusedOctaveShift === 0
                    ? 'bg-emerald-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                ● NORMAL (OCT {normalBaseOctave})
              </button>
              <button
                type="button"
                onClick={() => scrollToOctaveZone(-1)}
                title="Scroll to Low Octave (-1 Oct)"
                className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                  focusedOctaveShift === -1
                    ? 'bg-sky-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                ▼ -1 OCT
              </button>
            </div>
          </div>

          {/* One-Tap Velocity Sculpting Tools */}
          <div className="flex items-center gap-1 font-studio-mono text-[9px]">
            <button
              type="button"
              onClick={() => onApplyVelocityTool('accent')}
              className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-gray-300 cursor-pointer"
            >
              ACCENT 1/4
            </button>
            <button
              type="button"
              onClick={() => onApplyVelocityTool('up')}
              className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-gray-300 cursor-pointer"
            >
              ↗ UP
            </button>
            <button
              type="button"
              onClick={() => onApplyVelocityTool('down')}
              className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-gray-300 cursor-pointer"
            >
              ↘ DOWN
            </button>
            <button
              type="button"
              onClick={() => onApplyVelocityTool('humanize')}
              className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 cursor-pointer"
            >
              HUMANIZE
            </button>
          </div>
        </div>

        {/* 3-Octave Folded Scale Grid (Scrollable, columns aligned 1:1 with Sequencer Grid above) */}
        <div
          ref={pianoRollScrollRef}
          className="flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex flex-col gap-0.5 my-0.5 relative"
        >
          {scalePitches.map((midi, rowIdx) => {
            const gravity = getNoteGravity(midi, project.rootNote);
            const isNormalOctave = normalScaleSet.has(midi);
            const isTopOfNormalOctave = rowIdx === 7;
            return (
              <div
                key={midi}
                ref={isTopOfNormalOctave ? normalOctaveTopRowRef : undefined}
                className={`flex items-center gap-1.5 shrink-0 ${
                  isExpanded ? 'h-[21px]' : 'h-[18px]'
                } ${
                  isNormalOctave ? 'bg-white/[0.02]' : 'opacity-85'
                }`}
              >
                <span
                  onPointerDown={() =>
                    onPreviewNote?.(focusedTrack.index, midi, 0.85)
                  }
                  className={`w-44 sm:w-52 shrink-0 font-studio-mono text-[9.5px] font-bold px-2 rounded truncate flex items-center justify-between h-full cursor-pointer ${
                    gravity === 'home'
                      ? 'text-emerald-300 bg-emerald-500/15'
                      : gravity === 'color'
                        ? 'text-sky-300 bg-sky-500/15'
                        : 'text-gray-400 bg-white/5'
                  } ${isNormalOctave ? 'border-l-2 border-emerald-400' : ''}`}
                >
                  <span className="flex items-center gap-1.5">
                    <span>{midiToNoteName(midi)}</span>
                    <span className="text-[7.5px] opacity-70 uppercase">
                      {gravity}
                    </span>
                  </span>
                  {isNormalOctave && gravity === 'home' && (
                    <span className="text-[8px] text-emerald-300">★ SCALE ROOT/5TH</span>
                  )}
                </span>

                <div className="grid grid-cols-16 gap-1 flex-1 h-full">
                  {Array.from({ length: 16 }, (_, cIdx) => {
                    const patBars = Math.max(1, activePattern?.bars || 1);
                    const polyLen =
                      !seq?.lengthSteps || seq.lengthSteps === 16
                        ? patBars * 16
                        : seq.lengthSteps;
                    const stepIdx = (barOffset + cIdx) % polyLen;
                    const step = seq?.steps[stepIdx];
                    const rawHasNote =
                      Boolean(step?.active) &&
                      Boolean(step?.notes.some((n) => n.midiNote === midi));

                    // Check if covered by an earlier active step's multi-beat tie on this pitch row
                    let tieSourceStepIdx: number | null = null;
                    let isTieEnd = false;
                    if (!rawHasNote && seq) {
                      for (
                        let prevIdx = stepIdx - 1;
                        prevIdx >= Math.max(0, stepIdx - 15);
                        prevIdx--
                      ) {
                        const prevStep = seq.steps[prevIdx];
                        if (prevStep?.active) {
                          const matchingNote = prevStep.notes.find(
                            (n) => n.midiNote === midi
                          );
                          if (matchingNote) {
                            const dur = matchingNote.durationSteps || 1;
                            if (prevIdx + dur > stepIdx) {
                              tieSourceStepIdx = prevIdx;
                              isTieEnd = prevIdx + dur - 1 === stepIdx;
                            }
                          }
                          break;
                        }
                      }
                    }

                    let hasNote = rawHasNote;
                    let isTiedContinuation = tieSourceStepIdx !== null;
                    let noteDuration =
                      step?.notes.find((n) => n.midiNote === midi)
                        ?.durationSteps ?? 1;

                    if (prGesture && prGesture.trackIndex === focusedTrack.index) {
                      if (prGesture.mode === 'paint') {
                        const lo = Math.min(prGesture.originStep, prGesture.currentStep);
                        const hi = Math.max(prGesture.originStep, prGesture.currentStep);
                        if (stepIdx >= lo && stepIdx <= hi) {
                          const targetMidi = prGesture.colNotes[stepIdx] ?? prGesture.midi;
                          if (prGesture.paintState) {
                            hasNote = targetMidi === midi;
                            isTiedContinuation = false;
                            noteDuration = 1;
                          } else {
                            hasNote = false;
                            isTiedContinuation = false;
                          }
                        }
                      } else if (prGesture.midi === midi) {
                        if (prGesture.paintState) {
                          const hi = Math.max(prGesture.originStep, prGesture.currentStep);
                          if (stepIdx === prGesture.originStep) {
                            hasNote = true;
                            noteDuration = Math.min(16, hi - prGesture.originStep + 1);
                          } else if (stepIdx > prGesture.originStep && stepIdx <= hi) {
                            isTiedContinuation = true;
                            isTieEnd = stepIdx === hi;
                          }
                        } else if (stepIdx === prGesture.originStep) {
                          hasNote = false;
                        }
                      }
                    }

                    const isPlayhead =
                      isPlaying && currentGlobalStep % polyLen === stepIdx;

                    return (
                      <button
                        key={cIdx}
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();

                          // Shift+Click extends the nearest preceding active note on this row up to this step
                          if (e.shiftKey && seq) {
                            for (let pIdx = stepIdx - 1; pIdx >= 0; pIdx--) {
                              const pStep = seq.steps[pIdx];
                              if (
                                pStep?.active &&
                                pStep.notes.some((n) => n.midiNote === midi)
                              ) {
                                const newDur = Math.min(
                                  16,
                                  stepIdx - pIdx + 1
                                );
                                onUpdateStepData(
                                  focusedTrack.index,
                                  pIdx,
                                  (prev) => ({
                                    ...prev,
                                    active: true,
                                    notes: prev.notes.map((n) => ({
                                      ...n,
                                      durationSteps: newDur,
                                    })),
                                  })
                                );
                                return;
                              }
                            }
                          }

                          // Clicking a tied continuation cell truncates the tie length
                          if (tieSourceStepIdx !== null) {
                            const srcIdx = tieSourceStepIdx;
                            onUpdateStepData(
                              focusedTrack.index,
                              srcIdx,
                              (prev) => ({
                                ...prev,
                                notes: prev.notes.map((n) => ({
                                  ...n,
                                  durationSteps: Math.max(1, stepIdx - srcIdx),
                                })),
                              })
                            );
                            return;
                          }

                          const nextActive = !rawHasNote;
                          onPreviewNote?.(
                            focusedTrack.index,
                            midi,
                            step?.velocity || 0.85
                          );
                          const g: PianoRollGesture = {
                            trackIndex: focusedTrack.index,
                            originStep: stepIdx,
                            currentStep: stepIdx,
                            midi,
                            paintState: nextActive,
                            mode: dragExtendMode ? 'tie' : 'paint',
                            colNotes: { [stepIdx]: midi },
                          };
                          prGestureRef.current = g;
                          setPrGesture(g);
                        }}
                        onPointerEnter={() => {
                          const g = prGestureRef.current;
                          if (!g || g.trackIndex !== focusedTrack.index) return;
                          if (g.mode === 'tie') {
                            if (g.midi === midi && g.currentStep !== stepIdx) {
                              const next = { ...g, currentStep: stepIdx };
                              prGestureRef.current = next;
                              setPrGesture(next);
                            }
                          } else {
                            const next: PianoRollGesture = {
                              ...g,
                              currentStep: stepIdx,
                              colNotes: { ...g.colNotes, [stepIdx]: midi },
                            };
                            prGestureRef.current = next;
                            setPrGesture(next);
                          }
                        }}
                        style={{
                          backgroundColor: hasNote
                            ? focusedTrack.color
                            : isTiedContinuation
                              ? `${focusedTrack.color}60`
                              : isPlayhead
                                ? 'rgba(255,255,255,0.22)'
                                : Math.floor(cIdx / 4) % 2 === 0
                                  ? '#2E3856'
                                  : '#0F131E',
                          borderColor: isPlayhead
                            ? '#FFFFFF'
                            : isTiedContinuation
                              ? focusedTrack.color
                              : 'rgba(255,255,255,0.06)',
                        }}
                        className={`relative rounded-xs border transition-none flex items-center justify-center cursor-pointer touch-none-control overflow-visible ${
                          cIdx > 0 && cIdx % 4 === 0
                            ? "ml-1.5 before:content-[''] before:absolute before:-left-[5px] before:inset-y-0 before:w-[2px] before:rounded-full before:bg-white/30"
                            : ''
                        }`}
                      >
                        {hasNote && noteDuration > 1 && (
                          <span className="font-studio-mono text-[7px] font-bold text-black leading-none">
                            ═{noteDuration}
                          </span>
                        )}
                        {isTiedContinuation && (
                          <span className="font-studio-mono text-[7px] font-bold text-white leading-none">
                            {isTieEnd ? '═►' : '══'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Docked Bottom Per-Note Visual Velocity Lane (Aligned 1:1 with Sequencer Steps above) */}
        <div
          className={`flex items-end gap-1.5 pt-1 border-t border-white/10 relative shrink-0 ${
            isExpanded ? 'h-24' : 'h-10'
          }`}
        >
          <div className="w-44 sm:w-52 shrink-0 flex flex-col justify-between h-full py-0.5 px-2">
            <span className="font-studio-mono text-[9px] font-bold text-gray-300">
              STEP VELOCITY LANE
            </span>
            <span className="font-studio-mono text-[8px] text-gray-400 leading-tight">
              {velFineMode ? (
                <span className="px-1 py-0.2 rounded bg-amber-500 text-black font-bold uppercase">
                  10× FINE ADJUST
                </span>
              ) : (
                'Drag across bars to paint wave'
              )}
            </span>
          </div>
          <div
            ref={velLaneRef}
            onPointerDown={(e) => {
              const lane = velLaneRef.current;
              if (!lane) return;
              e.preventDefault();
              e.stopPropagation();
              lane.setPointerCapture(e.pointerId);

              const rect = lane.getBoundingClientRect();
              const patBars = Math.max(1, activePattern?.bars || 1);
              const polyLen =
                !seq?.lengthSteps || seq.lengthSteps === 16
                  ? patBars * 16
                  : seq.lengthSteps;

              const col = Math.min(
                15,
                Math.max(
                  0,
                  Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * 16)
                )
              );
              const stepIdx = (barOffset + col) % polyLen;
              const fine = e.shiftKey;
              setActiveVelStep(stepIdx);
              setVelFineMode(fine);

              if (fine) {
                const startVel = seq?.steps[stepIdx]?.active
                  ? seq.steps[stepIdx].velocity
                  : 0.75;
                velDragRef.current = {
                  mode: 'fine',
                  stepIdx,
                  lastCol: col,
                  lastVel: startVel,
                  lastY: e.clientY,
                  accumVel: startVel,
                };
              } else {
                const relY =
                  1 -
                  Math.max(
                    0,
                    Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))
                  );
                const vel = Math.max(0.05, Math.min(1, relY));
                applyStepVelocity(stepIdx, vel);
                velDragRef.current = {
                  mode: 'paint',
                  stepIdx,
                  lastCol: col,
                  lastVel: vel,
                  lastY: e.clientY,
                  accumVel: vel,
                };
              }
            }}
            onPointerMove={(e) => {
              const drag = velDragRef.current;
              const lane = velLaneRef.current;
              if (!drag || !lane) return;
              e.preventDefault();
              e.stopPropagation();

              const rect = lane.getBoundingClientRect();
              const patBars = Math.max(1, activePattern?.bars || 1);
              const polyLen =
                !seq?.lengthSteps || seq.lengthSteps === 16
                  ? patBars * 16
                  : seq.lengthSteps;

              if (drag.mode === 'fine') {
                const fine = e.shiftKey;
                setVelFineMode(fine);
                const dy = drag.lastY - e.clientY;
                drag.lastY = e.clientY;
                const nextVel = Math.max(
                  0.05,
                  Math.min(1, drag.accumVel + dy / (fine ? 480 : 64))
                );
                drag.accumVel = nextVel;
                applyStepVelocity(drag.stepIdx, nextVel);
                return;
              }

              const curCol = Math.min(
                15,
                Math.max(
                  0,
                  Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * 16)
                )
              );
              const relY =
                1 -
                Math.max(
                  0,
                  Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))
                );
              const curVel = Math.max(0.05, Math.min(1, relY));

              // Smoothly interpolate across any columns skipped during a fast brush sweep
              const startCol = drag.lastCol;
              const startVel = drag.lastVel;
              const dist = Math.abs(curCol - startCol);
              if (dist <= 1) {
                const sIdx = (barOffset + curCol) % polyLen;
                applyStepVelocity(sIdx, curVel);
                setActiveVelStep(sIdx);
              } else {
                const stepDir = curCol > startCol ? 1 : -1;
                for (let k = 1; k <= dist; k++) {
                  const interpCol = startCol + k * stepDir;
                  const t = k / dist;
                  const interpVel = startVel + (curVel - startVel) * t;
                  const sIdx = (barOffset + interpCol) % polyLen;
                  applyStepVelocity(sIdx, interpVel);
                  setActiveVelStep(sIdx);
                }
              }

              drag.lastCol = curCol;
              drag.lastVel = curVel;
              drag.stepIdx = (barOffset + curCol) % polyLen;
            }}
            onPointerUp={(e) => {
              velDragRef.current = null;
              setActiveVelStep(null);
              setVelFineMode(false);
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore
              }
            }}
            onPointerCancel={() => {
              velDragRef.current = null;
              setActiveVelStep(null);
              setVelFineMode(false);
            }}
            className="grid grid-cols-16 gap-1 flex-1 h-full items-end cursor-crosshair touch-none-control"
          >
            {Array.from({ length: 16 }, (_, cIdx) => {
              const patBars = Math.max(1, activePattern?.bars || 1);
              const polyLen =
                !seq?.lengthSteps || seq.lengthSteps === 16
                  ? patBars * 16
                  : seq.lengthSteps;
              const stepIdx = (barOffset + cIdx) % polyLen;
              const step = seq?.steps[stepIdx];
              const vel = step?.active ? step.velocity : 0.15;
              const isEditingThis = activeVelStep === stepIdx;

              return (
                <div
                  key={cIdx}
                  onWheel={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const fine = e.shiftKey;
                    setVelFineMode(fine);
                    const dir = e.deltaY < 0 ? 1 : -1;
                    const stepDelta = fine ? 1 / 127 : 0.05;
                    const baseVel = step?.active ? step.velocity : 0.5;
                    applyStepVelocity(stepIdx, baseVel + dir * stepDelta);
                    window.setTimeout(() => setVelFineMode(false), 500);
                  }}
                  title={`Step ${stepIdx + 1} Velocity: ${Math.round(vel * 127)} / 127 (${Math.round(vel * 100)}%) — Drag across bars to draw wave pattern • Shift+Drag for 10× Fine`}
                  className={`h-full bg-black/50 rounded-xs flex flex-col justify-end p-0.2 border border-white/5 relative pointer-events-auto ${
                    cIdx > 0 && cIdx % 4 === 0
                      ? "ml-1.5 before:content-[''] before:absolute before:-left-[5px] before:inset-y-0 before:w-[2px] before:rounded-full before:bg-white/30"
                      : ''
                  }`}
                >
                  {isEditingThis && (
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-1 rounded bg-black/90 text-white font-studio-mono text-[7.5px] font-bold z-20 pointer-events-none">
                      {Math.round(vel * 127)}
                    </span>
                  )}
                  <div
                    style={{
                      height: `${Math.round(vel * 100)}%`,
                      backgroundColor: step?.active
                        ? focusedTrack.color
                        : 'rgba(255,255,255,0.15)',
                    }}
                    className="w-full rounded-xs transition-none pointer-events-none"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
