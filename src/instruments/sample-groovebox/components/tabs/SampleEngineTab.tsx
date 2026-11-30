/**
 * src/instruments/sample-groovebox/components/tabs/SampleEngineTab.tsx
 *
 * Prop-driven Sampler Workstation Tab replacing `SynthEngineTab`.
 * - Beginner Mode: Sample Selector + Interactive Waveform + Quick-Chop + 6 Friendly Macros + Mutate + A/B.
 * - Pro Mode: Full Non-Destructive Slicer (Equal 4/8/16/32 + Transient Auto-Slice), Playback/Choke/Loop,
 *   Pitch & Multi-Mode Filter, Amp/Filter ADSR Envelopes, Dual LFOs, and 8-Slot Mod Matrix.
 * - Zero global singleton coupling: ready to mount directly inside a future 16-track Hybrid Groovebox!
 */

import React, { useState } from 'react';
import type { StoredSampleBlobRecord } from '../../../../core/sampleStorage';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import {
  createBeatGridSlices,
  createEqualSlices,
  detectTransientSlices,
} from '../../audio/transientSlicer';
import {
  applyBeginnerMacroToSample,
  midiToNoteName,
} from '../../presets/factoryProjects';
import type {
  ChokeGroup,
  FilterType,
  LfoWave,
  SampleCategoryTag,
  SampleEngineConfig,
  SampleModDestination,
  SampleModSource,
  SamplerGrooveboxProject,
  SamplerTrackConfig,
  Subdivision,
} from '../../types';
import { WaveformSlicerCanvas } from '../WaveformSlicerCanvas';

export interface SampleEngineTabProps {
  project: SamplerGrooveboxProject;
  track: SamplerTrackConfig;
  audioBuffer: AudioBuffer | null;
  availableSamples: StoredSampleBlobRecord[];
  isExpanded?: boolean;
  pLockLatch: boolean;
  selectedStep: { trackIndex: number; stepIndex: number } | null;
  getTrackPlayheadNormalized: (trackIndex: number) => number | null;
  onUpdateTrackSample: (
    trackIndex: number,
    updater: (prev: SampleEngineConfig) => SampleEngineConfig,
    presetNameOverride?: string
  ) => void;
  onWriteStepPLock: (paramKey: string, val: number) => void;
  onAuditionHit: (trackIndex: number, sliceIndex?: number) => void;
  onAuditionRegion: (startSec: number, endSec: number, reverse?: boolean) => void;
  onSelectSampleById: (trackIndex: number, sampleId: string) => void;
  onOpenLibraryDrawer: (initialTab?: 'projects' | 'kits' | 'import') => void;
  onQuickImportFile: (trackIndex: number, file: File) => void;
  onSaveUserSound: (
    trackIndex: number,
    name: string,
    category: SampleCategoryTag
  ) => void;
  isMicRecording: boolean;
  micLevel: number;
  micElapsedSec: number;
  onToggleMicRecord: () => void;
}

const FILTER_TYPES: FilterType[] = ['lp12', 'lp24', 'bp12', 'hp12', 'notch'];
const LFO_WAVES: LfoWave[] = ['sine', 'triangle', 'saw', 'square', 'sample-hold'];
const LFO_DIVS: Subdivision[] = ['1/4', '1/8', '1/16', '1/32', '1/8T', '1/16T', '1/8D'];
const MOD_SOURCES: SampleModSource[] = [
  'lfo1',
  'lfo2',
  'filterEnv',
  'ampEnv',
  'velocity',
  'keyTrack',
  'voiceRandom',
  'kaossX',
  'kaossY',
];
const MOD_DESTS: SampleModDestination[] = [
  'cutoff',
  'resonance',
  'pitch',
  'sampleStart',
  'loopLength',
  'drive',
  'pan',
  'level',
  'ampAttack',
  'ampDecay',
];

type ProRightSubTab = 'shaping' | 'envelopes' | 'lfo-mod' | 'slice';

