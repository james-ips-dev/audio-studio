/**
 * src/instruments/modulizer/audio/grooveboxAdapter.ts
 *
 * Strictly READ-ONLY bridge to Groovebox's 16 SynthModules and types.
 * Zero edits to src/instruments/groovebox/ are required.
 */

import {
  getSynthModule,
  listSynthModules,
  SYNTH_MODULES,
} from '../../groovebox/audio/synthModules/registry';
import type { SynthModule, SynthVoiceContext } from '../../groovebox/audio/synthModules/types';
import { LINN_VOICE_META } from '../../groovebox/audio/synthModules/LinnDrumModule';
import { TR808_VOICE_META } from '../../groovebox/audio/synthModules/Tr808Module';
import { TR909_VOICE_META } from '../../groovebox/audio/synthModules/Tr909Module';
import { createTrackDefaultSynth } from '../../groovebox/presets/factoryPresets';
import type {
  GrooveboxProject,
  ProSynthConfig,
  SynthEngineId,
  TrackConfig,
} from '../../groovebox/types';
import {
  MODULE_PRESETS,
  mutateModuleParams,
} from '../../groovebox/components/synthModules/moduleMeta';
import {
  renderSynthModulePanel,
  SYNTH_MODULE_PANELS,
} from '../../groovebox/components/synthModules/panelRegistry';
import type { ModulizerProject, ModulizerTrack } from '../types';

export {
  getSynthModule,
  listSynthModules,
  MODULE_PRESETS,
  mutateModuleParams,
  renderSynthModulePanel,
  SYNTH_MODULE_PANELS,
  SYNTH_MODULES,
};
export type { SynthModule, SynthVoiceContext };

/**
 * Minimal engine facade for Groovebox SynthModulePanels (the only engine method
 * invoked across all 15 panel components is `triggerLiveNote`).
 */
export function createEngineFacadeForPanels(engine: {
  triggerLiveNote: (trackIndex: number, midi: number, velocity?: number, durationSec?: number) => void;
}) {
  return {
    triggerLiveNote: (trackIndex: number, midi: number, velocity = 0.98, durationSec = 0.26) => {
      engine.triggerLiveNote(trackIndex, midi, velocity, durationSec);
    },
  };
}

export interface DrumVoiceOption {
  id: string;
  code: string;
  label: string;
}

export function getDrumVoiceOptions(engineId: SynthEngineId): DrumVoiceOption[] | null {
  if (engineId === 'tr-808') {
    return TR808_VOICE_META.map((v) => ({ id: v.id, code: v.code, label: v.label }));
  }
  if (engineId === 'tr-909') {
    return TR909_VOICE_META.map((v) => ({ id: v.id, code: v.code, label: v.label }));
  }
  if (engineId === 'linndrum') {
    return LINN_VOICE_META.map((v) => ({ id: v.id, code: v.code, label: v.label }));
  }
  return null;
}

// Cache default ProSynthConfig per track index so we avoid allocating on every step
const DEFAULT_SYNTH_CACHE = new Map<string, ProSynthConfig>();

function getCachedDefaultSynth(trackIndex: number, _isDrum: boolean): ProSynthConfig {
  const key = `${trackIndex}`;
  const existing = DEFAULT_SYNTH_CACHE.get(key);
  if (existing) return existing;
  const created = createTrackDefaultSynth(trackIndex);
  DEFAULT_SYNTH_CACHE.set(key, created);
  return created;
}

/**
 * Projects a ModulizerTrack into a minimal Groovebox TrackConfig shim
 * suitable for calling Groovebox SynthModules (and React panels in Phase 3).
 */
export function toTrackConfigShim(track: ModulizerTrack): TrackConfig {
  return {
    index: track.index,
    name: track.name,
    icon: track.isDrum ? 'drum' : 'synth',
    color: track.color,
    isDrum: track.isDrum,
    presetName: track.name,
    engineId: track.engineId,
    moduleParams: track.moduleParams,
    synth: getCachedDefaultSynth(track.index, track.isDrum),
    insertFx: [],
    voiceLeading: false,
    chordStrumMs: 0,
    mixer: {
      volume: track.mixer.volume,
      pan: track.mixer.pan,
      stereoWidth: 1,
      bassMonoHz: 120,
      reverbSend: track.mixer.reverbSend,
      delaySend: track.mixer.delaySend,
      mute: track.mixer.mute,
      solo: track.mixer.solo,
    },
    recordArmed: false,
    recordLocked: false,
  };
}

