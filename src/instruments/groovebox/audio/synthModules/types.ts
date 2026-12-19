/**
 * src/instruments/groovebox/audio/synthModules/types.ts
 *
 * Pluggable Synth Engine ("VSTi") Contract for Groovebox tracks.
 * Each synth module encapsulates its own DSP voice synthesis, default parameters,
 * and automatable parameter descriptors while routing audio into the track's
 * TrackChannelGraph (Insert FX, EQ, Mixer, Pan, Reverb/Delay sends).
 */

import type React from 'react';
import type {
  GrooveboxProject,
  NoteEvent,
  SynthEngineId,
  TrackConfig,
} from '../../types';
import type { GrooveboxAudioEngine } from '../GrooveboxAudioEngine';

export interface SynthParamDescriptor {
  key: string;
  label: string;
  min: number;
  max: number;
  defaultValue: number;
  unit?: string;
}

export interface SynthVoiceContext {
  ctx: AudioContext;
  destination: AudioNode;
  reverbSendDest?: AudioNode;
  delaySendDest?: AudioNode;
  kaossCoords?: { x: number; y: number } | null;
  track: TrackConfig;
  trackIndex: number;
  project: GrooveboxProject;
  noteEvent: NoteEvent;
  startTime: number;
  gateDurationSec: number;
  velocity: number;
  pLocks: Record<string, number>;
  /** Resolved voice parameters (with P-Lock, Scene Crossfader, and Kaoss overrides applied). */
  cutoff: number;
  resonance: number;
  fmDepth: number;
  ampDecay: number;
  /** Explicit override values when P-Lock, Scene Crossfader, or Kaoss is active. */
  overrides: {
    cutoff?: number;
    resonance?: number;
    fmDepth?: number;
    ampDecay?: number;
  };
  baseFreq: number;
  slopCents: number;
  transAtk: number;
  transSus: number;
  isTied: boolean;
  isTapeStop: boolean;
  noiseBuffers: Record<'white' | 'pink' | 'metallic', AudioBuffer> | null;
  prevMonophonicFreq: number;
  setLastMonophonicFreq: (freq: number) => void;
  registerOsc: (osc: OscillatorNode) => void;
  unregisterOsc: (osc: OscillatorNode) => void;
  registerGain: (gain: GainNode) => void;
  unregisterGain: (gain: GainNode) => void;
}

export interface SynthModule<TParams = Record<string, unknown>> {
  id: SynthEngineId;
  name: string;
  shortName: string;
  badgeColor: string;
  description: string;
  createDefaultParams: (trackIndex: number, track: TrackConfig) => TParams;
  automatableParams: SynthParamDescriptor[];
  triggerVoice: (voiceCtx: SynthVoiceContext, params: TParams) => void;
}

export interface SynthModulePanelProps<TParams = Record<string, unknown>> {
  project: GrooveboxProject;
  track: TrackConfig;
  engine: GrooveboxAudioEngine;
  isExpanded?: boolean;
  pLockLatch: boolean;
  selectedStep: { trackIndex: number; stepIndex: number } | null;
  params: TParams;
  onUpdateParams: (updater: (prev: TParams) => TParams) => void;
  onWriteStepPLock: (paramKey: string, val: number) => void;
  onAuditionHit: (trackIndex: number) => void;
}

export type SynthModulePanelComponent<TParams = Record<string, unknown>> =
  React.FC<SynthModulePanelProps<TParams>>;
