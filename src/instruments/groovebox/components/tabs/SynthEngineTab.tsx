import React, { useEffect, useRef, useState } from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { GrooveboxAudioEngine } from '../../audio/GrooveboxAudioEngine';
import {
  getSynthModule,
  listSynthModules,
  resolveTrackEngineId,
} from '../../audio/synthModules/registry';
import { renderSynthModulePanel } from '../synthModules/panelRegistry';
import { MODULE_PRESETS, mutateModuleParams } from '../synthModules/moduleMeta';
import {
  applyBeginnerMacroToSynth,
  applyPresetItemToSynth,
  TRACK_PRESET_BANKS,
} from '../../presets/factoryPresets';
import type {
  FilterType,
  GrooveboxProject,
  LfoWave,
  ModMatrixDestination,
  ModMatrixSource,
  OscillatorWave,
  ProSynthConfig,
  Subdivision,
  SynthEngineId,
  TrackConfig,
  VoiceMode,
} from '../../types';
import type { GrooveboxSoundCategory } from '../../userSoundsStorage';

export interface SynthEngineTabProps {
  project: GrooveboxProject;
  track: TrackConfig;
  engine: GrooveboxAudioEngine;
  isExpanded?: boolean;
  pLockLatch: boolean;
  selectedStep: { trackIndex: number; stepIndex: number } | null;
  onUpdateTrackSynth: (
    trackIndex: number,
    updater: (prev: ProSynthConfig) => ProSynthConfig,
    presetNameOverride?: string
  ) => void;
  onWriteStepPLock: (paramKey: string, val: number) => void;
  onSelectTrackEngine?: (trackIndex: number, engineId: SynthEngineId) => void;
  onUpdateTrackModuleParams?: (
    trackIndex: number,
    engineId: SynthEngineId,
    updater: (prev: Record<string, unknown>) => Record<string, unknown>
  ) => void;
  onAuditionHit: (trackIndex: number) => void;
  onSaveUserSound: (
    trackIndex: number,
    name: string,
    category: GrooveboxSoundCategory
  ) => void;
}

const WAVEFORMS: OscillatorWave[] = [
  'sine',
  'triangle',
  'sawtooth',
  'square',
  'pwm',
  'supersaw',
];
const FILTER_TYPES: FilterType[] = ['lp12', 'lp24', 'bp12', 'hp12', 'notch'];
const LFO_WAVES: LfoWave[] = ['sine', 'triangle', 'saw', 'square', 'sample-hold'];
const LFO_DIVISIONS: Subdivision[] = ['1/4', '1/8', '1/16', '1/32', '1/4T', '1/8T', '1/16T', '1/8D', '1/16D'];
const VOICE_MODES: VoiceMode[] = ['mono', 'poly', 'unison'];

function evalWaveSample(wave: OscillatorWave, phase: number): number {
  const p = ((phase % 1) + 1) % 1;
  if (wave === 'sine') return Math.sin(p * Math.PI * 2);
  if (wave === 'triangle') {
    return p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
  }
  if (wave === 'sawtooth') return 2 * p - 1;
  if (wave === 'square') return p < 0.5 ? 1 : -1;
  if (wave === 'pwm') return p < 0.28 ? 1 : -1;
  return (
    0.55 * (2 * p - 1) +
    0.3 * (2 * ((p * 1.03 + 0.2) % 1) - 1) +
    0.15 * (2 * ((p * 0.97 + 0.6) % 1) - 1)
  );
}

function buildOscWaveformPath(
  wave: OscillatorWave,
  w: number,
  h: number,
  options?: {
    coarse?: number;
    fine?: number;
    level?: number;
    fmDepth?: number;
    modWave?: OscillatorWave;
    modCoarse?: number;
    sub1Level?: number;
    sub2Level?: number;
    noiseLevel?: number;
    filterType?: FilterType;
    cutoff?: number;
    resonance?: number;
    drive?: number;
    ampEnv?: { attack: number; decay: number; sustain: number; release: number };
  }
): string {
  const samples = 128;
  const mid = h / 2;
  const amp = h * 0.36 * Math.max(0.08, options?.level ?? 1);
  const coarse = options?.coarse ?? 0;
  const fine = options?.fine ?? 0;
  const baseCycles = 2 * Math.min(3.5, Math.max(0.45, Math.pow(2, coarse / 24 + fine / 2400)));
  const fmDepth = options?.fmDepth ?? 0;
  const modWave = options?.modWave ?? 'sine';
  const modCycles =
    2 * Math.min(3.5, Math.max(0.45, Math.pow(2, (options?.modCoarse ?? 0) / 24)));
  const sub1 = options?.sub1Level ?? 0;
  const sub2 = options?.sub2Level ?? 0;
  const noise = options?.noiseLevel ?? 0;

  // Compute raw waveform samples
  const raw = new Float32Array(samples + 1);
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const modVal = fmDepth > 0 ? evalWaveSample(modWave, t * modCycles) * fmDepth * 0.55 : 0;
    let yNorm = evalWaveSample(wave, t * baseCycles + modVal);
    if (sub1 > 0.02) {
      yNorm = yNorm * 0.78 + Math.sin(t * baseCycles * 0.5 * Math.PI * 2) * sub1 * 0.35;
    }
    if (sub2 > 0.02) {
      yNorm = yNorm * 0.85 + Math.sin(t * baseCycles * 0.25 * Math.PI * 2) * sub2 * 0.25;
    }
    if (noise > 0.02) {
      const pseudoNoise = Math.sin(i * 12.9898) * 43758.5453;
      yNorm += ((pseudoNoise - Math.floor(pseudoNoise)) * 2 - 1) * noise * 0.28;
    }
    raw[i] = yNorm;
  }

  // Apply visual ZDF filter & resonance + drive shaping
  const filterType = options?.filterType ?? 'lp12';
  const cutoffNorm = Math.min(
    1,
    Math.max(0, Math.log((options?.cutoff ?? 18000) / 40) / Math.log(18000 / 40))
  );
  const resoNorm = Math.min(1, Math.max(0, ((options?.resonance ?? 1) - 0.5) / 17.5));
  const drive = options?.drive ?? 0;

  // Alpha for 1-pole / 2-pole filter smoothing
  const alpha = 0.05 + Math.pow(cutoffNorm, 1.5) * 0.92;
  let lp1 = raw[0];
  let lp2 = raw[0];
  let prevRaw = raw[0];

  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const xIn = raw[i];
    const diff = xIn - prevRaw;
    prevRaw = xIn;

    // Resonant feedback + 2-stage state-variable approximation
    const fb = resoNorm * 0.65 * (lp1 - lp2);
    lp1 += alpha * (xIn + fb - lp1);
    lp2 += alpha * (lp1 - lp2);

    let filtered = xIn;
    if (filterType === 'lp12') {
      filtered = lp1 + resoNorm * 0.32 * (lp1 - lp2);
    } else if (filterType === 'lp24') {
      filtered = lp2 + resoNorm * 0.42 * (lp1 - lp2);
    } else if (filterType === 'hp12') {
      filtered = (xIn - lp1) * (1.15 - cutoffNorm * 0.35) + resoNorm * 0.28 * diff;
    } else if (filterType === 'bp12') {
      filtered = (lp1 - lp2) * (1.8 + resoNorm * 1.4);
    } else if (filterType === 'notch') {
      filtered = xIn - (lp1 - lp2) * (0.95 - resoNorm * 0.3);
    }

    if (drive > 0.01) {
      const k = 1 + drive * 3.8;
      filtered = Math.tanh(filtered * k) / Math.tanh(k);
    }

    // Apply ADSR amplitude envelope shaping across the waveform trace
    let envScale = 1;
    if (options?.ampEnv) {
      const { attack, decay, sustain, release } = options.ampEnv;
      const aSpan = Math.min(0.32, Math.max(0.015, (attack / 0.8) * 0.32));
      const dSpan = Math.min(0.36, Math.max(0.04, (decay / 1.5) * 0.36));
      const rSpan = Math.min(0.32, Math.max(0.03, (release / 1.8) * 0.32));
      const holdEnd = Math.max(aSpan + dSpan, 1 - rSpan);
      const t = i / samples;
      if (t < aSpan) {
        envScale = t / aSpan;
      } else if (t < aSpan + dSpan) {
        const dProg = (t - aSpan) / dSpan;
        envScale = 1 - (1 - sustain) * dProg;
      } else if (t < holdEnd) {
        envScale = sustain;
      } else {
        const rProg = (t - holdEnd) / Math.max(0.01, 1 - holdEnd);
        envScale = sustain * (1 - rProg);
      }
      envScale = Math.max(0.04, envScale);
    }

    const clamped = Math.max(-1.15, Math.min(1.15, filtered * envScale));
    const x = (i / samples) * w;
    const y = mid - clamped * amp;
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}
const MOD_SOURCES: ModMatrixSource[] = [
  'lfo1',
  'lfo2',
  'filterEnv',
  'modEnv',
  'modSeq',
  'velocity',
  'keyTrack',
  'voiceRandom',
  'osc2Fm',
  'kaossX',
  'kaossY',
  'macro1',
  'macro2',
];
const MOD_DESTS: ModMatrixDestination[] = [
  'cutoff',
  'resonance',
  'drive',
  'osc1Pitch',
  'osc2Pitch',
  'pwm',
  'fmCrossMod',
  'osc1Level',
  'osc2Level',
  'sub1Level',
  'sub2Level',
  'noiseLevel',
  'pan',
  'stereoWidth',
  'unisonDetune',
  'glideTime',
  'ampAttack',
  'ampDecay',
  'filterEnvAmt',
  'lfo1Rate',
  'lfo2Rate',
  'reverbSend',
  'delaySend',
];

