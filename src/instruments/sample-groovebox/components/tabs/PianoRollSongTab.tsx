/**
 * src/instruments/sample-groovebox/components/tabs/PianoRollSongTab.tsx
 *
 * Smart Dual-Mode Piano Roll & Paintable Visual Velocity Lane:
 * - Columns 1..16 are pixel-aligned with `StepSequencerGrid` (`w-44 sm:w-52` left label + `gap-1.5` + `grid-cols-16 gap-1`).
 * - Visual Velocity Lane supports smooth finger/mouse wave-painting across steps.
 * - Switches automatically between Folded Scale Piano Roll and Named Slice Chop Roll.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  getScaleNotes,
  midiToNoteName,
} from '../../presets/factoryProjects';
import type {
  SamplerGrooveboxProject,
  SamplerTrackConfig,
  StepData,
} from '../../types';

export interface PianoRollSongTabProps {
  project: SamplerGrooveboxProject;
  focusedTrack: SamplerTrackConfig;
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
  onPreviewNote: (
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

  const pat =
    project.patterns[project.activePatternId] ??
    Object.values(project.patterns)[0];
  const seq = pat.tracks[focusedTrack.index];
  const barOffset = visibleBar * 16;

  interface PianoRollGesture {
    trackIndex: number;
    originStep: number;
    currentStep: number;
    midi: number;
    paintState: boolean;
    mode: 'tie' | 'paint';
    colNotes: Record<number, number>;
    singleNoteRow: boolean;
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
          const dur = Math.max(1, g.currentStep - g.originStep + 1);
          update(g.trackIndex, g.originStep, (prev) => ({
            ...prev,
            active: true,
            notes: g.singleNoteRow
              ? [
                  {
                    midiNote: g.midi,
                    velocity: prev.velocity,
                    durationSteps: dur,
                    glide: false,
                  },
                ]
              : [
                  ...(prev.active
                    ? prev.notes.filter((n) => n.midiNote !== g.midi)
                    : []),
                  {
                    midiNote: g.midi,
                    velocity: prev.velocity,
                    durationSteps: dur,
                    glide: false,
                  },
                ],
          }));
        } else {
          update(g.trackIndex, g.originStep, (prev) => {
            const remaining = prev.notes.filter((n) => n.midiNote !== g.midi);
            return {
              ...prev,
              active: remaining.length > 0,
              notes:
                remaining.length > 0
                  ? remaining
                  : [
                      {
                        midiNote: g.midi,
                        velocity: prev.velocity,
                        durationSteps: 1,
                        glide: false,
                      },
                    ],
            };
          });
        }
      } else {
        const lo = Math.min(g.originStep, g.currentStep);
        const hi = Math.max(g.originStep, g.currentStep);
        for (let s = lo; s <= hi; s++) {
          const targetMidi = g.colNotes[s] ?? g.midi;
          update(g.trackIndex, s, (prev) => {
            if (!g.paintState) {
              const remaining = prev.notes.filter(
                (n) => n.midiNote !== targetMidi
              );
              return {
                ...prev,
                active: remaining.length > 0,
                notes:
                  remaining.length > 0
                    ? remaining
                    : [
                        {
                          midiNote: targetMidi,
                          velocity: prev.velocity,
                          durationSteps: 1,
                          glide: false,
                        },
                      ],
              };
            }
            return {
              ...prev,
              active: true,
              notes: g.singleNoteRow
                ? [
                    {
                      midiNote: targetMidi,
                      velocity: prev.velocity,
                      durationSteps: 1,
                      glide: false,
                    },
                  ]
                : [
                    ...(prev.active
                      ? prev.notes.filter((n) => n.midiNote !== targetMidi)
                      : []),
                    {
                      midiNote: targetMidi,
                      velocity: prev.velocity,
                      durationSteps: 1,
                      glide: false,
                    },
                  ],
            };
          });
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
  const velLaneRef = useRef<HTMLDivElement | null>(null);
  const velPaintingRef = useRef<{ active: boolean; lastCol: number }>({
    active: false,
    lastCol: -1,
  });
  const [activeVelStep, setActiveVelStep] = useState<number | null>(null);

  const isSliceMode =
    focusedTrack.sample.keyMappingMode === 'slice' &&
    focusedTrack.sample.slices.length > 0;

  const rows: { midi: number; label: string; highlight: boolean }[] = isSliceMode
    ? focusedTrack.sample.slices.map((sl, idx) => ({
        midi: 48 + idx,
        label: `✂ S${idx + 1} (${((sl.endSec - sl.startSec) * 1000).toFixed(0)}ms)`,
        highlight: idx % 4 === 0,
      }))
    : getScaleNotes(project.rootNote, project.scaleName, 3, 16)
        .slice()
        .reverse()
        .map((m) => ({
          midi: m,
          label: midiToNoteName(m),
          highlight: (m - project.rootNote) % 12 === 0,
        }));

  const playStep = currentGlobalStep % Math.max(1, seq.lengthSteps);

  const paintVelocityAtPointer = (clientX: number, clientY: number) => {
    const lane = velLaneRef.current;
    if (!lane) return;
    const rect = lane.getBoundingClientRect();
    const relX = Math.max(0, Math.min(0.9999, (clientX - rect.left) / Math.max(1, rect.width)));
    const col = Math.floor(relX * 16);
    const stepIdx = barOffset + col;
    const relY = 1 - (clientY - rect.top) / Math.max(1, rect.height);
    const nextVel = Number(Math.max(0.05, Math.min(1, relY)).toFixed(2));

    setActiveVelStep(stepIdx);
    velPaintingRef.current.lastCol = col;

    onUpdateStepData(focusedTrack.index, stepIdx, (prev) => ({
      ...prev,
      velocity: nextVel,
      notes: prev.notes.map((n) => ({
        ...n,
        velocity: nextVel,
      })),
    }));
  };

  return (
    <div className="h-full w-full rounded-xl border border-white/10 bg-[#151821] px-1.5 py-1.5 flex flex-col gap-1 overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-1 font-studio-mono text-[9.5px] shrink-0">
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-0.5 rounded font-bold text-black"
            style={{ backgroundColor: focusedTrack.color }}
          >
            {focusedTrack.index + 1}.{focusedTrack.name} —{' '}
            {isSliceMode ? 'SLICE CHOP ROLL' : 'CHROMATIC PIANO ROLL'}
          </span>
          <button
            type="button"
            onClick={onToggleDragExtendMode}
            className={`h-5 px-2 rounded border font-bold cursor-pointer ${
              dragExtendMode
                ? 'bg-purple-500/25 text-purple-200 border-purple-400/50'
                : 'bg-white/5 text-gray-400 border-white/10'
            }`}
          >
            {dragExtendMode ? '━ DRAG EXTEND' : '🖌️ PAINT'}
          </button>
          <button
            type="button"
            onClick={() => onAnswerMeCoPlay(focusedTrack.index)}
            className="h-5 px-2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold cursor-pointer"
          >
            🤖 AUTO-GROOVE
          </button>
        </div>

        <div className="flex items-center gap-1">
          <span className="text-gray-400">VEL TOOLS:</span>
          {(
            [
              { id: 'accent', label: 'ACCENT' },
              { id: 'up', label: '↗ RAMP' },
              { id: 'down', label: '↘ FADE' },
              { id: 'alternate', label: 'ALT' },
              { id: 'humanize', label: 'HUMAN' },
            ] as const
          ).map((tl) => (
            <button
              key={tl.id}
              type="button"
              onClick={() => onApplyVelocityTool(tl.id)}
              className="h-5 px-1.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 font-bold cursor-pointer"
            >
              {tl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Note / Slice Grid — Left column (w-44 sm:w-52) + gap-1.5 + grid-cols-16 gap-1 aligns 1:1 with StepSequencerGrid */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 border border-white/10 rounded-lg bg-[#0A0C12] py-1">
        {rows.map((row) => (
          <div key={row.midi} className="flex items-center gap-1.5 min-h-[20px]">
            <button
              type="button"
              onClick={() => onPreviewNote(focusedTrack.index, row.midi, 0.9)}
              className={`w-44 sm:w-52 shrink-0 h-5 px-2 rounded text-left font-studio-mono text-[9px] font-bold truncate cursor-pointer ${
                row.highlight
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                  : 'bg-[#161A26] text-gray-300 hover:bg-white/10'
              }`}
            >
              {row.label}
            </button>

            <div className="grid grid-cols-16 gap-1 flex-1 h-5">
              {Array.from({ length: 16 }, (_, col) => {
                const stepIdx = barOffset + col;
                const st = seq.steps[stepIdx];
                const rawMatching = st?.active
                  ? st.notes.find((n) => n.midiNote === row.midi)
                  : undefined;

                let isCoveredTie = false;
                for (let prev = 0; prev < col; prev++) {
                  const pSt = seq.steps[barOffset + prev];
                  const pNote = pSt?.active
                    ? pSt.notes.find((n) => n.midiNote === row.midi)
                    : undefined;
                  if (pNote && prev + pNote.durationSteps > col) {
                    isCoveredTie = true;
                    break;
                  }
                }

                let showActive = Boolean(rawMatching);
                if (prGesture && prGesture.trackIndex === focusedTrack.index) {
                  if (prGesture.mode === 'paint') {
                    const lo = Math.min(prGesture.originStep, prGesture.currentStep);
                    const hi = Math.max(prGesture.originStep, prGesture.currentStep);
                    if (stepIdx >= lo && stepIdx <= hi) {
                      const targetMidi = prGesture.colNotes[stepIdx] ?? prGesture.midi;
                      if (prGesture.paintState) {
                        if (targetMidi === row.midi) showActive = true;
                        else if (prGesture.singleNoteRow) showActive = false;
                      } else if (targetMidi === row.midi) {
                        showActive = false;
                        isCoveredTie = false;
                      }
                    }
                  } else if (prGesture.midi === row.midi) {
                    if (prGesture.paintState) {
                      const hi = Math.max(prGesture.originStep, prGesture.currentStep);
                      if (stepIdx === prGesture.originStep) showActive = true;
                      else if (stepIdx > prGesture.originStep && stepIdx <= hi)
                        isCoveredTie = true;
                    } else if (stepIdx === prGesture.originStep) {
                      showActive = false;
                    }
                  }
                }

                const isHead = isPlaying && playStep === stepIdx;

                return (
                  <button
                    key={col}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      const nextPaint = !rawMatching;
                      if (nextPaint) {
                        onPreviewNote(focusedTrack.index, row.midi, 0.88);
                      }
                      const g: PianoRollGesture = {
                        trackIndex: focusedTrack.index,
                        originStep: stepIdx,
                        currentStep: stepIdx,
                        midi: row.midi,
                        paintState: nextPaint,
                        mode: dragExtendMode ? 'tie' : 'paint',
                        colNotes: { [stepIdx]: row.midi },
                        singleNoteRow: isSliceMode || focusedTrack.isDrum,
                      };
                      prGestureRef.current = g;
                      setPrGesture(g);
                    }}
                    onPointerEnter={() => {
                      const g = prGestureRef.current;
                      if (!g || g.trackIndex !== focusedTrack.index) return;
                      if (g.mode === 'tie') {
                        if (g.midi === row.midi && g.currentStep !== stepIdx) {
                          const next = { ...g, currentStep: stepIdx };
                          prGestureRef.current = next;
                          setPrGesture(next);
                        }
                      } else {
                        const next: PianoRollGesture = {
                          ...g,
                          currentStep: stepIdx,
                          colNotes: { ...g.colNotes, [stepIdx]: row.midi },
                        };
                        prGestureRef.current = next;
                        setPrGesture(next);
                      }
                    }}
                    style={{
                      backgroundColor: showActive
                        ? focusedTrack.color
                        : isCoveredTie
                          ? `${focusedTrack.color}66`
                          : Math.floor(col / 4) % 2 === 0
                            ? '#2E3856'
                            : '#0F131E',
                      borderColor: isHead ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                    }}
                    className={`relative h-full rounded-xs border cursor-pointer touch-none ${
                      col > 0 && col % 4 === 0
                        ? "ml-1.5 before:content-[''] before:absolute before:-left-[5px] before:inset-y-0 before:w-[2px] before:rounded-full before:bg-white/30"
                        : ''
                    }`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Bottom 16-Step Paintable Wave Velocity Lane (Pixel-Aligned with Sequencer Steps) */}
      <div
        className={`${
          isExpanded ? 'h-24' : 'h-10'
        } shrink-0 flex items-center gap-1.5 pt-0.5`}
      >
        <div className="w-44 sm:w-52 shrink-0 px-2 font-studio-mono text-[9px] text-gray-400 font-bold flex items-center justify-between">
          <span>VELOCITY WAVE</span>
          {activeVelStep !== null && (
            <span className="text-emerald-300">
              S{activeVelStep + 1}:{' '}
              {Math.round((seq.steps[activeVelStep]?.velocity ?? 0.8) * 100)}%
            </span>
          )}
        </div>
        <div
          ref={velLaneRef}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            velPaintingRef.current.active = true;
            paintVelocityAtPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!velPaintingRef.current.active) return;
            e.preventDefault();
            paintVelocityAtPointer(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            velPaintingRef.current = { active: false, lastCol: -1 };
            setActiveVelStep(null);
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // Ignore
            }
          }}
          onPointerCancel={() => {
            velPaintingRef.current = { active: false, lastCol: -1 };
            setActiveVelStep(null);
          }}
          className="grid grid-cols-16 gap-1 flex-1 h-full items-end bg-black/45 py-1 rounded border border-white/10 touch-none cursor-crosshair select-none"
          title="Drag horizontally & vertically to paint a velocity wave across steps"
        >
          {Array.from({ length: 16 }, (_, col) => {
            const stepIdx = barOffset + col;
            const st = seq.steps[stepIdx];
            const vel = st?.velocity ?? 0.8;
            const isActiveBar = activeVelStep === stepIdx;
            return (
              <div
                key={col}
                className={`relative h-full w-full rounded-xs flex items-end overflow-visible pointer-events-none border ${
                  isActiveBar
                    ? 'border-white/60 bg-white/15'
                    : 'border-transparent bg-white/5'
                } ${
                  col > 0 && col % 4 === 0
                    ? "ml-1.5 before:content-[''] before:absolute before:-left-[5px] before:inset-y-0 before:w-[2px] before:rounded-full before:bg-white/30"
                    : ''
                }`}
              >
                <div
                  style={{
                    height: `${Math.round(vel * 100)}%`,
                    backgroundColor: st?.active
                      ? focusedTrack.color
                      : 'rgba(255,255,255,0.22)',
                  }}
                  className="w-full transition-none"
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