export const SampleEngineTab: React.FC<SampleEngineTabProps> = ({
  project,
  track,
  audioBuffer,
  availableSamples,
  isExpanded = false,
  pLockLatch,
  selectedStep,
  getTrackPlayheadNormalized,
  onUpdateTrackSample,
  onWriteStepPLock,
  onAuditionHit,
  onAuditionRegion,
  onSelectSampleById,
  onOpenLibraryDrawer,
  onQuickImportFile,
  onSaveUserSound,
  isMicRecording,
  micLevel,
  micElapsedSec,
  onToggleMicRecord,
}) => {
  const [abSnapshot, setAbSnapshot] = useState<SampleEngineConfig | null>(null);
  const [isComparingB, setIsComparingB] = useState(false);
  const [selectedSliceIndex, setSelectedSliceIndex] = useState<number | null>(0);
  const [transientSensitivity, setTransientSensitivity] = useState<number>(0.58);
  const [proSubTab, setProSubTab] = useState<ProRightSubTab>('shaping');
  const [saveSoundOpen, setSaveSoundOpen] = useState(false);
  const [saveSoundName, setSaveSoundName] = useState('');
  const [saveSoundCategory, setSaveSoundCategory] =
    useState<SampleCategoryTag>('Drums');
  const [saveSuccessToast, setSaveSuccessToast] = useState(false);

  const openSaveSoundModal = () => {
    setSaveSoundName(track.sample.sampleName || track.presetName || track.name);
    setSaveSoundCategory(track.index < 4 ? 'Drums' : 'Bass');
    setSaveSoundOpen(true);
  };

  const saveSoundModal = saveSoundOpen ? (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={() => setSaveSoundOpen(false)}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-white/15 bg-[#151821] p-4 shadow-2xl space-y-3 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <span className="font-studio-mono text-xs font-bold text-emerald-300">
            💾 SAVE TO MY SOUNDS (TRK {track.index + 1})
          </span>
          <button
            type="button"
            onClick={() => setSaveSoundOpen(false)}
            className="text-xs text-gray-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div>
          <label className="block font-studio-mono text-[10px] text-gray-400 mb-1">
            SOUND / SAMPLE NAME
          </label>
          <input
            type="text"
            autoFocus
            value={saveSoundName}
            onChange={(e) => setSaveSoundName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && saveSoundName.trim()) {
                onSaveUserSound(track.index, saveSoundName.trim(), saveSoundCategory);
                setSaveSoundOpen(false);
                setSaveSuccessToast(true);
                window.setTimeout(() => setSaveSuccessToast(false), 1800);
              }
            }}
            className="w-full h-8 rounded-lg bg-black/50 border border-white/15 px-2.5 font-studio-mono text-xs text-white"
            placeholder="e.g. Chopped Funk Break"
          />
        </div>
        <div>
          <label className="block font-studio-mono text-[10px] text-gray-400 mb-1">
            CATEGORY TAG
          </label>
          <div className="flex flex-wrap gap-1 font-studio-mono text-[10px]">
            {(
              [
                'Drums',
                'Percussion',
                'Bass',
                'Chord',
                'Loop',
                'FX',
                'Resampled',
              ] as SampleCategoryTag[]
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSaveSoundCategory(cat)}
                className={`px-2 py-1 rounded-full border font-bold cursor-pointer ${
                  saveSoundCategory === cat
                    ? 'bg-emerald-400 text-black border-emerald-300'
                    : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1 font-studio-mono text-[10px]">
          <button
            type="button"
            onClick={() => setSaveSoundOpen(false)}
            className="h-8 px-3 rounded-lg bg-white/10 text-gray-200 font-bold cursor-pointer"
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveUserSound(
                track.index,
                saveSoundName.trim() || track.name,
                saveSoundCategory
              );
              setSaveSoundOpen(false);
              setSaveSuccessToast(true);
              window.setTimeout(() => setSaveSuccessToast(false), 1800);
            }}
            className="h-8 px-3.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-black font-bold cursor-pointer"
          >
            SAVE SOUND
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const cfg = track.sample;
  const isPro = project.mode === 'pro';
  const duration = audioBuffer?.duration ?? Math.max(0.2, cfg.trimEndSec || 1);

  const activeSliceIdx =
    selectedSliceIndex !== null && selectedSliceIndex < cfg.slices.length
      ? selectedSliceIndex
      : cfg.slices.length > 0
        ? 0
        : null;
  const activeSlice =
    activeSliceIdx !== null ? cfg.slices[activeSliceIdx] ?? null : null;

  const updateActiveSlice = (
    patch: Partial<{ attackMs: number; decayMs: number; gain: number }>
  ) => {
    if (activeSliceIdx === null) return;
    onUpdateTrackSample(track.index, (prev) => ({
      ...prev,
      slices: prev.slices.map((sl, idx) =>
        idx === activeSliceIdx ? { ...sl, ...patch } : sl
      ),
    }));
  };

  const handleCycleSample = (dir: -1 | 1) => {
    if (availableSamples.length === 0) return;
    const curIdx = availableSamples.findIndex((s) => s.sampleId === cfg.sampleId);
    const nextIdx =
      (Math.max(0, curIdx) + dir + availableSamples.length) %
      availableSamples.length;
    const next = availableSamples[nextIdx];
    if (next) {
      onSelectSampleById(track.index, next.sampleId);
    }
  };

  const handleToggleABCompare = () => {
    if (!abSnapshot) {
      setAbSnapshot(cfg);
      return;
    }
    const cur = cfg;
    setAbSnapshot(cur);
    setIsComparingB((v) => !v);
    onUpdateTrackSample(track.index, () => abSnapshot);
  };

  const handleMutate = () => {
    setAbSnapshot(cfg);
    onUpdateTrackSample(track.index, (prev) => {
      const jitter = (base: number, span: number, min = 0, max = 1) =>
        Math.min(max, Math.max(min, base + (Math.random() * 2 - 1) * span));

      let next = applyBeginnerMacroToSample(
        prev,
        'pitch',
        jitter(prev.beginnerMacros.pitch, 0.2, 0.25, 0.75)
      );
      next = applyBeginnerMacroToSample(
        next,
        'brightness',
        jitter(prev.beginnerMacros.brightness, 0.25, 0.25, 1)
      );
      next = applyBeginnerMacroToSample(
        next,
        'punch',
        jitter(prev.beginnerMacros.punch, 0.25, 0, 0.85)
      );
      next = applyBeginnerMacroToSample(
        next,
        'tail',
        jitter(prev.beginnerMacros.tail, 0.22, 0.12, 0.98)
      );
      next = applyBeginnerMacroToSample(
        next,
        'grit',
        jitter(prev.beginnerMacros.grit, 0.22, 0, 0.75)
      );
      return next;
    });
    onAuditionHit(track.index);
  };

  const handleBeginnerMacro = (
    key: keyof SampleEngineConfig['beginnerMacros'],
    val: number
  ) => {
    if (pLockLatch && selectedStep?.trackIndex === track.index) {
      if (key === 'pitch') onWriteStepPLock('pitch', Math.round((val - 0.5) * 24));
      else if (key === 'brightness')
        onWriteStepPLock('cutoff', Math.round(60 * Math.pow(19000 / 60, val)));
      else if (key === 'tail')
        onWriteStepPLock('ampDecay', Number((0.04 + Math.pow(val, 1.7) * 1.9).toFixed(3)));
      else if (key === 'startTrim')
        onWriteStepPLock('startTrim', Number((val * 0.8).toFixed(3)));
      else if (key === 'grit')
        onWriteStepPLock('grit', Number((val * 0.9).toFixed(2)));
    }
    onUpdateTrackSample(track.index, (prev) =>
      applyBeginnerMacroToSample(prev, key, val)
    );
  };

  const handleEqualSlice = (count: number) => {
    const slices = createEqualSlices(
      audioBuffer,
      cfg.trimStartSec,
      cfg.trimEndSec > cfg.trimStartSec + 0.01 ? cfg.trimEndSec : duration,
      count,
      cfg.zeroCrossSnap
    );
    onUpdateTrackSample(track.index, (prev) => ({
      ...prev,
      keyMappingMode: 'slice',
      slices,
    }));
    setSelectedSliceIndex(0);
  };

  const handleTransientAutoSlice = () => {
    if (!audioBuffer) return;
    const slices = detectTransientSlices(
      audioBuffer,
      cfg.trimStartSec,
      cfg.trimEndSec > cfg.trimStartSec + 0.01 ? cfg.trimEndSec : duration,
      transientSensitivity,
      16,
      cfg.zeroCrossSnap
    );
    onUpdateTrackSample(track.index, (prev) => ({
      ...prev,
      keyMappingMode: 'slice',
      slices,
    }));
    setSelectedSliceIndex(0);
  };

  const handleBeatGridSlice = (division: '1/8' | '1/16' = '1/8') => {
    const slices = createBeatGridSlices(
      audioBuffer,
      cfg.trimStartSec,
      cfg.trimEndSec > cfg.trimStartSec + 0.01 ? cfg.trimEndSec : duration,
      project.bpm,
      division,
      cfg.zeroCrossSnap
    );
    onUpdateTrackSample(track.index, (prev) => ({
      ...prev,
      keyMappingMode: 'slice',
      slices,
    }));
    setSelectedSliceIndex(0);
  };

  const handleClearSlices = () => {
    onUpdateTrackSample(track.index, (prev) => ({
      ...prev,
      keyMappingMode: 'chromatic',
      slices: [],
    }));
    setSelectedSliceIndex(null);
  };

  const micRecordButton = (
    <button
      type="button"
      onClick={onToggleMicRecord}
      title={
        isMicRecording
          ? 'Stop recording & load onto track'
          : 'Record sample from device microphone (Desktop / Mobile)'
      }
      className={`h-7 px-2 rounded-md border text-[10px] font-studio-mono font-bold flex items-center gap-1 cursor-pointer shrink-0 relative overflow-hidden ${
        isMicRecording
          ? 'bg-red-600 text-white border-red-400 animate-pulse'
          : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-200'
      }`}
    >
      {isMicRecording && (
        <span
          className="absolute inset-y-0 left-0 bg-white/25 pointer-events-none transition-all duration-75"
          style={{ width: `${Math.round(micLevel * 100)}%` }}
        />
      )}
      <span className="relative z-10">
        {isMicRecording ? `■ ${micElapsedSec.toFixed(1)}s` : '🎙️ MIC'}
      </span>
    </button>
  );

  const filePickerInput = (
    <label
      title="Import WAV / MP3 / OGG / FLAC audio directly onto this track"
      className="h-7 px-2 rounded-md bg-white/8 hover:bg-white/15 border border-white/15 text-[10px] font-studio-mono font-bold text-gray-200 flex items-center gap-1 cursor-pointer shrink-0"
    >
      <span>📂 LOAD</span>
      <input
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.flac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onQuickImportFile(track.index, f);
          e.currentTarget.value = '';
        }}
      />
    </label>
  );

  // ===========================================================================
  // BEGINNER PERSONA VIEW (Mirrors SynthEngineTab Beginner Grid)
  // ===========================================================================
  if (!isPro) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 md:h-full">
        {saveSoundModal}
        {/* Left Column: Sample Browser Header + Interactive Waveform + Quick Chop */}
        <div
          className={`md:col-span-5 rounded-xl border border-white/10 bg-[#151821] flex flex-col justify-between gap-2 min-h-0 overflow-y-auto studio-thin-scroll ${
            isExpanded ? 'p-3' : 'p-2'
          }`}
        >
          {/* Top Sample Selector Bar */}
          <div className="flex flex-col gap-1 shrink-0">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => handleCycleSample(-1)}
                className="h-7 w-7 rounded bg-black/50 hover:bg-white/10 border border-white/10 text-xs font-bold cursor-pointer shrink-0"
                title="Previous Sample"
              >
                ◀
              </button>
              <select
                aria-label="Track Sample Selection"
                value={cfg.sampleId ?? ''}
                onChange={(e) => onSelectSampleById(track.index, e.target.value)}
                className="h-7 flex-1 min-w-0 rounded bg-[#161A24] border border-white/15 px-2 font-studio-mono text-[10px] font-bold truncate cursor-pointer"
              >
                {availableSamples.map((s) => (
                  <option key={s.sampleId} value={s.sampleId}>
                    {s.isFactory ? '★ ' : '👤 '}
                    {s.name} ({s.durationSec.toFixed(2)}s)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleCycleSample(1)}
                className="h-7 w-7 rounded bg-black/50 hover:bg-white/10 border border-white/10 text-xs font-bold cursor-pointer shrink-0"
                title="Next Sample"
              >
                ▶
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={openSaveSoundModal}
                className="h-7 px-2 rounded-md bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-300 font-studio-mono text-[10px] font-bold cursor-pointer"
                title="Save current sample & settings to My Sounds"
              >
                {saveSuccessToast ? '✓ SAVED' : '💾 SAVE'}
              </button>
              <button
                type="button"
                onClick={() => onOpenLibraryDrawer('kits')}
                className="h-7 px-2 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 font-studio-mono text-[10px] font-bold cursor-pointer"
              >
                🥁 LIBRARY
              </button>
              {micRecordButton}
              {filePickerInput}
            </div>
          </div>

          {/* Interactive Waveform & Trim/Slice Canvas */}
          <WaveformSlicerCanvas
            audioBuffer={audioBuffer}
            config={cfg}
            accentColor={track.color}
            compact
            selectedSliceIndex={selectedSliceIndex}
            onSelectSlice={(idx) => {
              setSelectedSliceIndex(idx);
              if (
                idx !== null &&
                pLockLatch &&
                selectedStep?.trackIndex === track.index
              ) {
                onWriteStepPLock('sliceIndex', idx);
              }
            }}
            getPlayheadNormalized={() => getTrackPlayheadNormalized(track.index)}
            onUpdateTrim={(trimStartSec, trimEndSec) =>
              onUpdateTrackSample(track.index, (prev) => ({
                ...prev,
                trimStartSec,
                trimEndSec,
              }))
            }
            onUpdateSlices={(slices) =>
              onUpdateTrackSample(track.index, (prev) => ({ ...prev, slices }))
            }
            onAuditionRegion={(s, e) => onAuditionRegion(s, e, cfg.reverse)}
          />

          {/* Bottom Quick Mode, Quick Chop & Audition/Mutate Strip */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0 font-studio-mono text-[9.5px]">
            <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded-md border border-white/10">
              {(['oneshot', 'gate', 'loop'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      playbackMode: m,
                    }))
                  }
                  className={`h-6 px-2 rounded font-bold uppercase cursor-pointer transition-all ${
                    cfg.playbackMode === m
                      ? 'bg-emerald-400 text-black'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {m === 'oneshot' ? '1-SHOT' : m}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded-md border border-white/10">
              <button
                type="button"
                onClick={handleClearSlices}
                className={`h-6 px-1.5 rounded font-bold cursor-pointer ${
                  cfg.keyMappingMode === 'chromatic'
                    ? 'bg-sky-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                PITCH
              </button>
              {[4, 8, 16].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => handleEqualSlice(n)}
                  className={`h-6 px-1.5 rounded font-bold cursor-pointer ${
                    cfg.keyMappingMode === 'slice' && cfg.slices.length === n
                      ? 'bg-amber-400 text-black'
                      : 'text-gray-400 hover:text-white'
                  }`}
                  title={`Chop into ${n} equal slices`}
                >
                  ✂{n}
                </button>
              ))}
              <button
                type="button"
                onClick={handleTransientAutoSlice}
                className="h-6 px-1.5 rounded font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer"
                title="Auto-detect transient drum hits"
              >
                ⚡AUTO
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateTrackSample(track.index, (prev) => ({
                    ...prev,
                    reverse: !prev.reverse,
                  }))
                }
                className={`h-6 px-2 rounded border font-bold cursor-pointer ${
                  cfg.reverse
                    ? 'bg-amber-400 text-black border-amber-300'
                    : 'bg-white/5 text-gray-300 border-white/10 hover:text-white'
                }`}
              >
                ◀ REV
              </button>
              <button
                type="button"
                onClick={handleToggleABCompare}
                className={`h-6 px-2 rounded border font-bold cursor-pointer ${
                  isComparingB
                    ? 'bg-purple-400 text-black border-purple-300'
                    : 'bg-white/5 text-gray-300 border-white/10 hover:text-white'
                }`}
              >
                A/B
              </button>
              <button
                type="button"
                onClick={handleMutate}
                className="h-6 px-2 rounded bg-fuchsia-500/20 hover:bg-fuchsia-500/35 border border-fuchsia-400/40 text-fuchsia-200 font-bold cursor-pointer"
              >
                ✨ MUTATE
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onAuditionHit(track.index, selectedSliceIndex ?? undefined);
                }}
                style={{ backgroundColor: track.color }}
                className="h-6 px-2.5 rounded font-bold text-black shadow cursor-pointer"
              >
                ▶ HIT
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: 6 Friendly Sampler Macros (2x3 Grid with P-Lock Latch support) */}
        <div
          className={`md:col-span-7 rounded-xl border border-white/10 bg-[#151821] flex flex-col justify-start gap-2 min-h-0 overflow-y-auto studio-thin-scroll ${
            isExpanded ? 'p-3' : 'p-2'
          }`}
        >
          <div className="flex items-center justify-between mb-1 shrink-0">
            <div className="flex items-center gap-2">
              <span
                className="px-2 py-0.5 rounded text-[10px] font-studio-mono font-bold text-black"
                style={{ backgroundColor: track.color }}
              >
                {track.index + 1}. {track.name}
              </span>
              <span className="font-studio-mono text-[10px] text-gray-400">
                EASY SAMPLER MACROS • CHOP, PITCH & SHAPE
              </span>
            </div>
            {pLockLatch && selectedStep && (
              <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 font-studio-mono text-[9.5px] font-bold">
                🔒 P-LOCKING STEP {selectedStep.stepIndex + 1}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 flex-1 content-center justify-items-center overflow-y-auto">
            <RotaryKnob
              label="PITCH"
              subtitle="Tune 🎵"
              value={cfg.beginnerMacros.pitch}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.5}
              bipolar
              size={isExpanded ? 'md' : 'sm'}
              accentColor={track.color}
              formatValue={(v) => {
                const st = Math.round((v - 0.5) * 24);
                return `${st >= 0 ? '+' : ''}${st}st`;
              }}
              onChange={(v) => handleBeginnerMacro('pitch', v)}
            />
            <RotaryKnob
              label="FILTER"
              subtitle="Brightness ☀️"
              value={cfg.beginnerMacros.brightness}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.92}
              size={isExpanded ? 'md' : 'sm'}
              accentColor="#38BDF8"
              formatValue={(v) => {
                const hz = Math.round(60 * Math.pow(19000 / 60, v));
                return hz >= 1000 ? `${(hz / 1000).toFixed(1)}kHz` : `${hz}Hz`;
              }}
              onChange={(v) => handleBeginnerMacro('brightness', v)}
            />
            <RotaryKnob
              label="PUNCH"
              subtitle="Snap Zap ⚡"
              value={cfg.beginnerMacros.punch}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.15}
              size={isExpanded ? 'md' : 'sm'}
              accentColor="#FACC15"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => handleBeginnerMacro('punch', v)}
            />
            <RotaryKnob
              label="TAIL"
              subtitle="Length ☄️"
              value={cfg.beginnerMacros.tail}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.75}
              size={isExpanded ? 'md' : 'sm'}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => handleBeginnerMacro('tail', v)}
            />
            <RotaryKnob
              label="START"
              subtitle="Scrub Offset ✂️"
              value={cfg.beginnerMacros.startTrim}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              size={isExpanded ? 'md' : 'sm'}
              accentColor="#A78BFA"
              formatValue={(v) => `${Math.round(v * 82)}%`}
              onChange={(v) => handleBeginnerMacro('startTrim', v)}
            />
            <RotaryKnob
              label="GRIT"
              subtitle="Tape Drive 🔥"
              value={cfg.beginnerMacros.grit}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.05}
              size={isExpanded ? 'md' : 'sm'}
              accentColor="#F43F5E"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => handleBeginnerMacro('grit', v)}
            />
          </div>

          {cfg.keyMappingMode === 'slice' && activeSlice && activeSliceIdx !== null && (
            <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
              <span className="font-studio-mono text-[9.5px] font-bold text-emerald-300 shrink-0">
                ✂️ S{activeSliceIdx + 1} ENV
              </span>
              <div className="flex items-center gap-3">
                <RotaryKnob
                  label="ATK"
                  value={activeSlice.attackMs ?? 0}
                  min={0}
                  max={250}
                  step={2}
                  defaultValue={0}
                  size="sm"
                  accentColor="#34D399"
                  formatValue={(v) => `${Math.round(v)}ms`}
                  onChange={(v) => updateActiveSlice({ attackMs: Math.round(v) })}
                />
                <RotaryKnob
                  label="DEC"
                  value={activeSlice.decayMs ?? 0}
                  min={0}
                  max={2000}
                  step={10}
                  defaultValue={0}
                  size="sm"
                  accentColor="#38BDF8"
                  formatValue={(v) => (v === 0 ? 'FULL' : `${Math.round(v)}ms`)}
                  onChange={(v) => updateActiveSlice({ decayMs: Math.round(v) })}
                />
                <RotaryKnob
                  label="GAIN"
                  value={activeSlice.gain ?? 1}
                  min={0.1}
                  max={2}
                  step={0.02}
                  defaultValue={1}
                  size="sm"
                  accentColor="#FACC15"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateActiveSlice({ gain: Number(v.toFixed(2)) })}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ===========================================================================
  // PRO WORKSTATION VIEW (Precision Slicer + Filter/ADSR/LFO/8-Slot Mod Matrix)
  // ===========================================================================
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 md:h-full">
      {/* Left/Center (7 cols): Source Strip + High-Precision Waveform Slicer + Slice Pads */}
      <div className="md:col-span-7 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 min-h-0 overflow-y-auto studio-thin-scroll">
        {/* Module A: Sample Source, Mode, KeyMapping, Choke & Reverse */}
        <div className="flex flex-col gap-1 shrink-0 font-studio-mono text-[9.5px]">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => handleCycleSample(-1)}
              className="h-7 w-6 rounded bg-black/50 hover:bg-white/10 border border-white/10 cursor-pointer shrink-0"
            >
              ◀
            </button>
            <select
              aria-label="Pro Sample Select"
              value={cfg.sampleId ?? ''}
              onChange={(e) => onSelectSampleById(track.index, e.target.value)}
              className="h-7 flex-1 min-w-0 rounded bg-[#161A24] border border-white/15 px-2 text-[10px] font-bold truncate cursor-pointer"
            >
              {availableSamples.map((s) => (
                <option key={s.sampleId} value={s.sampleId}>
                  {s.name} ({s.channels === 1 ? 'M' : 'ST'} • {s.durationSec.toFixed(2)}s)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleCycleSample(1)}
              className="h-7 w-6 rounded bg-black/50 hover:bg-white/10 border border-white/10 cursor-pointer shrink-0"
            >
              ▶
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={openSaveSoundModal}
              className="h-7 px-2 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-300 font-bold cursor-pointer"
              title="Save current sample & settings to My Sounds"
            >
              {saveSuccessToast ? '✓ SAVED' : '💾 SAVE'}
            </button>
            <button
              type="button"
              onClick={() => onOpenLibraryDrawer('kits')}
              className="h-7 px-2 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 font-bold cursor-pointer"
            >
              🥁 BROWSE
            </button>
            {micRecordButton}
            {filePickerInput}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {/* Playback Mode */}
            <select
              aria-label="Playback Mode"
              value={cfg.playbackMode}
              onChange={(e) =>
                onUpdateTrackSample(track.index, (prev) => ({
                  ...prev,
                  playbackMode: e.target.value as SampleEngineConfig['playbackMode'],
                }))
              }
              className="h-7 rounded border border-white/15 px-1.5 font-bold cursor-pointer"
            >
              <option value="oneshot">MODE: ONE-SHOT</option>
              <option value="gate">MODE: GATE ADSR</option>
              <option value="loop">MODE: SUSTAIN LOOP</option>
            </select>

            {/* Key Mapping Mode */}
            <select
              aria-label="Key Mapping Mode"
              value={cfg.keyMappingMode}
              onChange={(e) =>
                onUpdateTrackSample(track.index, (prev) => ({
                  ...prev,
                  keyMappingMode: e.target.value as SampleEngineConfig['keyMappingMode'],
                }))
              }
              className="h-7 rounded border border-white/15 px-1.5 font-bold cursor-pointer"
            >
              <option value="chromatic">MAP: CHROMATIC</option>
              <option value="slice">MAP: SLICES ({cfg.slices.length})</option>
            </select>

            {/* Root Note */}
            <select
              aria-label="Sample Root Note"
              value={cfg.rootNote}
              onChange={(e) =>
                onUpdateTrackSample(track.index, (prev) => ({
                  ...prev,
                  rootNote: Number(e.target.value),
                }))
              }
              className="h-7 rounded border border-white/15 px-1.5 font-bold cursor-pointer"
              title="Sample Root MIDI Note"
            >
              {[36, 48, 60, 72].map((m) => (
                <option key={m} value={m}>
                  ROOT {midiToNoteName(m)}
                </option>
              ))}
            </select>

            {/* Choke Group */}
            <select
              aria-label="Choke Group"
              value={cfg.chokeGroup}
              onChange={(e) =>
                onUpdateTrackSample(track.index, (prev) => ({
                  ...prev,
                  chokeGroup: Number(e.target.value) as ChokeGroup,
                }))
              }
              className="h-7 rounded border border-white/15 px-1.5 font-bold cursor-pointer"
            >
              <option value={0}>CHOKE: OFF</option>
              <option value={1}>CHOKE GRP 1 (HATS)</option>
              <option value={2}>CHOKE GRP 2 (BASS)</option>
              <option value={3}>CHOKE GRP 3 (CHOPS)</option>
              <option value={4}>CHOKE GRP 4 (AUX)</option>
            </select>

            <button
              type="button"
              onClick={() =>
                onUpdateTrackSample(track.index, (prev) => ({
                  ...prev,
                  reverse: !prev.reverse,
                }))
              }
              className={`h-7 px-2 rounded border font-bold cursor-pointer ${
                cfg.reverse
                  ? 'bg-amber-400 text-black border-amber-300'
                  : 'bg-white/5 text-gray-300 border-white/15'
              }`}
            >
              ◀ REV
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateTrackSample(track.index, (prev) => ({
                  ...prev,
                  zeroCrossSnap: !prev.zeroCrossSnap,
                }))
              }
              title="Snap Trim & Slices to Zero-Crossings"
              className={`h-7 px-2 rounded border font-bold cursor-pointer ${
                cfg.zeroCrossSnap
                  ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/50'
                  : 'bg-white/5 text-gray-400 border-white/15'
              }`}
            >
              ZERO-X
            </button>
          </div>
        </div>

        {/* Module B: High-Precision Waveform & Slicer Canvas */}
        <WaveformSlicerCanvas
          audioBuffer={audioBuffer}
          config={cfg}
          accentColor={track.color}
          selectedSliceIndex={selectedSliceIndex}
          onSelectSlice={(idx) => {
            setSelectedSliceIndex(idx);
            if (
              idx !== null &&
              pLockLatch &&
              selectedStep?.trackIndex === track.index
            ) {
              onWriteStepPLock('sliceIndex', idx);
            }
          }}
          getPlayheadNormalized={() => getTrackPlayheadNormalized(track.index)}
          onUpdateTrim={(trimStartSec, trimEndSec) =>
            onUpdateTrackSample(track.index, (prev) => ({
              ...prev,
              trimStartSec,
              trimEndSec,
            }))
          }
          onUpdateLoop={(loopStartSec, loopEndSec) =>
            onUpdateTrackSample(track.index, (prev) => ({
              ...prev,
              loopStartSec,
              loopEndSec,
            }))
          }
          onUpdateSlices={(slices) =>
            onUpdateTrackSample(track.index, (prev) => ({ ...prev, slices }))
          }
          onAuditionRegion={(s, e) => onAuditionRegion(s, e, cfg.reverse)}
        />

        {/* Slicing Toolbar: Equal Grid + Transient Auto-Slice + Audition */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/10 shrink-0 font-studio-mono text-[9.5px]">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-gray-400 font-bold">EQUAL SLICE:</span>
            {[4, 8, 16, 32].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleEqualSlice(n)}
                className={`h-6 px-2 rounded border font-bold cursor-pointer ${
                  cfg.slices.length === n && cfg.keyMappingMode === 'slice'
                    ? 'bg-amber-400 text-black border-amber-300'
                    : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                }`}
              >
                {n}
              </button>
            ))}

            <div className="flex items-center gap-1 ml-1 pl-2 border-l border-white/10">
              <button
                type="button"
                onClick={handleTransientAutoSlice}
                className="h-6 px-2 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-300 font-bold cursor-pointer"
              >
                ⚡ TRANSIENT AUTO-SLICE
              </button>
              <button
                type="button"
                onClick={() => handleBeatGridSlice('1/8')}
                title={`Slice on 1/8 beat grid at ${project.bpm} BPM`}
                className="h-6 px-2 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-sky-300 font-bold cursor-pointer"
              >
                BPM GRID
              </button>
              <span className="text-gray-400">SENS:</span>
              <input
                type="range"
                min={0.1}
                max={0.95}
                step={0.05}
                value={transientSensitivity}
                onChange={(e) => setTransientSensitivity(Number(e.target.value))}
                className="w-16 accent-amber-400 cursor-pointer"
                title={`Transient Sensitivity: ${Math.round(transientSensitivity * 100)}%`}
              />
            </div>

            {cfg.slices.length > 0 && (
              <button
                type="button"
                onClick={handleClearSlices}
                className="h-6 px-2 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/40 text-rose-300 font-bold cursor-pointer"
              >
                CLEAR
              </button>
            )}
          </div>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onAuditionHit(track.index, selectedSliceIndex ?? undefined);
            }}
            style={{ backgroundColor: track.color }}
            className="h-6 px-3 rounded font-bold text-black shadow cursor-pointer"
          >
            ▶ AUDITION
          </button>
        </div>
      </div>

      {/* Right (5 cols): Sub-Tabbed Pitch/Filter, ADSR Envelopes & LFO/8-Slot Mod Matrix */}
      <div className="md:col-span-5 rounded-xl border border-white/10 bg-[#151821] p-2 flex flex-col gap-1.5 min-h-0 overflow-hidden">
        {/* Sub-Tab Selector */}
        <div className="flex flex-wrap items-center justify-between gap-1 shrink-0 font-studio-mono text-[8.5px]">
          <div className="flex flex-wrap items-center gap-0.5 bg-black/50 p-0.5 rounded-md border border-white/10">
            {(
              [
                { id: 'shaping', label: '🎛️ PITCH/FILT' },
                { id: 'envelopes', label: '📈 ADSR' },
                { id: 'lfo-mod', label: '🔀 LFO/MOD' },
                { id: 'slice', label: '✂️ SLICE' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setProSubTab(st.id)}
                className={`h-5 px-1.5 text-[8.5px] rounded font-bold cursor-pointer transition-all ${
                  proSubTab === st.id
                    ? 'bg-emerald-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <span className="text-gray-400 font-bold">
            POLY:{' '}
            <select
              aria-label="Track Polyphony"
              value={cfg.polyVoices}
              onChange={(e) =>
                onUpdateTrackSample(track.index, (prev) => ({
                  ...prev,
                  polyVoices: Number(e.target.value),
                }))
              }
              className="rounded border border-white/15 px-1 py-0.5 cursor-pointer"
            >
              {[1, 2, 3, 4, 6].map((v) => (
                <option key={v} value={v}>
                  {v}v
                </option>
              ))}
            </select>
          </span>
        </div>

        {/* SUB-TAB 1: PITCH, GAIN & MULTI-MODE FILTER */}
        {proSubTab === 'shaping' && (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col justify-start gap-1">
            <div className="rounded-lg bg-black/30 border border-white/5 p-1.5">
              <div className="flex items-center justify-between mb-1 font-studio-mono text-[9.5px] text-gray-400">
                <span className="font-bold text-white">PITCH, GLIDE & GAIN</span>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.pitch.keyTrack}
                    onChange={(e) =>
                      onUpdateTrackSample(track.index, (prev) => ({
                        ...prev,
                        pitch: { ...prev.pitch, keyTrack: e.target.checked },
                      }))
                    }
                  />
                  <span>KEYTRACK</span>
                </label>
              </div>
              <div className="grid grid-cols-4 gap-1.5 justify-items-center">
                <RotaryKnob
                  label="COARSE"
                  value={cfg.pitch.coarseSemis}
                  min={-24}
                  max={24}
                  step={1}
                  defaultValue={0}
                  bipolar
                  size="sm"
                  accentColor={track.color}
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}st`}
                  onChange={(v) => {
                    if (pLockLatch && selectedStep?.trackIndex === track.index) {
                      onWriteStepPLock('pitch', Math.round(v));
                    }
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      pitch: { ...prev.pitch, coarseSemis: Math.round(v) },
                    }));
                  }}
                />
                <RotaryKnob
                  label="FINE"
                  value={cfg.pitch.fineCents}
                  min={-100}
                  max={100}
                  step={1}
                  defaultValue={0}
                  bipolar
                  size="sm"
                  accentColor={track.color}
                  formatValue={(v) => `${Math.round(v)}ct`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      pitch: { ...prev.pitch, fineCents: Math.round(v) },
                    }))
                  }
                />
                <RotaryKnob
                  label="GLIDE"
                  value={cfg.pitch.glideTimeMs}
                  min={0}
                  max={800}
                  step={5}
                  defaultValue={0}
                  size="sm"
                  accentColor="#38BDF8"
                  formatValue={(v) => `${Math.round(v)}ms`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      pitch: { ...prev.pitch, glideTimeMs: Math.round(v) },
                    }))
                  }
                />
                <RotaryKnob
                  label="GAIN"
                  value={cfg.gainDb}
                  min={-18}
                  max={12}
                  step={0.5}
                  defaultValue={0}
                  bipolar
                  size="sm"
                  accentColor="#10B981"
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      gainDb: v,
                    }))
                  }
                />
              </div>
            </div>

            <div className="rounded-lg bg-black/30 border border-white/5 p-1.5">
              <div className="flex items-center justify-between mb-1 font-studio-mono text-[9.5px]">
                <span className="font-bold text-white">MULTI-MODE FILTER & DRIVE</span>
                <div className="flex items-center gap-1">
                  {FILTER_TYPES.map((ft) => (
                    <button
                      key={ft}
                      type="button"
                      onClick={() =>
                        onUpdateTrackSample(track.index, (prev) => ({
                          ...prev,
                          filter: { ...prev.filter, type: ft },
                        }))
                      }
                      className={`px-1.5 py-0.5 rounded uppercase font-bold cursor-pointer ${
                        cfg.filter.type === ft
                          ? 'bg-sky-400 text-black'
                          : 'bg-white/5 text-gray-400 hover:text-white'
                      }`}
                    >
                      {ft}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5 justify-items-center">
                <RotaryKnob
                  label="CUTOFF"
                  value={cfg.filter.cutoff}
                  min={40}
                  max={19500}
                  step={20}
                  defaultValue={18500}
                  size="sm"
                  accentColor="#38BDF8"
                  formatValue={(v) =>
                    v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`
                  }
                  onChange={(v) => {
                    if (pLockLatch && selectedStep?.trackIndex === track.index) {
                      onWriteStepPLock('cutoff', Math.round(v));
                    }
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      filter: { ...prev.filter, cutoff: Math.round(v) },
                    }));
                  }}
                />
                <RotaryKnob
                  label="RESO"
                  value={cfg.filter.resonance}
                  min={0.5}
                  max={18}
                  step={0.1}
                  defaultValue={0.85}
                  size="sm"
                  accentColor="#A78BFA"
                  formatValue={(v) => v.toFixed(1)}
                  onChange={(v) => {
                    if (pLockLatch && selectedStep?.trackIndex === track.index) {
                      onWriteStepPLock('resonance', v);
                    }
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      filter: { ...prev.filter, resonance: v },
                    }));
                  }}
                />
                <RotaryKnob
                  label="ENV AMT"
                  value={cfg.filter.envDepth}
                  min={-1}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  bipolar
                  size="sm"
                  accentColor="#FACC15"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      filter: { ...prev.filter, envDepth: v },
                    }))
                  }
                />
                <RotaryKnob
                  label="DRIVE"
                  value={cfg.filter.drive}
                  min={0}
                  max={1}
                  step={0.01}
                  defaultValue={0.05}
                  size="sm"
                  accentColor="#F43F5E"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => {
                    if (pLockLatch && selectedStep?.trackIndex === track.index) {
                      onWriteStepPLock('grit', v);
                    }
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      filter: { ...prev.filter, drive: v },
                    }));
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: AMP & FILTER ADSR ENVELOPES */}
        {proSubTab === 'envelopes' && (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col justify-start gap-1">
            <div className="rounded-lg bg-black/30 border border-white/5 p-1.5">
              <div className="font-studio-mono text-[9.5px] font-bold text-white mb-1">
                AMP ENVELOPE (ADSR)
              </div>
              <div className="grid grid-cols-4 gap-1.5 justify-items-center">
                <RotaryKnob
                  label="ATTACK"
                  value={cfg.ampEnv.attack}
                  min={0.001}
                  max={1.5}
                  step={0.005}
                  defaultValue={0.002}
                  size="sm"
                  accentColor="#10B981"
                  formatValue={(v) => `${Math.round(v * 1000)}ms`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      ampEnv: { ...prev.ampEnv, attack: v },
                    }))
                  }
                />
                <RotaryKnob
                  label="DECAY"
                  value={cfg.ampEnv.decay}
                  min={0.02}
                  max={2.5}
                  step={0.01}
                  defaultValue={0.5}
                  size="sm"
                  accentColor="#10B981"
                  formatValue={(v) => `${v.toFixed(2)}s`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      ampEnv: { ...prev.ampEnv, decay: v },
                    }))
                  }
                />
                <RotaryKnob
                  label="SUSTAIN"
                  value={cfg.ampEnv.sustain}
                  min={0}
                  max={1}
                  step={0.01}
                  defaultValue={0.8}
                  size="sm"
                  accentColor="#10B981"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      ampEnv: { ...prev.ampEnv, sustain: v },
                    }))
                  }
                />
                <RotaryKnob
                  label="RELEASE"
                  value={cfg.ampEnv.release}
                  min={0.01}
                  max={2.5}
                  step={0.01}
                  defaultValue={0.15}
                  size="sm"
                  accentColor="#10B981"
                  formatValue={(v) => `${v.toFixed(2)}s`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      ampEnv: { ...prev.ampEnv, release: v },
                    }))
                  }
                />
              </div>
            </div>

            <div className="rounded-lg bg-black/30 border border-white/5 p-1.5">
              <div className="flex items-center justify-between font-studio-mono text-[9.5px] mb-1">
                <span className="font-bold text-white">FILTER & PUNCH ENVELOPE</span>
                <span className="text-amber-300">
                  PITCH ZAP: {cfg.pitch.pitchEnvSemis}st
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 justify-items-center">
                <RotaryKnob
                  label="F.ATK"
                  value={cfg.filterEnv.attack}
                  min={0.001}
                  max={1.2}
                  step={0.005}
                  defaultValue={0.005}
                  size="sm"
                  accentColor="#FACC15"
                  formatValue={(v) => `${Math.round(v * 1000)}ms`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      filterEnv: { ...prev.filterEnv, attack: v },
                    }))
                  }
                />
                <RotaryKnob
                  label="F.DEC"
                  value={cfg.filterEnv.decay}
                  min={0.02}
                  max={2.0}
                  step={0.01}
                  defaultValue={0.28}
                  size="sm"
                  accentColor="#FACC15"
                  formatValue={(v) => `${v.toFixed(2)}s`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      filterEnv: { ...prev.filterEnv, decay: v },
                    }))
                  }
                />
                <RotaryKnob
                  label="F.SUS"
                  value={cfg.filterEnv.sustain}
                  min={0}
                  max={1}
                  step={0.01}
                  defaultValue={0.2}
                  size="sm"
                  accentColor="#FACC15"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      filterEnv: { ...prev.filterEnv, sustain: v },
                    }))
                  }
                />
                <RotaryKnob
                  label="PITCH ENV"
                  value={cfg.pitch.pitchEnvSemis}
                  min={-24}
                  max={24}
                  step={1}
                  defaultValue={0}
                  bipolar
                  size="sm"
                  accentColor="#FB923C"
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}st`}
                  onChange={(v) =>
                    onUpdateTrackSample(track.index, (prev) => ({
                      ...prev,
                      pitch: { ...prev.pitch, pitchEnvSemis: Math.round(v) },
                    }))
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: DUAL LFO + 8-SLOT MOD MATRIX */}
        {proSubTab === 'lfo-mod' && (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 font-studio-mono text-[9.5px]">
            <div className="grid grid-cols-2 gap-1.5">
              {(['lfo1', 'lfo2'] as const).map((lfoKey, idx) => {
                const lfo = cfg[lfoKey];
                return (
                  <div
                    key={lfoKey}
                    className="rounded-lg bg-black/35 border border-white/10 p-1.5 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-300">
                        LFO {idx + 1}
                      </span>
                      <label className="flex items-center gap-1 text-gray-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={lfo.sync}
                          onChange={(e) =>
                            onUpdateTrackSample(track.index, (prev) => ({
                              ...prev,
                              [lfoKey]: { ...prev[lfoKey], sync: e.target.checked },
                            }))
                          }
                        />
                        SYNC
                      </label>
                    </div>
                    <div className="flex items-center gap-1">
                      <select
                        value={lfo.wave}
                        onChange={(e) =>
                          onUpdateTrackSample(track.index, (prev) => ({
                            ...prev,
                            [lfoKey]: {
                              ...prev[lfoKey],
                              wave: e.target.value as LfoWave,
                            },
                          }))
                        }
                        className="h-6 flex-1 rounded border border-white/15 px-1"
                      >
                        {LFO_WAVES.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                      {lfo.sync ? (
                        <select
                          value={lfo.rateDiv}
                          onChange={(e) =>
                            onUpdateTrackSample(track.index, (prev) => ({
                              ...prev,
                              [lfoKey]: {
                                ...prev[lfoKey],
                                rateDiv: e.target.value as Subdivision,
                              },
                            }))
                          }
                          className="h-6 rounded border border-white/15 px-1"
                        >
                          {LFO_DIVS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="number"
                          min={0.1}
                          max={30}
                          step={0.2}
                          value={lfo.rateHz}
                          onChange={(e) =>
                            onUpdateTrackSample(track.index, (prev) => ({
                              ...prev,
                              [lfoKey]: {
                                ...prev[lfoKey],
                                rateHz: Number(e.target.value),
                              },
                            }))
                          }
                          className="h-6 w-14 rounded bg-black/50 border border-white/15 px-1 text-white"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-1">
              <div className="text-gray-400 font-bold">8-SLOT MOD MATRIX</div>
              {cfg.modMatrix.map((slot) => (
                <div
                  key={slot.id}
                  className="flex items-center gap-1 bg-black/30 rounded px-1.5 py-0.5 border border-white/5"
                >
                  <input
                    type="checkbox"
                    checked={slot.enabled}
                    onChange={(e) =>
                      onUpdateTrackSample(track.index, (prev) => ({
                        ...prev,
                        modMatrix: prev.modMatrix.map((s) =>
                          s.id === slot.id ? { ...s, enabled: e.target.checked } : s
                        ),
                      }))
                    }
                  />
                  <select
                    value={slot.source}
                    onChange={(e) =>
                      onUpdateTrackSample(track.index, (prev) => ({
                        ...prev,
                        modMatrix: prev.modMatrix.map((s) =>
                          s.id === slot.id
                            ? { ...s, source: e.target.value as SampleModSource }
                            : s
                        ),
                      }))
                    }
                    className="h-5 rounded border border-white/10 px-1 flex-1"
                  >
                    {MOD_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                  <span className="text-gray-500">→</span>
                  <select
                    value={slot.destination}
                    onChange={(e) =>
                      onUpdateTrackSample(track.index, (prev) => ({
                        ...prev,
                        modMatrix: prev.modMatrix.map((s) =>
                          s.id === slot.id
                            ? {
                                ...s,
                                destination: e.target.value as SampleModDestination,
                              }
                            : s
                        ),
                      }))
                    }
                    className="h-5 rounded border border-white/10 px-1 flex-1"
                  >
                    {MOD_DESTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={slot.depth}
                    onChange={(e) =>
                      onUpdateTrackSample(track.index, (prev) => ({
                        ...prev,
                        modMatrix: prev.modMatrix.map((s) =>
                          s.id === slot.id
                            ? { ...s, depth: Number(e.target.value), enabled: true }
                            : s
                        ),
                      }))
                    }
                    className="w-16 accent-emerald-400 cursor-pointer"
                  />
                  <span className="w-8 text-right text-gray-300">
                    {Math.round(slot.depth * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SUB-TAB 4: PER-SLICE A / D / G ENVELOPE */}
        {proSubTab === 'slice' && (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5 pr-0.5">
            {!activeSlice || activeSliceIdx === null ? (
              <div className="rounded-lg bg-black/30 border border-white/5 p-5 text-center font-studio-mono text-[10.5px] text-gray-400">
                No slices on this track yet. Use <span className="text-amber-300 font-bold">4 / 8 / 16</span> or <span className="text-amber-300 font-bold">TRANSIENT AUTO-SLICE</span> on the left to slice the sample, then tap a slice to shape its Attack, Decay &amp; Gain.
              </div>
            ) : (
              <>
                <div className="rounded-lg bg-black/30 border border-white/5 p-2.5 flex items-center justify-between gap-2 font-studio-mono text-[10px]">
                  <span className="font-bold text-emerald-300">
                    SELECTED SLICE: S{activeSliceIdx + 1} (
                    {((activeSlice.endSec - activeSlice.startSec) * 1000).toFixed(0)}ms)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveSlice({ attackMs: 0, decayMs: 0, gain: 1 })
                    }
                    className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-gray-200 font-bold cursor-pointer"
                  >
                    RESET S{activeSliceIdx + 1}
                  </button>
                </div>

                <div className="rounded-lg bg-black/30 border border-white/5 p-3 flex items-center justify-around gap-2">
                  <RotaryKnob
                    label="SLICE ATK"
                    value={activeSlice.attackMs ?? 0}
                    min={0}
                    max={250}
                    step={2}
                    defaultValue={0}
                    size="md"
                    accentColor="#34D399"
                    formatValue={(v) => `${Math.round(v)}ms`}
                    onChange={(v) => updateActiveSlice({ attackMs: Math.round(v) })}
                  />
                  <RotaryKnob
                    label="SLICE DEC"
                    value={activeSlice.decayMs ?? 0}
                    min={0}
                    max={2000}
                    step={10}
                    defaultValue={0}
                    size="md"
                    accentColor="#38BDF8"
                    formatValue={(v) => (v === 0 ? 'FULL' : `${Math.round(v)}ms`)}
                    onChange={(v) => updateActiveSlice({ decayMs: Math.round(v) })}
                  />
                  <RotaryKnob
                    label="SLICE GAIN"
                    value={activeSlice.gain ?? 1}
                    min={0.1}
                    max={2}
                    step={0.02}
                    defaultValue={1}
                    size="md"
                    accentColor="#FACC15"
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v) =>
                      updateActiveSlice({ gain: Number(v.toFixed(2)) })
                    }
                  />
                </div>

                <div className="flex flex-wrap gap-1 font-studio-mono text-[9.5px]">
                  {cfg.slices.map((_, sIdx) => (
                    <button
                      key={sIdx}
                      type="button"
                      onClick={() => {
                        setSelectedSliceIndex(sIdx);
                        onAuditionHit(track.index, sIdx);
                      }}
                      className={`h-6 px-2 rounded border font-bold cursor-pointer ${
                        activeSliceIdx === sIdx
                          ? 'bg-emerald-400 text-black border-emerald-300'
                          : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/15'
                      }`}
                    >
                      S{sIdx + 1}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {saveSoundModal}
    </div>
  );
};