/**
 * Creates a default parameter object for a Groovebox SynthModule on a Modulizer track.
 */
export function createDefaultModuleParamsForTrack(
  engineId: SynthEngineId,
  track: ModulizerTrack
): Record<string, unknown> {
  const mod = getSynthModule(engineId);
  const shim = toTrackConfigShim({ ...track, engineId });
  const raw = mod.createDefaultParams(track.index, shim);
  return (raw && typeof raw === 'object' ? { ...raw } : {}) as Record<string, unknown>;
}

/**
 * Projects a ModulizerProject into a minimal GrooveboxProject shim.
 * Only fields read by SynthModules / SynthModulePanels are populated.
 */
export function toProjectConfigShim(project: ModulizerProject): GrooveboxProject {
  return {
    id: project.id,
    name: project.name,
    updatedAt: project.updatedAt,
    mode: 'pro',
    ecoMode: false,
    safeLockEnabled: false,
    bpm: project.bpm,
    grooveTemplate: 'straight',
    swing: project.swing,
    rootNote: 0,
    scaleName: 'Minor',
    activePatternId: project.activePatternId,
    tracks: project.tracks.map(toTrackConfigShim),
    patterns: {},
    performance: {
      activeTrackPatterns: [],
      queuedTrackPatterns: [],
      launchQuantize: '1-bar',
      legatoPhaseLock: false,
      deckA: [],
      deckB: [],
      crossfaderPosition: 0,
      crossfadeMode: 'dj-eq-blend',
      activePunchInFx: 'none',
    },
    songTimeline: [],
    macros: [],
    sceneA: {},
    sceneB: {},
    sceneCrossfader: 0,
    midiMappings: [],
    globalFx: {
      reverbSize: project.globalFx.reverbSize,
      reverbDamp: project.globalFx.reverbDamp,
      reverbReturn: project.globalFx.reverbReturn,
      delayDiv: '1/8D',
      delayFeedback: project.globalFx.delayFeedback,
      delayReturn: project.globalFx.delayReturn,
      masterFilterCutoff: project.globalFx.masterFilterCutoff,
      masterCompressorThreshold: -14,
      masterCompressorRatio: 3,
      masterTiltEq: 0,
      masterLimiterCeilingDb: -0.3,
      masterVolume: project.globalFx.masterVolume,
    },
  };
}

export function createNoiseBuffers(
  ctx: AudioContext
): Record<'white' | 'pink' | 'metallic', AudioBuffer> {
  const sampleRate = ctx.sampleRate;
  const length = sampleRate * 2;

  // White
  const white = ctx.createBuffer(1, length, sampleRate);
  const wData = white.getChannelData(0);
  for (let i = 0; i < length; i++) {
    wData[i] = Math.random() * 2 - 1;
  }

  // Pink (Paul Kellet's filter)
  const pink = ctx.createBuffer(1, length, sampleRate);
  const pData = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const wn = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + wn * 0.0555179;
    b1 = 0.99332 * b1 + wn * 0.0750759;
    b2 = 0.96900 * b2 + wn * 0.1538520;
    b3 = 0.86650 * b3 + wn * 0.3104856;
    b4 = 0.55000 * b4 + wn * 0.5329522;
    b5 = -0.7616 * b5 - wn * 0.0168980;
    pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.06;
    b6 = wn * 0.115926;
  }

  // Metallic (6-square inharmonic sum)
  const metallic = ctx.createBuffer(1, length, sampleRate);
  const mData = metallic.getChannelData(0);
  const freqs = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    let sum = 0;
    for (let f = 0; f < freqs.length; f++) {
      sum += Math.sin(2 * Math.PI * freqs[f] * t) >= 0 ? 1 : -1;
    }
    mData[i] = sum / freqs.length;
  }

  return { white, pink, metallic };
}