export const SynthEngineTab: React.FC<SynthEngineTabProps> = ({
  project,
  track,
  engine,
  isExpanded = false,
  pLockLatch,
  selectedStep,
  onUpdateTrackSynth,
  onWriteStepPLock,
  onSelectTrackEngine,
  onUpdateTrackModuleParams,
  onAuditionHit,
  onSaveUserSound,
}) => {
  const [mutatedSparkle, setMutatedSparkle] = useState(false);
  const [selectedModulePreset, setSelectedModulePreset] = useState<
    Record<string, string>
  >({});
  const [saveSoundOpen, setSaveSoundOpen] = useState(false);
  const [saveSoundName, setSaveSoundName] = useState('');
  const [saveSoundCategory, setSaveSoundCategory] =
    useState<GrooveboxSoundCategory>('Custom');
  const [saveSuccessToast, setSaveSuccessToast] = useState(false);

  const openSaveSoundModal = () => {
    const defaultCat: GrooveboxSoundCategory =
      track.index < 4 ? 'Drum' : track.index === 4 ? 'Bass' : 'Lead';
    setSaveSoundName(track.presetName || track.name);
    setSaveSoundCategory(defaultCat);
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
            SOUND NAME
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
            placeholder="e.g. Warm Sub Bass"
          />
        </div>
        <div>
          <label className="block font-studio-mono text-[10px] text-gray-400 mb-1">
            CATEGORY TAG
          </label>
          <div className="flex flex-wrap gap-1 font-studio-mono text-[10px]">
            {(
              ['Drum', 'Bass', 'Lead', 'Pad', 'Chord', 'FX', 'Custom'] as GrooveboxSoundCategory[]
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

  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cutoffMacroRef = useRef<number>(track.synth.beginnerMacros.cutoff);

  useEffect(() => {
    cutoffMacroRef.current = track.synth.beginnerMacros.cutoff;
  }, [track.synth.beginnerMacros.cutoff]);

  // Live Zero-Crossing Oscilloscope Canvas Renderer (re-binds only on layout/track color changes for zero-lag response)
  useEffect(() => {
    const canvas = scopeCanvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    let rafId = 0;
    let buf = new Float32Array(256);

    const render = (ts: number) => {
      rafId = requestAnimationFrame(render);

      const w = canvas.width;
      const h = canvas.height;
      ctx2d.fillStyle = '#0A0C12';
      ctx2d.fillRect(0, 0, w, h);

      // Center grid line
      ctx2d.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(0, h / 2);
      ctx2d.lineTo(w, h / 2);
      ctx2d.stroke();

      const masterAnalyser = engine.getMasterAnalyser();
      if (masterAnalyser) {
        if (buf.length !== masterAnalyser.fftSize) {
          buf = new Float32Array(masterAnalyser.fftSize);
        }
        masterAnalyser.getFloatTimeDomainData(buf);
      }

      // Scan backwards from the tail of the buffer for the most recent rising zero-crossing
      const drawSamples = Math.min(128, buf.length);
      const tailStart = Math.max(1, buf.length - drawSamples);
      const searchFloor = Math.max(1, tailStart - 64);
      let zeroIdx = tailStart;
      for (let i = tailStart; i >= searchFloor; i--) {
        if (buf[i - 1] < 0 && buf[i] >= 0) {
          zeroIdx = i;
          break;
        }
      }

      ctx2d.strokeStyle = track.color;
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      for (let i = 0; i < drawSamples; i++) {
        const x = (i / (drawSamples - 1)) * w;
        const sample = masterAnalyser
          ? buf[zeroIdx + i] || 0
          : Math.sin((i / 28) * Math.PI * 2 + ts * 0.005) *
            0.35 *
            cutoffMacroRef.current;
        const y = h / 2 - sample * (h * 0.42);
        if (i === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      ctx2d.stroke();
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [engine, project.mode, isExpanded, track.color]);

  const handleMacroChange = (
    key: keyof ProSynthConfig['beginnerMacros'],
    val: number
  ) => {
    if (pLockLatch && selectedStep?.trackIndex === track.index) {
      if (key === 'cutoff') {
        onWriteStepPLock('cutoff', Math.round(40 * Math.pow(18000 / 40, val)));
      } else if (key === 'resonance') {
        onWriteStepPLock('resonance', Number((0.5 + val * 15.5).toFixed(2)));
      } else if (key === 'fmDirt') {
        onWriteStepPLock('fmDirt', Number((val * 0.85).toFixed(2)));
      } else if (key === 'ampDecay') {
        onWriteStepPLock('ampDecay', Number((val * 1.25).toFixed(3)));
      }
    }

    onUpdateTrackSynth(track.index, (prev) =>
      applyBeginnerMacroToSynth(prev, key, val)
    );
  };

  const handleMutate = () => {
    setMutatedSparkle(true);
    window.setTimeout(() => setMutatedSparkle(false), 750);

    onUpdateTrackSynth(track.index, (prev) => {
      let next = { ...prev };
      const jitter = (base: number, span: number, min = 0, max = 1) =>
        Math.min(max, Math.max(min, base + (Math.random() * 2 - 1) * span));

      next = applyBeginnerMacroToSynth(
        next,
        'cutoff',
        jitter(prev.beginnerMacros.cutoff, 0.25)
      );
      next = applyBeginnerMacroToSynth(
        next,
        'resonance',
        jitter(prev.beginnerMacros.resonance, 0.22)
      );
      next = applyBeginnerMacroToSynth(
        next,
        'fmDirt',
        jitter(prev.beginnerMacros.fmDirt, 0.25)
      );
      next = applyBeginnerMacroToSynth(
        next,
        'ampDecay',
        jitter(prev.beginnerMacros.ampDecay, 0.2, 0.06, 0.95)
      );
      next = applyBeginnerMacroToSynth(
        next,
        'detune',
        jitter(prev.beginnerMacros.detune, 0.25)
      );
      return next;
    });
    onAuditionHit(track.index);
  };

  const handleSelectPresetByName = (presetName: string) => {
    const bank = TRACK_PRESET_BANKS[track.index] ?? [];
    const chosen = bank.find((p) => p.name === presetName);
    if (!chosen) return;
    onUpdateTrackSynth(
      track.index,
      (prev) => applyPresetItemToSynth(prev, chosen),
      chosen.name
    );
    onAuditionHit(track.index);
  };

  const handleCyclePreset = (dir: -1 | 1) => {
    const bank = TRACK_PRESET_BANKS[track.index] ?? [];
    if (bank.length === 0) return;
    const currentIdx = bank.findIndex((p) => p.name === track.presetName);
    const nextIdx = (currentIdx + dir + bank.length) % bank.length;
    const chosen = bank[nextIdx];

    onUpdateTrackSynth(
      track.index,
      (prev) => applyPresetItemToSynth(prev, chosen),
      chosen.name
    );
    onAuditionHit(track.index);
  };

  const isPro = project.mode === 'pro';
  const s = track.synth;
  const activeEngineId = resolveTrackEngineId(track);
  const availableModules = listSynthModules();
  const activeModule = getSynthModule(activeEngineId);
  const moduleParams: Record<string, unknown> =
    activeEngineId !== 'pro-synth'
      ? (track.moduleParams?.[activeEngineId] ??
        activeModule.createDefaultParams(track.index, track))
      : {};
  const modulePresets =
    activeEngineId !== 'pro-synth' ? (MODULE_PRESETS[activeEngineId] ?? []) : [];
  const modulePresetKey = `${track.index}:${activeEngineId}`;
  const currentModulePresetName =
    selectedModulePreset[modulePresetKey] ?? modulePresets[0]?.name ?? '';

  const applyModulePreset = (presetName: string) => {
    const chosen = modulePresets.find((p) => p.name === presetName);
    if (!chosen) return;
    setSelectedModulePreset((prev) => ({
      ...prev,
      [modulePresetKey]: chosen.name,
    }));
    onUpdateTrackModuleParams?.(track.index, activeEngineId, (prev) => ({
      ...prev,
      ...chosen.patch,
    }));
    onAuditionHit(track.index);
  };

  const cycleModulePreset = (dir: -1 | 1) => {
    if (modulePresets.length === 0) return;
    const idx = modulePresets.findIndex((p) => p.name === currentModulePresetName);
    const nextIdx = (idx + dir + modulePresets.length) % modulePresets.length;
    applyModulePreset(modulePresets[nextIdx].name);
  };

  const handleMutateActive = () => {
    if (activeEngineId === 'pro-synth') {
      handleMutate();
      return;
    }
    setMutatedSparkle(true);
    window.setTimeout(() => setMutatedSparkle(false), 750);
    onUpdateTrackModuleParams?.(track.index, activeEngineId, (prev) =>
      mutateModuleParams(prev)
    );
    onAuditionHit(track.index);
  };

  const updateModuleField = (patch: Record<string, unknown>) => {
    onUpdateTrackModuleParams?.(track.index, activeEngineId, (prev) => ({
      ...prev,
      ...patch,
    }));
  };

  const extraControlClass =
    'h-5 w-[112px] bg-black/60 rounded border border-white/15 px-1.5 font-studio-mono text-[10px] font-bold text-white cursor-pointer shrink-0';

  const renderExtraControl = (): React.ReactNode => {
    if (activeEngineId === 'pro-synth') {
      return (
        <select
          aria-label="Voice Mode"
          value={s.voice.mode}
          onChange={(e) => {
            const mode = e.target.value as VoiceMode;
            onUpdateTrackSynth(track.index, (prev) => ({
              ...prev,
              voice: { ...prev.voice, mode },
            }));
          }}
          className={extraControlClass}
        >
          {VOICE_MODES.map((m) => (
            <option key={m} value={m} className="bg-[#12151E]">
              {m.toUpperCase()}
            </option>
          ))}
        </select>
      );
    }

    if (
      activeEngineId === 'tr-808' ||
      activeEngineId === 'tr-909' ||
      activeEngineId === 'linndrum'
    ) {
      const kt = Boolean(moduleParams.keyTrack);
      return (
        <select
          aria-label="Drum Keytrack"
          value={kt ? 'on' : 'off'}
          onChange={(e) => updateModuleField({ keyTrack: e.target.value === 'on' })}
          className={extraControlClass}
        >
          <option value="off" className="bg-[#12151E]">
            KEYTRACK OFF
          </option>
          <option value="on" className="bg-[#12151E]">
            KEYTRACK ON
          </option>
        </select>
      );
    }

    if (activeEngineId === 'juno-106') {
      const chorus = String(moduleParams.chorusMode ?? 'I');
      return (
        <select
          aria-label="Juno-106 Chorus Mode"
          value={chorus}
          onChange={(e) => updateModuleField({ chorusMode: e.target.value })}
          className={extraControlClass}
        >
          <option value="off" className="bg-[#12151E]">
            CHORUS: OFF
          </option>
          <option value="I" className="bg-[#12151E]">
            CHORUS: I
          </option>
          <option value="II" className="bg-[#12151E]">
            CHORUS: II
          </option>
          <option value="I+II" className="bg-[#12151E]">
            CHORUS: I+II
          </option>
        </select>
      );
    }

    if (activeEngineId === 'tb-303') {
      const slideOn = Boolean(moduleParams.alwaysSlide);
      return (
        <select
          aria-label="TB-303 Auto Slide"
          value={slideOn ? 'on' : 'off'}
          onChange={(e) => updateModuleField({ alwaysSlide: e.target.value === 'on' })}
          className={extraControlClass}
        >
          <option value="off" className="bg-[#12151E]">
            SLIDE: OFF
          </option>
          <option value="on" className="bg-[#12151E]">
            SLIDE: ON
          </option>
        </select>
      );
    }

    if (activeEngineId === 'sh-101') {
      const color = String(moduleParams.chassisColor ?? 'grey');
      return (
        <select
          aria-label="SH-101 Chassis Color"
          value={color}
          onChange={(e) => updateModuleField({ chassisColor: e.target.value })}
          className={extraControlClass}
        >
          <option value="grey" className="bg-[#12151E]">
            CHASSIS: GREY
          </option>
          <option value="red" className="bg-[#12151E]">
            CHASSIS: RED
          </option>
          <option value="blue" className="bg-[#12151E]">
            CHASSIS: BLUE
          </option>
        </select>
      );
    }

    if (activeEngineId === 'bass-station-2') {
      const fMode = String(moduleParams.filterMode ?? 'classic');
      const fSlope = String(moduleParams.filterSlope ?? '24dB');
      return (
        <select
          aria-label="Bass Station II Filter Mode"
          value={`${fMode}:${fSlope}`}
          onChange={(e) => {
            const [filterMode, filterSlope] = e.target.value.split(':');
            updateModuleField({ filterMode, filterSlope });
          }}
          className={extraControlClass}
        >
          <option value="classic:24dB" className="bg-[#12151E]">
            CLASSIC 24dB
          </option>
          <option value="classic:12dB" className="bg-[#12151E]">
            CLASSIC 12dB
          </option>
          <option value="acid:24dB" className="bg-[#12151E]">
            ACID 24dB
          </option>
          <option value="acid:12dB" className="bg-[#12151E]">
            ACID 12dB
          </option>
        </select>
      );
    }

    if (activeEngineId === 'jupiter-8') {
      const slope = String(moduleParams.filterSlope ?? '24dB');
      return (
        <select
          aria-label="Jupiter-8 Filter Slope"
          value={slope}
          onChange={(e) => updateModuleField({ filterSlope: e.target.value })}
          className={extraControlClass}
        >
          <option value="24dB" className="bg-[#12151E]">
            VCF: 24dB
          </option>
          <option value="12dB" className="bg-[#12151E]">
            VCF: 12dB
          </option>
        </select>
      );
    }

    if (activeEngineId === 'oberheim-obxa') {
      const fMode = String(moduleParams.filterMode ?? '24dB');
      return (
        <select
          aria-label="OB-Xa Filter Slope"
          value={fMode}
          onChange={(e) => updateModuleField({ filterMode: e.target.value })}
          className={extraControlClass}
        >
          <option value="24dB" className="bg-[#12151E]">
            VCF: 24dB
          </option>
          <option value="12dB" className="bg-[#12151E]">
            VCF: 12dB
          </option>
        </select>
      );
    }

    if (activeEngineId === 'arp-odyssey') {
      const rev = String(moduleParams.filterRev ?? 'mk2');
      return (
        <select
          aria-label="ARP Odyssey Filter Revision"
          value={rev}
          onChange={(e) => updateModuleField({ filterRev: e.target.value })}
          className={extraControlClass}
        >
          <option value="mk1" className="bg-[#12151E]">
            VCF: MK1
          </option>
          <option value="mk2" className="bg-[#12151E]">
            VCF: MK2
          </option>
          <option value="mk3" className="bg-[#12151E]">
            VCF: MK3
          </option>
        </select>
      );
    }

    if (activeEngineId === 'korg-ms2000') {
      const modMode = String(moduleParams.osc2ModMode ?? 'off');
      return (
        <select
          aria-label="MS2000 Osc Mod Mode"
          value={modMode}
          onChange={(e) => updateModuleField({ osc2ModMode: e.target.value })}
          className={extraControlClass}
        >
          <option value="off" className="bg-[#12151E]">
            MOD: OFF
          </option>
          <option value="cross" className="bg-[#12151E]">
            MOD: CROSS
          </option>
          <option value="ring" className="bg-[#12151E]">
            MOD: RING
          </option>
        </select>
      );
    }

    if (activeEngineId === 'yamaha-dx7') {
      const alg = String(moduleParams.algorithm ?? 'epiano');
      return (
        <select
          aria-label="DX7 Algorithm"
          value={alg}
          onChange={(e) => updateModuleField({ algorithm: e.target.value })}
          className={extraControlClass}
        >
          <option value="epiano" className="bg-[#12151E]">
            ALG 1: PAIR
          </option>
          <option value="stack" className="bg-[#12151E]">
            ALG 2: STACK
          </option>
          <option value="bass3to1" className="bg-[#12151E]">
            ALG 3: 3→1
          </option>
          <option value="parallel" className="bg-[#12151E]">
            ALG 4: ORGAN
          </option>
        </select>
      );
    }

    if (activeEngineId === 'prophet-5') {
      const slop = Number(moduleParams.vintageSlop ?? 0.35);
      const bucket =
        slop < 0.15 ? '0' : slop < 0.5 ? '0.35' : slop < 0.8 ? '0.65' : '1';
      return (
        <select
          aria-label="Prophet-5 Vintage Slop"
          value={bucket}
          onChange={(e) =>
            updateModuleField({ vintageSlop: Number(e.target.value) })
          }
          className={extraControlClass}
        >
          <option value="0" className="bg-[#12151E]">
            SLOP: CLEAN
          </option>
          <option value="0.35" className="bg-[#12151E]">
            SLOP: VINTAGE
          </option>
          <option value="0.65" className="bg-[#12151E]">
            SLOP: WARM
          </option>
          <option value="1" className="bg-[#12151E]">
            SLOP: DRIFT
          </option>
        </select>
      );
    }

    if (activeEngineId === 'minimoog-d') {
      const glide = Number(moduleParams.glideMs ?? 25);
      const bucket =
        glide < 5 ? '0' : glide < 50 ? '25' : glide < 120 ? '85' : '180';
      return (
        <select
          aria-label="Minimoog Glide"
          value={bucket}
          onChange={(e) =>
            updateModuleField({ glideMs: Number(e.target.value) })
          }
          className={extraControlClass}
        >
          <option value="0" className="bg-[#12151E]">
            GLIDE: OFF
          </option>
          <option value="25" className="bg-[#12151E]">
            GLIDE: SHORT
          </option>
          <option value="85" className="bg-[#12151E]">
            GLIDE: MED
          </option>
          <option value="180" className="bg-[#12151E]">
            GLIDE: LONG
          </option>
        </select>
      );
    }

    if (activeEngineId === 'korg-ms20') {
      const glide = Number(moduleParams.portamentoMs ?? 20);
      const bucket =
        glide < 5 ? '0' : glide < 45 ? '20' : glide < 110 ? '75' : '160';
      return (
        <select
          aria-label="MS-20 Portamento"
          value={bucket}
          onChange={(e) =>
            updateModuleField({ portamentoMs: Number(e.target.value) })
          }
          className={extraControlClass}
        >
          <option value="0" className="bg-[#12151E]">
            GLIDE: OFF
          </option>
          <option value="20" className="bg-[#12151E]">
            GLIDE: SHORT
          </option>
          <option value="75" className="bg-[#12151E]">
            GLIDE: MED
          </option>
          <option value="160" className="bg-[#12151E]">
            GLIDE: LONG
          </option>
        </select>
      );
    }

    return null;
  };

  const engineSelector = (
    <select
      aria-label="Track Synth Engine"
      title="Select Synth Engine Module for this track"
      value={activeEngineId}
      onChange={(e) =>
        onSelectTrackEngine?.(track.index, e.target.value as SynthEngineId)
      }
      className="h-5 w-[132px] bg-black/65 rounded border border-sky-400/35 px-1.5 font-studio-mono text-[10px] font-bold text-sky-300 cursor-pointer shrink-0"
    >
      {availableModules.map((mod) => (
        <option key={mod.id} value={mod.id} className="bg-[#12151E] text-white">
          {mod.shortName}
        </option>
      ))}
    </select>
  );

  // Standardized single-row header across ALL synths & modes:
  // [TRK 1] | [SYNTH] | [PATCH] | [EXTRA] | [HIT] | [MUTATE] | [SAVE]
  const unifiedHeaderBar = (
    <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-[#151821] px-2 py-0.5 shrink-0 overflow-x-auto">
      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className="h-5 w-[44px] flex items-center justify-center rounded font-studio-mono text-[9.5px] font-black text-black tabular-nums shrink-0"
          style={{ backgroundColor: track.color }}
        >
          TRK {track.index + 1}
        </span>

        <span className="h-3.5 w-px bg-white/15 shrink-0" />
        {engineSelector}

        <span className="h-3.5 w-px bg-white/15 shrink-0" />
        {activeEngineId === 'pro-synth' ? (
          <div className="flex items-center h-5 bg-black/60 rounded border border-white/15 shrink-0">
            <button
              type="button"
              onClick={() => handleCyclePreset(-1)}
              className="h-full px-1 text-[9.5px] text-gray-300 hover:text-white cursor-pointer"
            >
              ◀
            </button>
            <select
              aria-label="Track Synth Preset"
              value={track.presetName}
              onChange={(e) => handleSelectPresetByName(e.target.value)}
              className="h-full bg-transparent px-1 font-studio-mono text-[9.5px] font-bold text-amber-300 w-[136px] truncate cursor-pointer"
            >
              <optgroup
                label="🎛️ Studio Pro Presets (10)"
                className="bg-[#12151E] text-sky-300"
              >
                {(TRACK_PRESET_BANKS[track.index] ?? [])
                  .filter((p) => p.modeTag === 'pro')
                  .map((p) => (
                    <option
                      key={p.name}
                      value={p.name}
                      className="bg-[#12151E] text-white"
                    >
                      {p.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup
                label="🌱 Play Mode Presets (10)"
                className="bg-[#12151E] text-rose-300"
              >
                {(TRACK_PRESET_BANKS[track.index] ?? [])
                  .filter((p) => p.modeTag === 'beginner')
                  .map((p) => (
                    <option
                      key={p.name}
                      value={p.name}
                      className="bg-[#12151E] text-white"
                    >
                      {p.name}
                    </option>
                  ))}
              </optgroup>
            </select>
            <button
              type="button"
              onClick={() => handleCyclePreset(1)}
              className="h-full px-1 text-[9.5px] text-gray-300 hover:text-white cursor-pointer"
            >
              ▶
            </button>
          </div>
        ) : (
          <div className="flex items-center h-5 bg-black/60 rounded border border-white/15 shrink-0">
            <button
              type="button"
              onClick={() => cycleModulePreset(-1)}
              className="h-full px-1 text-[9.5px] text-gray-300 hover:text-white cursor-pointer"
            >
              ◀
            </button>
            <select
              aria-label="Synth Module Preset"
              value={currentModulePresetName}
              onChange={(e) => applyModulePreset(e.target.value)}
              className="h-full bg-transparent px-1 font-studio-mono text-[9.5px] font-bold text-amber-300 w-[136px] truncate cursor-pointer"
            >
              {modulePresets.map((p) => (
                <option
                  key={p.name}
                  value={p.name}
                  className="bg-[#12151E] text-white"
                >
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => cycleModulePreset(1)}
              className="h-full px-1 text-[9.5px] text-gray-300 hover:text-white cursor-pointer"
            >
              ▶
            </button>
          </div>
        )}

        <span className="h-3.5 w-px bg-white/15 shrink-0" />
        {renderExtraControl()}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onAuditionHit(track.index);
          }}
          style={{ backgroundColor: track.color }}
          className="h-5 px-2 rounded font-studio-mono text-[9.5px] font-bold text-black cursor-pointer shadow shrink-0"
        >
          HIT
        </button>
        <span className="h-3.5 w-px bg-white/15 shrink-0" />
        <button
          type="button"
          onClick={handleMutateActive}
          className={`h-5 px-2 rounded font-studio-mono text-[9.5px] font-bold border cursor-pointer shrink-0 transition-colors ${
            mutatedSparkle
              ? 'bg-amber-400 text-black border-amber-300'
              : 'bg-amber-400/20 hover:bg-amber-400/35 border-amber-400/50 text-amber-300'
          }`}
        >
          MUTATE
        </button>
        <span className="h-3.5 w-px bg-white/15 shrink-0" />
        <button
          type="button"
          onClick={openSaveSoundModal}
          className="h-5 px-2 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 font-studio-mono text-[9.5px] font-bold text-emerald-300 cursor-pointer shrink-0"
          title="Save current track synth patch to My Sounds"
        >
          {saveSuccessToast ? 'SAVED' : 'SAVE'}
        </button>
      </div>
    </div>
  );

  // Custom Synth Module View (when a non-ProSynth module is active on this track)
  if (activeEngineId !== 'pro-synth') {
    const customPanelNode = renderSynthModulePanel(activeEngineId, {
      project,
      track,
      engine,
      isExpanded,
      pLockLatch,
      selectedStep,
      params: moduleParams,
      onUpdateParams: (updater) =>
        onUpdateTrackModuleParams?.(track.index, activeEngineId, updater),
      onWriteStepPLock,
      onAuditionHit,
    });

    return (
      <div className="flex flex-col gap-1.5 h-full min-h-0 overflow-hidden">
        {saveSoundModal}
        {unifiedHeaderBar}
        <div className="flex-1 min-h-0 overflow-y-auto studio-thin-scroll">
          {customPanelNode ?? (
            <div className="h-full rounded-xl border border-white/10 bg-[#151821] flex items-center justify-center font-studio-mono text-xs text-gray-400">
              No UI panel registered for engine: {activeEngineId}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Beginner Mode View
  if (!isPro) {
    return (
      <div className="flex flex-col gap-1.5 h-full min-h-0 overflow-hidden">
        {saveSoundModal}
        {unifiedHeaderBar}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 flex-1 min-h-0 overflow-hidden">
          {/* Left: Live Zero-Crossing Oscilloscope & Waveform + ADSR */}
          <div
            className={`studio-module-synth md:col-span-5 rounded-xl border border-white/10 bg-[#151821] flex flex-col justify-between min-h-0 overflow-hidden ${
              isExpanded ? 'p-2.5' : 'p-1.5'
            }`}
          >
            {/* Live Zero-Crossing Oscilloscope + ADSR Mountain */}
          <div className="grid grid-cols-2 gap-1.5 my-0.5 flex-1 min-h-0">
            <div className="relative rounded-lg overflow-hidden border border-white/10 bg-[#0A0C12] flex items-center justify-center">
              <canvas
                ref={scopeCanvasRef}
                width={260}
                height={100}
                className="w-full h-full"
              />
              <span className="absolute top-1 left-1.5 text-[8px] font-studio-mono uppercase text-gray-500">
                ZERO-CROSSING SCOPE
              </span>
            </div>

            {/* Interactive SVG Waveform & ADSR Envelope */}
            <div className="relative rounded-lg border border-white/10 bg-[#0A0C12] p-2 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[8px] font-studio-mono text-gray-500">
                <span>WAVEFORM &amp; ADSR</span>
                {(track.index === 0 || track.index === 3) && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        voice: {
                          ...prev.voice,
                          keyTunedDrum: !prev.voice.keyTunedDrum,
                        },
                      }))
                    }
                    className={`px-1.5 py-0.2 rounded font-bold cursor-pointer ${
                      s.voice.keyTunedDrum
                        ? 'bg-emerald-400 text-black'
                        : 'bg-white/10 text-gray-400'
                    }`}
                  >
                    KEY LOCK
                  </button>
                )}
              </div>
              <svg
                viewBox="0 0 200 70"
                preserveAspectRatio="none"
                className={`w-full flex-1 min-h-0 overflow-visible ${isExpanded ? 'h-full' : 'h-14'}`}
              >
                <defs>
                  <linearGradient id="adsrGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={track.color} stopOpacity="0.22" />
                    <stop offset="100%" stopColor={track.color} stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {(() => {
                  const ax = Math.min(45, 8 + s.ampEnv.attack * 120);
                  const dx = ax + Math.min(70, 12 + s.ampEnv.decay * 55);
                  const sy = 64 - s.ampEnv.sustain * 48;
                  const rx = Math.min(195, dx + 35 + s.ampEnv.release * 45);
                  const pathD = `M 4 64 L ${ax} 8 L ${dx} ${sy} L ${dx + 25} ${sy} L ${rx} 64 Z`;
                  return (
                    <>
                      <path d={pathD} fill="url(#adsrGrad)" />
                      <path
                        d={`M 4 64 L ${ax} 8 L ${dx} ${sy} L ${dx + 25} ${sy} L ${rx} 64`}
                        fill="none"
                        stroke={track.color}
                        strokeOpacity="0.45"
                        strokeDasharray="3 2"
                        strokeWidth="1.25"
                        strokeLinecap="round"
                      />
                    </>
                  );
                })()}
                <path
                  d={buildOscWaveformPath(s.osc1.wave, 200, 70, {
                    coarse: s.osc1.coarse,
                    fine: s.osc1.fine,
                    level: s.osc1.level,
                    fmDepth: s.osc2.fmDepth,
                    modWave: s.osc2.wave,
                    modCoarse: s.osc2.coarse,
                    sub1Level: s.sub1.level,
                    noiseLevel: s.noise.level,
                    filterType: s.filter.type,
                    cutoff: s.filter.cutoff,
                    resonance: s.filter.resonance,
                    drive: s.filter.drive,
                    ampEnv: s.ampEnv,
                  })}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          <div className="text-[10px] font-studio-mono text-gray-400 flex items-center justify-between">
            <span>
              {pLockLatch
                ? '🔒 P-LOCK ACTIVE: Drag any macro to lock onto selected step'
                : 'SHARED SYNTH ENGINE: Edits sync automatically with STUDIO mode'}
            </span>
          </div>
        </div>

        {/* Right: 6 Large Visual Macro Controls + Wave + Pitch + Full ADSR */}
        <div
          className={`studio-module-filter md:col-span-7 rounded-xl border flex flex-col justify-between transition-all min-h-0 overflow-y-auto studio-thin-scroll ${
            isExpanded ? 'p-3' : 'p-2'
          } ${
            mutatedSparkle
              ? 'border-amber-400 bg-amber-500/10 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
              : 'border-white/10 bg-[#151821]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1 shrink-0">
            <span className="font-studio-mono text-[10px] font-bold uppercase tracking-wider text-gray-300">
              SYNTH MACROS • WAVE • PITCH • ADSR
            </span>

            {/* Single Waveform Selector + Oscillator Pitch */}
            <div className="flex items-center gap-2 font-studio-mono text-[9.5px]">
              <label className="flex items-center gap-1 bg-black/45 px-2 py-0.5 rounded border border-white/15">
                <span className="text-gray-400">WAVE:</span>
                <select
                  aria-label="Beginner Waveform"
                  value={s.osc1.wave}
                  onChange={(e) => {
                    const wave = e.target.value as OscillatorWave;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      osc1: { ...prev.osc1, wave },
                    }));
                  }}
                  className="bg-transparent text-sky-300 font-bold cursor-pointer"
                >
                  {WAVEFORMS.map((w) => (
                    <option key={w} value={w} className="bg-[#12151E]">
                      {w.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-1.5 bg-black/45 px-2 py-0.5 rounded border border-white/15">
                <span className="text-gray-400">
                  PITCH: {s.osc1.coarse >= 0 ? `+${s.osc1.coarse}` : s.osc1.coarse}st
                </span>
                <input
                  type="range"
                  aria-label="Beginner Oscillator Pitch"
                  min={-24}
                  max={24}
                  step={1}
                  value={s.osc1.coarse}
                  onDoubleClick={() =>
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      osc1: { ...prev.osc1, coarse: 0 },
                    }))
                  }
                  onChange={(e) => {
                    const coarse = Number(e.target.value);
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      osc1: { ...prev.osc1, coarse },
                    }));
                  }}
                  className={`w-24 accent-sky-400 cursor-pointer ${isExpanded ? 'h-2.5 studio-thick-slider' : ''}`}
                  title="Oscillator Pitch (-24 to +24 semitones) — Double-click to reset"
                />
              </label>

              {mutatedSparkle && (
                <span className="font-studio-mono text-[10px] font-bold text-amber-300 animate-bounce">
                  ✨ MUTATED!
                </span>
              )}
            </div>
          </div>

          <div className={`grid grid-cols-3 sm:grid-cols-6 gap-1.5 my-auto place-items-center ${isExpanded ? 'py-1.5' : 'py-0.5'}`}>
            <RotaryKnob
              label="CUTOFF"
              subtitle="Brightness ☀️"
              size={isExpanded ? 'md' : 'sm'}
              value={s.beginnerMacros.cutoff}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.6}
              accentColor={track.color}
              formatValue={() => `${Math.round(s.filter.cutoff)}Hz`}
              onChange={(v) => handleMacroChange('cutoff', v)}
            />
            <RotaryKnob
              label="RESONANCE"
              subtitle="Laser Squelch 🛸"
              size={isExpanded ? 'md' : 'sm'}
              value={s.beginnerMacros.resonance}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.2}
              accentColor={track.color}
              formatValue={() => `${s.filter.resonance.toFixed(1)}Q`}
              onChange={(v) => handleMacroChange('resonance', v)}
            />
            <RotaryKnob
              label="FM DIRT"
              subtitle="Robot Grit 🤖"
              size={isExpanded ? 'md' : 'sm'}
              value={s.beginnerMacros.fmDirt}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.2}
              accentColor={track.color}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) => handleMacroChange('fmDirt', v)}
            />
            <RotaryKnob
              label="AMP DECAY"
              subtitle="Tail Length ☄️"
              size={isExpanded ? 'md' : 'sm'}
              value={s.beginnerMacros.ampDecay}
              min={0.03}
              max={1}
              step={0.01}
              defaultValue={0.3}
              accentColor={track.color}
              formatValue={() => `${Math.round(s.ampEnv.decay * 1000)}ms`}
              onChange={(v) => handleMacroChange('ampDecay', v)}
            />
            <RotaryKnob
              label="PITCH ENV"
              subtitle="Zap Punch ⚡"
              size={isExpanded ? 'md' : 'sm'}
              value={s.beginnerMacros.pitchEnv}
              min={-1}
              max={1}
              step={0.01}
              defaultValue={0.35}
              bipolar
              accentColor={track.color}
              formatValue={(v) =>
                `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`
              }
              onChange={(v) => handleMacroChange('pitchEnv', v)}
            />
            <RotaryKnob
              label="DETUNE"
              subtitle="Super Wide 🌈"
              size={isExpanded ? 'md' : 'sm'}
              value={s.beginnerMacros.detune}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.2}
              accentColor={track.color}
              formatValue={() => `${s.voice.unisonDetune}ct`}
              onChange={(v) => handleMacroChange('detune', v)}
            />
          </div>

          {/* Full ADSR Envelope Row */}
          <div className={`grid grid-cols-4 gap-2 border-t border-white/10 place-items-center bg-black/25 rounded-lg ${isExpanded ? 'pt-1.5 py-1.5' : 'pt-1 py-0.5'}`}>
            <RotaryKnob
              label="ATTACK"
              size={isExpanded ? 'md' : 'sm'}
              value={s.ampEnv.attack}
              min={0.001}
              max={0.8}
              step={0.005}
              defaultValue={0.005}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(attack) =>
                onUpdateTrackSynth(track.index, (prev) => ({
                  ...prev,
                  ampEnv: { ...prev.ampEnv, attack },
                }))
              }
            />
            <RotaryKnob
              label="DECAY"
              size={isExpanded ? 'md' : 'sm'}
              value={s.ampEnv.decay}
              min={0.03}
              max={1.5}
              step={0.01}
              defaultValue={0.3}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(decay) =>
                onUpdateTrackSynth(track.index, (prev) => ({
                  ...prev,
                  ampEnv: { ...prev.ampEnv, decay },
                  beginnerMacros: {
                    ...prev.beginnerMacros,
                    ampDecay: Math.min(1, Math.max(0.03, decay / 1.25)),
                  },
                }))
              }
            />
            <RotaryKnob
              label="SUSTAIN"
              size={isExpanded ? 'md' : 'sm'}
              value={s.ampEnv.sustain}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.4}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(sustain) =>
                onUpdateTrackSynth(track.index, (prev) => ({
                  ...prev,
                  ampEnv: { ...prev.ampEnv, sustain },
                }))
              }
            />
            <RotaryKnob
              label="RELEASE"
              size={isExpanded ? 'md' : 'sm'}
              value={s.ampEnv.release}
              min={0.02}
              max={1.8}
              step={0.01}
              defaultValue={0.2}
              accentColor="#34D399"
              formatValue={(v) => `${Math.round(v * 1000)}ms`}
              onChange={(release) =>
                onUpdateTrackSynth(track.index, (prev) => ({
                  ...prev,
                  ampEnv: { ...prev.ampEnv, release },
                }))
              }
            />
          </div>

          {isExpanded && (
            <div className="text-[10px] font-studio-mono text-gray-500 flex justify-between shrink-0">
              <span>Hold Shift: 10× Fine Control</span>
              <span>Double-Click Knob: Reset to Default</span>
            </div>
          )}
        </div>
        </div>
      </div>
    );
  }

  // PRO (STUDIO) Mode: Full Multi-Oscillator Synthesizer + Envelopes + 8-Slot Mod Matrix
  return (
    <div className="flex flex-col gap-1.5 h-full min-h-0 overflow-hidden">
      {saveSoundModal}
      {unifiedHeaderBar}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-1.5 flex-1 min-h-0 overflow-hidden">
      {/* Module 1 & 2: Oscilloscope/Waveform + Stacked Osc 1 & Osc 2 */}
      <div
        className={`studio-module-synth md:col-span-5 rounded-xl border border-white/10 bg-[#151821] flex flex-col justify-between min-h-0 overflow-y-auto studio-thin-scroll ${
          isExpanded ? 'p-2' : 'p-1.5'
        }`}
      >
        {/* Left Panel: Scope + Waveform (2 columns compact / 2 rows expanded) | Right Panel: Stacked Osc 1 & Osc 2 */}
        <div className="grid grid-cols-[0.95fr_1.35fr] gap-2 mt-1.5 flex-1 min-h-0">
          {/* Left Panel: Oscilloscope & Oscillator Waveform */}
          <div
            className={`grid gap-1.5 min-h-0 ${
              isExpanded ? 'grid-cols-1 grid-rows-2' : 'grid-cols-2'
            }`}
          >
            {/* Oscilloscope */}
            <div className="relative rounded-lg overflow-hidden border border-white/10 bg-[#0A0C12] flex items-center justify-center min-h-[72px]">
              <canvas
                ref={scopeCanvasRef}
                width={260}
                height={110}
                className="w-full h-full"
              />
              <span className="absolute top-1 left-1.5 text-[8px] font-studio-mono uppercase text-gray-400">
                OSCILLOSCOPE
              </span>
            </div>

            {/* Waveform Visualizer (OSC 1 + OSC 2) */}
            <div className="relative rounded-lg border border-white/10 bg-[#0A0C12] p-1.5 flex flex-col justify-between min-h-[72px]">
              <div className="flex items-center justify-between text-[8px] font-studio-mono text-gray-400 shrink-0">
                <span>WAVEFORM</span>
                <span className="text-sky-300 font-bold">
                  {s.osc1.wave.toUpperCase()} /{' '}
                  <span className="text-amber-300">{s.osc2.wave.toUpperCase()}</span>
                </span>
              </div>
              <svg
                viewBox="0 0 200 70"
                preserveAspectRatio="none"
                className="w-full h-full flex-1 min-h-0 overflow-visible"
              >
                <defs>
                  <linearGradient id="adsrGradPro" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={track.color} stopOpacity="0.22" />
                    <stop offset="100%" stopColor={track.color} stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <line
                  x1="0"
                  y1="35"
                  x2="200"
                  y2="35"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="1"
                />
                {(() => {
                  const ax = Math.min(45, 8 + s.ampEnv.attack * 120);
                  const dx = ax + Math.min(70, 12 + s.ampEnv.decay * 55);
                  const sy = 64 - s.ampEnv.sustain * 48;
                  const rx = Math.min(195, dx + 35 + s.ampEnv.release * 45);
                  const pathD = `M 4 64 L ${ax} 8 L ${dx} ${sy} L ${dx + 25} ${sy} L ${rx} 64 Z`;
                  return (
                    <>
                      <path d={pathD} fill="url(#adsrGradPro)" />
                      <path
                        d={`M 4 64 L ${ax} 8 L ${dx} ${sy} L ${dx + 25} ${sy} L ${rx} 64`}
                        fill="none"
                        stroke={track.color}
                        strokeOpacity="0.45"
                        strokeDasharray="3 2"
                        strokeWidth="1.25"
                        strokeLinecap="round"
                      />
                    </>
                  );
                })()}
                {s.osc2.level > 0.01 && (
                  <path
                    d={buildOscWaveformPath(s.osc2.wave, 200, 70, {
                      coarse: s.osc2.coarse,
                      fine: s.osc2.fine,
                      level: s.osc2.level,
                      sub2Level: s.sub2.level,
                      filterType: s.filter.type,
                      cutoff: s.filter.cutoff,
                      resonance: s.filter.resonance,
                      drive: s.filter.drive,
                      ampEnv: s.ampEnv,
                    })}
                    fill="none"
                    stroke="#F59E0B"
                    strokeOpacity="0.68"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={buildOscWaveformPath(s.osc1.wave, 200, 70, {
                    coarse: s.osc1.coarse,
                    fine: s.osc1.fine,
                    level: s.osc1.level,
                    fmDepth: s.osc2.fmDepth,
                    modWave: s.osc2.wave,
                    modCoarse: s.osc2.coarse,
                    sub1Level: s.sub1.level,
                    noiseLevel: s.noise.level,
                    filterType: s.filter.type,
                    cutoff: s.filter.cutoff,
                    resonance: s.filter.resonance,
                    drive: s.filter.drive,
                    ampEnv: s.ampEnv,
                  })}
                  fill="none"
                  stroke={track.color}
                  strokeWidth="2.25"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          {/* Right Panel: Stacked Oscillators (Row 1: Osc1 Sliders, Row 2: Osc1 Dials, Row 3: Osc2 Sliders, Row 4: Osc2 Dials) */}
          <div className={`bg-black/35 px-2 rounded-lg border border-white/10 flex flex-col justify-between min-h-0 font-studio-mono text-[9.5px] ${isExpanded ? 'py-1.5 gap-1.5' : 'py-1 gap-0.5'}`}>
            {/* Row 1: Oscillator 1 Sliders */}
            <div className={`border-b border-white/10 ${isExpanded ? 'space-y-1 pb-1' : 'space-y-0.5 pb-0.5'}`}>
              <div className="flex items-center justify-between">
                <span className="text-sky-300 font-bold text-[9.5px]">OSC 1</span>
                <select
                  aria-label="Oscillator 1 Waveform"
                  value={s.osc1.wave}
                  onChange={(e) => {
                    const wave = e.target.value as OscillatorWave;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      osc1: { ...prev.osc1, wave },
                    }));
                  }}
                  className="bg-transparent text-sky-300 font-bold cursor-pointer text-[9.5px]"
                >
                  {WAVEFORMS.map((w) => (
                    <option key={w} value={w} className="bg-[#12151E]">
                      {w.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[8.5px] text-gray-400">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="shrink-0">CRS:{s.osc1.coarse >= 0 ? `+${s.osc1.coarse}` : s.osc1.coarse}</span>
                  <input
                    type="range"
                    min={-24}
                    max={24}
                    step={1}
                    value={s.osc1.coarse}
                    onChange={(e) => {
                      const coarse = Number(e.target.value);
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        osc1: { ...prev.osc1, coarse },
                      }));
                    }}
                    className={`w-full accent-sky-400 cursor-pointer ${isExpanded ? 'h-2.5 studio-thick-slider' : ''}`}
                    title={`Osc 1 Pitch: ${s.osc1.coarse} semitones`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="shrink-0">FIN:{s.osc1.fine >= 0 ? `+${s.osc1.fine}` : s.osc1.fine}</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={1}
                    value={s.osc1.fine}
                    onChange={(e) => {
                      const fine = Number(e.target.value);
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        osc1: { ...prev.osc1, fine },
                      }));
                    }}
                    className={`w-full accent-sky-400 cursor-pointer ${isExpanded ? 'h-2.5 studio-thick-slider' : ''}`}
                    title={`Osc 1 Fine: ${s.osc1.fine} cents`}
                  />
                </div>
              </div>
            </div>

            {/* Row 2: Oscillator 1 Dials */}
            <div className={`grid grid-cols-3 gap-1 place-items-center border-b border-white/10 ${isExpanded ? 'pb-1' : 'pb-0.5'}`}>
              <RotaryKnob
                label="OSC 1 LVL"
                size={isExpanded ? 'md' : 'sm'}
                value={s.osc1.level}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.85}
                accentColor={track.color}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(level) =>
                  onUpdateTrackSynth(track.index, (prev) => ({
                    ...prev,
                    osc1: { ...prev.osc1, level },
                  }))
                }
              />
              <RotaryKnob
                label="SUB 1 (-1)"
                size={isExpanded ? 'md' : 'sm'}
                value={s.sub1.level}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.6}
                accentColor="#00E5FF"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(level) =>
                  onUpdateTrackSynth(track.index, (prev) => ({
                    ...prev,
                    sub1: { ...prev.sub1, level },
                  }))
                }
              />
              <RotaryKnob
                label="NOISE"
                size={isExpanded ? 'md' : 'sm'}
                value={s.noise.level}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.1}
                accentColor="#EC4899"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(level) =>
                  onUpdateTrackSynth(track.index, (prev) => ({
                    ...prev,
                    noise: { ...prev.noise, level },
                  }))
                }
              />
            </div>

            {/* Row 3: Oscillator 2 Sliders */}
            <div className={`border-b border-white/10 ${isExpanded ? 'space-y-1 pb-1' : 'space-y-0.5 pb-0.5'}`}>
              <div className="flex items-center justify-between">
                <span className="text-amber-300 font-bold text-[9.5px]">OSC 2</span>
                <select
                  aria-label="Oscillator 2 Waveform"
                  value={s.osc2.wave}
                  onChange={(e) => {
                    const wave = e.target.value as OscillatorWave;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      osc2: { ...prev.osc2, wave },
                    }));
                  }}
                  className="bg-transparent text-amber-300 font-bold cursor-pointer text-[9.5px]"
                >
                  {WAVEFORMS.map((w) => (
                    <option key={w} value={w} className="bg-[#12151E]">
                      {w.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[8.5px] text-gray-400">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="shrink-0">CRS:{s.osc2.coarse >= 0 ? `+${s.osc2.coarse}` : s.osc2.coarse}</span>
                  <input
                    type="range"
                    min={-24}
                    max={24}
                    step={1}
                    value={s.osc2.coarse}
                    onChange={(e) => {
                      const coarse = Number(e.target.value);
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        osc2: { ...prev.osc2, coarse },
                      }));
                    }}
                    className={`w-full accent-amber-400 cursor-pointer ${isExpanded ? 'h-2.5 studio-thick-slider' : ''}`}
                    title={`Osc 2 Pitch: ${s.osc2.coarse} semitones`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="shrink-0">FIN:{s.osc2.fine >= 0 ? `+${s.osc2.fine}` : s.osc2.fine}</span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    step={1}
                    value={s.osc2.fine}
                    onChange={(e) => {
                      const fine = Number(e.target.value);
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        osc2: { ...prev.osc2, fine },
                      }));
                    }}
                    className={`w-full accent-amber-400 cursor-pointer ${isExpanded ? 'h-2.5 studio-thick-slider' : ''}`}
                    title={`Osc 2 Fine: ${s.osc2.fine} cents`}
                  />
                </div>
              </div>
            </div>

            {/* Row 4: Oscillator 2 Dials */}
            <div className="grid grid-cols-3 gap-1 place-items-center">
              <RotaryKnob
                label="OSC 2 LVL"
                size={isExpanded ? 'md' : 'sm'}
                value={s.osc2.level}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.5}
                accentColor={track.color}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(level) =>
                  onUpdateTrackSynth(track.index, (prev) => ({
                    ...prev,
                    osc2: { ...prev.osc2, level },
                  }))
                }
              />
              <RotaryKnob
                label="OSC2→1 FM"
                size={isExpanded ? 'md' : 'sm'}
                value={s.osc2.fmDepth}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.2}
                accentColor="#F59E0B"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(fmDepth) =>
                  onUpdateTrackSynth(track.index, (prev) => ({
                    ...prev,
                    osc2: { ...prev.osc2, fmDepth },
                  }))
                }
              />
              <RotaryKnob
                label="SUB 2 (-2)"
                size={isExpanded ? 'md' : 'sm'}
                value={s.sub2.level}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.25}
                accentColor="#38BDF8"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(level) =>
                  onUpdateTrackSynth(track.index, (prev) => ({
                    ...prev,
                    sub2: { ...prev.sub2, level },
                  }))
                }
              />
            </div>
          </div>
        </div>
      </div>

      {/* Module 3 & 4: Multimode Filter + Drive + AMP/FILTER Envelopes */}
      <div className="studio-module-filter md:col-span-4 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between min-h-0 overflow-y-auto studio-thin-scroll">
        <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
          <span className="font-studio-mono text-[10px] font-bold uppercase text-sky-400">
            ZDF FILTER &amp; DUAL ENVELOPES
          </span>
          <select
            aria-label="Filter Topology"
            value={s.filter.type}
            onChange={(e) => {
              const type = e.target.value as FilterType;
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                filter: { ...prev.filter, type },
              }));
            }}
            className="bg-black/60 rounded border border-white/15 px-1.5 py-0.5 font-studio-mono text-[10px] text-sky-300 font-bold cursor-pointer"
          >
            {FILTER_TYPES.map((ft) => (
              <option key={ft} value={ft} className="bg-[#12151E]">
                {ft.toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        <div className={`grid grid-cols-4 gap-2 place-items-center ${isExpanded ? 'flex-1 py-2' : 'py-1'}`}>
          <RotaryKnob
            label="CUTOFF"
            size={isExpanded ? 'md' : 'sm'}
            value={s.filter.cutoff}
            min={40}
            max={18000}
            step={10}
            defaultValue={2400}
            accentColor="#38BDF8"
            formatValue={(v) => `${Math.round(v)}Hz`}
            onChange={(cutoff) => {
              if (pLockLatch && selectedStep?.trackIndex === track.index) {
                onWriteStepPLock('cutoff', cutoff);
              }
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                filter: { ...prev.filter, cutoff },
              }));
            }}
          />
          <RotaryKnob
            label="RESO"
            size={isExpanded ? 'md' : 'sm'}
            value={s.filter.resonance}
            min={0.5}
            max={18}
            step={0.1}
            defaultValue={2.5}
            accentColor="#38BDF8"
            formatValue={(v) => `${v.toFixed(1)}Q`}
            onChange={(resonance) => {
              if (pLockLatch && selectedStep?.trackIndex === track.index) {
                onWriteStepPLock('resonance', resonance);
              }
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                filter: { ...prev.filter, resonance },
              }));
            }}
          />
          <RotaryKnob
            label="DRIVE"
            size={isExpanded ? 'md' : 'sm'}
            value={s.filter.drive}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.2}
            accentColor="#F43F5E"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(drive) =>
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                filter: { ...prev.filter, drive },
              }))
            }
          />
          <RotaryKnob
            label="ENV AMT"
            size={isExpanded ? 'md' : 'sm'}
            value={s.filter.envDepth}
            min={-1}
            max={1}
            step={0.01}
            defaultValue={0.4}
            bipolar
            accentColor="#FBBF24"
            formatValue={(v) =>
              `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`
            }
            onChange={(envDepth) =>
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                filter: { ...prev.filter, envDepth },
              }))
            }
          />
        </div>

        {/* ADSR Knobs */}
        <div className={`grid grid-cols-4 gap-2 place-items-center border-t border-white/10 ${isExpanded ? 'flex-1 pt-2' : 'pt-1'}`}>
          <RotaryKnob
            label="ATTACK"
            size={isExpanded ? 'md' : 'sm'}
            value={s.ampEnv.attack}
            min={0.001}
            max={0.8}
            step={0.005}
            defaultValue={0.005}
            accentColor="#34D399"
            formatValue={(v) => `${Math.round(v * 1000)}ms`}
            onChange={(attack) =>
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                ampEnv: { ...prev.ampEnv, attack },
              }))
            }
          />
          <RotaryKnob
            label="DECAY"
            size={isExpanded ? 'md' : 'sm'}
            value={s.ampEnv.decay}
            min={0.03}
            max={1.5}
            step={0.01}
            defaultValue={0.3}
            accentColor="#34D399"
            formatValue={(v) => `${Math.round(v * 1000)}ms`}
            onChange={(decay) =>
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                ampEnv: { ...prev.ampEnv, decay },
              }))
            }
          />
          <RotaryKnob
            label="SUSTAIN"
            size={isExpanded ? 'md' : 'sm'}
            value={s.ampEnv.sustain}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.4}
            accentColor="#34D399"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(sustain) =>
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                ampEnv: { ...prev.ampEnv, sustain },
              }))
            }
          />
          <RotaryKnob
            label="RELEASE"
            size={isExpanded ? 'md' : 'sm'}
            value={s.ampEnv.release}
            min={0.02}
            max={1.8}
            step={0.01}
            defaultValue={0.2}
            accentColor="#34D399"
            formatValue={(v) => `${Math.round(v * 1000)}ms`}
            onChange={(release) =>
              onUpdateTrackSynth(track.index, (prev) => ({
                ...prev,
                ampEnv: { ...prev.ampEnv, release },
              }))
            }
          />
        </div>
      </div>

      {/* Module 5 & 6: Dual LFO Generators & 8-Slot Visual Modulation Matrix */}
      <div
        className={`studio-module-mod md:col-span-3 rounded-xl border border-white/10 bg-[#151821] flex flex-col justify-between min-h-0 overflow-y-auto studio-thin-scroll ${
          isExpanded ? 'p-2.5 gap-1.5' : 'p-2 gap-1'
        }`}
      >
        {/* Dual LFO Generator Strip */}
        <div className={`border-b border-white/10 ${isExpanded ? 'pb-1.5' : 'pb-1'}`}>
          <div className="flex items-center justify-between mb-1">
            <span className="font-studio-mono text-[10px] font-bold uppercase text-indigo-400">
              DUAL LFO GENERATORS
            </span>
            <span className="text-[9px] font-studio-mono text-gray-400">
              LFO 1 &amp; LFO 2
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-studio-mono text-[9px]">
            {/* LFO 1 Control Box */}
            <div className="bg-black/40 p-1.5 rounded border border-white/5 space-y-1">
              <div className="flex items-center justify-between text-indigo-300 font-bold">
                <span>LFO 1</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        lfo1: { ...prev.lfo1, retrigger: !prev.lfo1.retrigger },
                      }))
                    }
                    title="Retrigger LFO 1 phase on each note attack vs free-running beat-synced phase"
                    className={`px-1 py-0.2 rounded text-[8px] border cursor-pointer ${
                      s.lfo1.retrigger
                        ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                        : 'bg-white/5 text-gray-400 border-white/10'
                    }`}
                  >
                    {s.lfo1.retrigger ? 'TRIG' : 'FLOW'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        lfo1: { ...prev.lfo1, sync: !prev.lfo1.sync },
                      }))
                    }
                    className={`px-1 py-0.2 rounded text-[8px] border cursor-pointer ${
                      s.lfo1.sync
                        ? 'bg-indigo-500/30 text-indigo-200 border-indigo-400'
                        : 'bg-white/5 text-gray-400 border-white/10'
                    }`}
                  >
                    {s.lfo1.sync ? 'SYNC' : 'FREE'}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400">WAVE:</span>
                <select
                  value={s.lfo1.wave}
                  onChange={(e) => {
                    const wave = e.target.value as LfoWave;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      lfo1: { ...prev.lfo1, wave },
                    }));
                  }}
                  className="bg-transparent text-indigo-200 font-bold cursor-pointer"
                >
                  {LFO_WAVES.map((w) => (
                    <option key={w} value={w} className="bg-[#12151E]">
                      {w.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{s.lfo1.sync ? 'DIV:' : 'RATE:'}</span>
                {s.lfo1.sync ? (
                  <select
                    value={s.lfo1.rateDiv}
                    onChange={(e) => {
                      const rateDiv = e.target.value as Subdivision;
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        lfo1: { ...prev.lfo1, rateDiv },
                      }));
                    }}
                    className="bg-transparent text-indigo-200 font-bold cursor-pointer"
                  >
                    {LFO_DIVISIONS.map((d) => (
                      <option key={d} value={d} className="bg-[#12151E]">
                        {d}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    <input
                      type="range"
                      min={0.1}
                      max={20}
                      step={0.1}
                      value={s.lfo1.rateHz}
                      onChange={(e) => {
                        const rateHz = Number(e.target.value);
                        onUpdateTrackSynth(track.index, (prev) => ({
                          ...prev,
                          lfo1: { ...prev.lfo1, rateHz },
                        }));
                      }}
                      className="w-14 accent-indigo-400 cursor-pointer"
                    />
                    <span className="text-indigo-200 text-[8px]">{s.lfo1.rateHz.toFixed(1)}Hz</span>
                  </div>
                )}
              </div>
            </div>

            {/* LFO 2 Control Box */}
            <div className="bg-black/40 p-1.5 rounded border border-white/5 space-y-1">
              <div className="flex items-center justify-between text-purple-300 font-bold">
                <span>LFO 2</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        lfo2: { ...prev.lfo2, retrigger: !prev.lfo2.retrigger },
                      }))
                    }
                    title="Retrigger LFO 2 phase on each note attack vs free-running beat-synced phase"
                    className={`px-1 py-0.2 rounded text-[8px] border cursor-pointer ${
                      s.lfo2.retrigger
                        ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                        : 'bg-white/5 text-gray-400 border-white/10'
                    }`}
                  >
                    {s.lfo2.retrigger ? 'TRIG' : 'FLOW'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        lfo2: { ...prev.lfo2, sync: !prev.lfo2.sync },
                      }))
                    }
                    className={`px-1 py-0.2 rounded text-[8px] border cursor-pointer ${
                      s.lfo2.sync
                        ? 'bg-purple-500/30 text-purple-200 border-purple-400'
                        : 'bg-white/5 text-gray-400 border-white/10'
                    }`}
                  >
                    {s.lfo2.sync ? 'SYNC' : 'FREE'}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400">WAVE:</span>
                <select
                  value={s.lfo2.wave}
                  onChange={(e) => {
                    const wave = e.target.value as LfoWave;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      lfo2: { ...prev.lfo2, wave },
                    }));
                  }}
                  className="bg-transparent text-purple-200 font-bold cursor-pointer"
                >
                  {LFO_WAVES.map((w) => (
                    <option key={w} value={w} className="bg-[#12151E]">
                      {w.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{s.lfo2.sync ? 'DIV:' : 'RATE:'}</span>
                {s.lfo2.sync ? (
                  <select
                    value={s.lfo2.rateDiv}
                    onChange={(e) => {
                      const rateDiv = e.target.value as Subdivision;
                      onUpdateTrackSynth(track.index, (prev) => ({
                        ...prev,
                        lfo2: { ...prev.lfo2, rateDiv },
                      }));
                    }}
                    className="bg-transparent text-purple-200 font-bold cursor-pointer"
                  >
                    {LFO_DIVISIONS.map((d) => (
                      <option key={d} value={d} className="bg-[#12151E]">
                        {d}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    <input
                      type="range"
                      min={0.1}
                      max={20}
                      step={0.1}
                      value={s.lfo2.rateHz}
                      onChange={(e) => {
                        const rateHz = Number(e.target.value);
                        onUpdateTrackSynth(track.index, (prev) => ({
                          ...prev,
                          lfo2: { ...prev.lfo2, rateHz },
                        }));
                      }}
                      className="w-14 accent-purple-400 cursor-pointer"
                    />
                    <span className="text-purple-200 text-[8px]">{s.lfo2.rateHz.toFixed(1)}Hz</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 8-Slot Visual Modulation Matrix (Compact, Half-Width Dropdowns, Wide Color-Shifting Slider, No Scrollbar) */}
        <div className="flex items-center justify-between border-b border-white/10 pb-0.5 shrink-0">
          <span className="font-studio-mono text-[10px] font-bold uppercase text-amber-400">
            8-SLOT MOD MATRIX
          </span>
          <span className="text-[8.5px] font-studio-mono text-gray-400">
            SRC → DEPTH → DEST
          </span>
        </div>

        <div className="flex-1 flex flex-col justify-between gap-0.5 min-h-0">
          {s.modMatrix.slice(0, 8).map((slot) => {
            const normPos = Math.min(1, Math.max(0, (slot.depth + 1) / 2));
            const hue = Math.round(210 - normPos * 200); // 210 (blue left) -> 130 (green) -> 45 (amber) -> 10 (red-orange right)
            const sliderColor = `hsl(${hue}, 88%, 56%)`;
            const pct = Math.round(normPos * 100);

            return (
              <div
                key={slot.id}
                className={`grid grid-cols-[14px_minmax(0,1fr)_minmax(42px,0.45fr)_minmax(0,1fr)] gap-1 items-center bg-black/40 px-1 rounded border border-white/5 font-studio-mono flex-1 ${
                  isExpanded ? 'py-1 text-[8.5px]' : 'py-0 text-[8px]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={slot.enabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      modMatrix: prev.modMatrix.map((m) =>
                        m.id === slot.id ? { ...m, enabled } : m
                      ),
                    }));
                  }}
                  className="accent-amber-400 cursor-pointer w-3 h-3"
                />
                <select
                  value={slot.source}
                  onChange={(e) => {
                    const source = e.target.value as ModMatrixSource;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      modMatrix: prev.modMatrix.map((m) =>
                        m.id === slot.id ? { ...m, source } : m
                      ),
                    }));
                  }}
                  className="bg-black/60 text-sky-300 rounded px-1 py-0.5 truncate cursor-pointer w-full min-w-0"
                >
                  {MOD_SOURCES.map((src) => (
                    <option key={src} value={src} className="bg-[#12151E]">
                      {src}
                    </option>
                  ))}
                </select>

                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={slot.depth}
                  onChange={(e) => {
                    const depth = Number(e.target.value);
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      modMatrix: prev.modMatrix.map((m) =>
                        m.id === slot.id ? { ...m, depth } : m
                      ),
                    }));
                  }}
                  style={{
                    accentColor: sliderColor,
                    background: `linear-gradient(to right, ${sliderColor} 0%, ${sliderColor} ${pct}%, rgba(148,163,184,0.22) ${pct}%, rgba(148,163,184,0.22) 100%)`,
                  }}
                  className={`w-full rounded-full appearance-none cursor-pointer studio-thick-slider ${
                    isExpanded ? 'h-3.5' : 'h-2'
                  }`}
                  title={`Depth: ${Math.round(slot.depth * 100)}%`}
                />

                <select
                  value={slot.destination}
                  onChange={(e) => {
                    const destination = e.target.value as ModMatrixDestination;
                    onUpdateTrackSynth(track.index, (prev) => ({
                      ...prev,
                      modMatrix: prev.modMatrix.map((m) =>
                        m.id === slot.id ? { ...m, destination } : m
                      ),
                    }));
                  }}
                  className="bg-black/60 text-amber-300 rounded px-1 py-0.5 truncate cursor-pointer w-full min-w-0"
                >
                  {MOD_DESTS.map((dst) => (
                    <option key={dst} value={dst} className="bg-[#12151E]">
                      {dst}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
};
