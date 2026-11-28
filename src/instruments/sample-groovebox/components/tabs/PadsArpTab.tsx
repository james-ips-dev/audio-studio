/**
 * src/instruments/sample-groovebox/components/tabs/PadsArpTab.tsx
 *
 * Smart Dual-Mode 16 MPC Pad Bank + Tempo-Synced Arpeggiator:
 * - Automatically switches to `SLICE CHOPS (16)` when focused track is in Slice Mode!
 * - Also supports `SCALE NOTES (16)`, `VOICE-LED CHORDS (16)`, and `8-TRACK KIT PADS`.
 */

import React, { useState } from 'react';
import type { SampleGrooveboxEngine } from '../../audio/SampleGrooveboxEngine';
import {
  buildVoiceLedChord,
  getScaleNotes,
  midiToNoteName,
} from '../../presets/factoryProjects';
import type {
  ArpDirection,
  ArpRateDivision,
  SamplerGrooveboxProject,
  SamplerTrackConfig,
} from '../../types';

export interface PadsArpTabProps {
  project: SamplerGrooveboxProject;
  focusedTrack: SamplerTrackConfig;
  engine: SampleGrooveboxEngine;
  isExpanded?: boolean;
  arpLatchedMidis: number[];
  onSetArpLatchedMidis: (notes: number[]) => void;
  onUpdatePerformance: (
    updater: (
      prev: SamplerGrooveboxProject['performance']
    ) => SamplerGrooveboxProject['performance']
  ) => void;
  onTriggerPadNotes: (
    trackIndex: number,
    midiNotes: number[],
    velocity: number
  ) => void;
  onPromoteResampleToTrack: (trackIndex: number) => void;
}

type PadMode = 'slices' | 'scale' | 'chords' | 'kit';
type ChordFlavor = 'triad' | '7th' | '9th' | 'sus4' | 'spread';

const ARP_RATES: ArpRateDivision[] = ['1/4', '1/8', '1/8T', '1/16', '1/16T', '1/32'];

export const PadsArpTab: React.FC<PadsArpTabProps> = ({
  project,
  focusedTrack,
  engine,
  arpLatchedMidis,
  onSetArpLatchedMidis,
  onUpdatePerformance,
  onTriggerPadNotes,
  onPromoteResampleToTrack,
}) => {
  const hasSlices =
    focusedTrack.sample.keyMappingMode === 'slice' &&
    focusedTrack.sample.slices.length > 0;
  const [manualPadMode, setManualPadMode] = useState<PadMode | null>(null);
  const padMode: PadMode =
    manualPadMode ?? (hasSlices ? 'slices' : focusedTrack.isDrum ? 'kit' : 'scale');
  const [chordFlavor, setChordFlavor] = useState<ChordFlavor>('7th');
  const [isResampling, setIsResampling] = useState(false);

  const arpEnabled = project.performance.arpEnabled ?? false;
  const arpLatch = project.performance.arpLatch ?? false;
  const arpDir: ArpDirection = project.performance.arpDirection ?? 'up';
  const arpRate: ArpRateDivision = project.performance.arpRate ?? '1/16';
  const arpOctaves: 1 | 2 | 3 = project.performance.arpOctaves ?? 1;

  const scaleNotes = getScaleNotes(project.rootNote, project.scaleName, 3, 16);

  const handlePadDown = (padIdx: number) => {
    if (padMode === 'kit') {
      const tIdx = padIdx % 8;
      const midi = padIdx >= 8 ? 67 : 60;
      onTriggerPadNotes(tIdx, [midi], 0.92);
      return;
    }

    let notes: number[];
    if (padMode === 'slices') {
      notes = [48 + padIdx];
    } else if (padMode === 'chords') {
      notes = buildVoiceLedChord(
        padIdx,
        project.rootNote,
        project.scaleName,
        chordFlavor,
        focusedTrack.voiceLeading
      );
    } else {
      notes = [scaleNotes[padIdx] ?? 60 + padIdx];
    }

    if (arpEnabled) {
      if (arpLatch) {
        const primary = notes[0];
        const exists = arpLatchedMidis.includes(primary);
        onSetArpLatchedMidis(
          exists
            ? arpLatchedMidis.filter((m) => m !== primary)
            : [...arpLatchedMidis, primary]
        );
      } else {
        onSetArpLatchedMidis(notes);
      }
    }
    onTriggerPadNotes(focusedTrack.index, notes, 0.9);
  };

  const handlePadUp = () => {
    if (arpEnabled && !arpLatch) {
      onSetArpLatchedMidis([]);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 h-full overflow-hidden">
      {/* Left 8 Cols: 16 Velocity/Touch MPC Pads */}
      <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0 font-studio-mono text-[9.5px]">
          <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded-md border border-white/10">
            {(
              [
                { id: 'slices', label: '✂ SLICE CHOPS (16)' },
                { id: 'scale', label: '🎹 SCALE NOTES' },
                { id: 'chords', label: '🎶 CHORDS' },
                { id: 'kit', label: '🥁 8-TRACK KIT' },
              ] as const
            ).map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => setManualPadMode(pm.id)}
                className={`h-6 px-2 rounded font-bold cursor-pointer ${
                  padMode === pm.id
                    ? 'bg-emerald-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {pm.label}
              </button>
            ))}
          </div>

          {padMode === 'chords' && (
            <div className="flex items-center gap-1">
              {(['triad', '7th', '9th', 'sus4', 'spread'] as const).map((fl) => (
                <button
                  key={fl}
                  type="button"
                  onClick={() => setChordFlavor(fl)}
                  className={`h-6 px-2 rounded uppercase font-bold cursor-pointer ${
                    chordFlavor === fl
                      ? 'bg-purple-400 text-black'
                      : 'bg-white/5 text-gray-400'
                  }`}
                >
                  {fl}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 flex-1 min-h-0">
          {Array.from({ length: 16 }, (_, idx) => {
            const slice = focusedTrack.sample.slices[idx];
            const kitTrk = project.tracks[idx % 8];
            let title = '';
            let sub = '';
            let color = focusedTrack.color;

            if (padMode === 'slices') {
              title = `SLICE ${idx + 1}`;
              sub = slice
                ? `${((slice.endSec - slice.startSec) * 1000).toFixed(0)}ms`
                : '—';
            } else if (padMode === 'kit') {
              color = kitTrk.color;
              title = `${(idx % 8) + 1}.${kitTrk.name}`;
              sub = idx >= 8 ? '+7st HI' : 'ROOT';
            } else if (padMode === 'chords') {
              const ch = buildVoiceLedChord(
                idx,
                project.rootNote,
                project.scaleName,
                chordFlavor,
                true
              );
              title = `${midiToNoteName(ch[0])} ${chordFlavor}`;
              sub = `DEG ${(idx % 7) + 1}`;
            } else {
              const m = scaleNotes[idx] ?? 60 + idx;
              title = midiToNoteName(m);
              sub = `MIDI ${m}`;
            }

            const disabledSlice = padMode === 'slices' && !slice;
            const latched =
              arpEnabled &&
              arpLatchedMidis.includes(
                padMode === 'slices' ? 48 + idx : scaleNotes[idx] ?? 60
              );

            return (
              <button
                key={idx}
                type="button"
                disabled={disabledSlice}
                onPointerDown={() => handlePadDown(idx)}
                onPointerUp={handlePadUp}
                style={{
                  borderColor: latched ? '#FFFFFF' : `${color}66`,
                  backgroundColor: latched ? `${color}55` : '#1A1F2E',
                }}
                className="rounded-xl border-2 p-2 flex flex-col items-center justify-center gap-0.5 font-studio-mono active:scale-95 transition-all cursor-pointer disabled:opacity-25 select-none"
              >
                <span className="text-xs font-bold text-white truncate max-w-full">
                  {title}
                </span>
                <span className="text-[9px] text-gray-400">{sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right 4 Cols: Tempo-Synced Note/Slice Arpeggiator & Quick Resampler */}
      <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 min-h-0 overflow-y-auto font-studio-mono text-[10px]">
        <div className="rounded-lg bg-black/35 border border-white/10 p-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white">NOTE & SLICE ARPEGGIATOR</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdatePerformance((p) => ({
                    ...p,
                    arpEnabled: !p.arpEnabled,
                  }))
                }
                className={`h-6 px-2.5 rounded font-bold cursor-pointer ${
                  arpEnabled
                    ? 'bg-emerald-400 text-black'
                    : 'bg-white/10 text-gray-300'
                }`}
              >
                {arpEnabled ? 'ARP ON' : 'ARP OFF'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !arpLatch;
                  onUpdatePerformance((p) => ({ ...p, arpLatch: next }));
                  if (!next) onSetArpLatchedMidis([]);
                }}
                className={`h-6 px-2 rounded font-bold cursor-pointer ${
                  arpLatch
                    ? 'bg-amber-400 text-black'
                    : 'bg-white/10 text-gray-400'
                }`}
              >
                LATCH
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdatePerformance((p) => ({
                    ...p,
                    arpBeat1Sync: !p.arpBeat1Sync,
                  }))
                }
                className={`h-6 px-2 rounded font-bold cursor-pointer ${
                  project.performance.arpBeat1Sync
                    ? 'bg-sky-400 text-black'
                    : 'bg-white/10 text-gray-400'
                }`}
                title="Wait for Pattern Beat 1 (Step 1) before starting the Arp"
              >
                BEAT 1
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {ARP_RATES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() =>
                  onUpdatePerformance((p) => ({ ...p, arpRate: r }))
                }
                className={`h-6 rounded font-bold cursor-pointer ${
                  arpRate === r
                    ? 'bg-sky-400 text-black'
                    : 'bg-white/5 text-gray-400'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-1">
            {(['up', 'down', 'up-down', 'random'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() =>
                  onUpdatePerformance((p) => ({ ...p, arpDirection: d }))
                }
                className={`flex-1 h-6 rounded uppercase font-bold text-[9px] cursor-pointer ${
                  arpDir === d
                    ? 'bg-purple-400 text-black'
                    : 'bg-white/5 text-gray-400'
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <span className="text-gray-400">OCTAVES:</span>
            <div className="flex items-center gap-1">
              {([1, 2, 3] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() =>
                    onUpdatePerformance((p) => ({ ...p, arpOctaves: o }))
                  }
                  className={`h-6 px-2.5 rounded font-bold cursor-pointer ${
                    arpOctaves === o
                      ? 'bg-emerald-400 text-black'
                      : 'bg-white/5 text-gray-400'
                  }`}
                >
                  {o} OCT
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Internal Resampler Pad */}
        <div className="rounded-lg bg-black/35 border border-white/10 p-2.5 flex flex-col gap-2">
          <span className="font-bold text-fuchsia-300">
            🎙️ LIVE LOOP RESAMPLER → TRACK {focusedTrack.index + 1}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (!isResampling) {
                  engine.startResampling();
                  setIsResampling(true);
                } else {
                  engine.stopResampling();
                  setIsResampling(false);
                  onPromoteResampleToTrack(focusedTrack.index);
                }
              }}
              className={`flex-1 h-8 rounded-lg font-bold cursor-pointer ${
                isResampling
                  ? 'bg-rose-500 text-black animate-pulse'
                  : 'bg-fuchsia-500/25 hover:bg-fuchsia-500/40 border border-fuchsia-400/40 text-fuchsia-200'
              }`}
            >
              {isResampling
                ? '■ STOP & ASSIGN TO TRACK'
                : '● CAPTURE MASTER TO TRACK'}
            </button>
            {engine.hasResampledAudio() && (
              <button
                type="button"
                onClick={() => engine.downloadResampledLoopWav()}
                className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
                title="Download Resampled WAV"
              >
                ⬇ WAV
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
