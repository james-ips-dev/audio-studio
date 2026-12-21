import type {
  LfoState,
  ModDestId,
  ModSourceId,
  ModulizerProject,
  PatchCable,
  VoiceModOverrides,
} from '../types';
import type { ModulizerAudioEngine } from './ModulizerAudioEngine';

export interface StepModContext {
  stepIndex: number;
  pitch: number;
  velocity: number;
  timeSec: number;
}

export const CABLE_COLORS = [
  '#F59E0B', // Amber
  '#06B6D4', // Cyan
  '#F43F5E', // Rose
  '#10B981', // Emerald
  '#A855F7', // Violet
  '#38BDF8', // Sky
  '#EAB308', // Yellow
  '#FB7185', // Coral
];

function applyCurve(raw: number, curve: PatchCable['curve']): number {
  const x = Math.max(-1, Math.min(1, raw));
  switch (curve) {
    case 'exponential':
      return Math.sign(x) * Math.pow(Math.abs(x), 2);
    case 's-curve':
      return Math.tanh(x * 2.4) / Math.tanh(2.4);
    case 'stepped':
      return Math.round(x * 4) / 4;
    default:
      return x;
  }
}

function evalLfo(lfo: LfoState, timeSec: number, bpm: number, seed: number): number {
  const rate = lfo.sync
    ? (Math.max(40, bpm) / 60) * Math.max(0.125, Math.min(8, lfo.rateHz))
    : Math.max(0.05, Math.min(20, lfo.rateHz));
  const phase = (timeSec * rate) % 1;

  switch (lfo.wave) {
    case 'triangle':
      return phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4;
    case 'saw':
      return phase * 2 - 1;
    case 'square':
      return phase < 0.5 ? 1 : -1;
    case 'sample-hold': {
      const bucket = Math.floor(timeSec * rate);
      const s = Math.sin(bucket * 12.9898 + seed * 78.233) * 43758.5453;
      return (s - Math.floor(s)) * 2 - 1;
    }
    case 'sine':
    default:
      return Math.sin(phase * Math.PI * 2);
  }
}

export class ModulationEngine {
  private lastStepTimeByTrack: number[] = Array(8).fill(-10);
  private lastVelocityByTrack: number[] = Array(8).fill(0.8);
  private lastPitchByTrack: number[] = Array(8).fill(60);
  private randomSHValue = 0;
  private lastSHStep = -1;

  public notifyTrigger(trackIndex: number, pitch: number, velocity: number, timeSec: number): void {
    this.lastStepTimeByTrack[trackIndex] = timeSec;
    this.lastVelocityByTrack[trackIndex] = velocity;
    this.lastPitchByTrack[trackIndex] = pitch;
  }

  public advanceStepClock(stepIndex: number): void {
    if (stepIndex !== this.lastSHStep) {
      this.lastSHStep = stepIndex;
      this.randomSHValue = Math.random() * 2 - 1;
    }
  }

  public sampleSource(
    source: ModSourceId,
    project: ModulizerProject,
    timeSec: number,
    stepCtx?: StepModContext,
    sourceTrack?: number
  ): number {
    switch (source) {
      case 'lfo1':
        return evalLfo(project.lfos.lfo1, timeSec, project.bpm, 1);
      case 'lfo2':
        return evalLfo(project.lfos.lfo2, timeSec, project.bpm, 2);
      case 'clockDiv': {
        const idx = stepCtx?.stepIndex ?? this.lastSHStep;
        return idx >= 0 && idx % 4 === 0 ? 1 : -0.4;
      }
      case 'randomSH':
        return this.randomSHValue;
      case 'macro1':
        return project.macros.macro1 * 2 - 1;
      case 'macro2':
        return project.macros.macro2 * 2 - 1;
      case 'velocity': {
        const v = stepCtx?.velocity ?? this.lastVelocityByTrack[sourceTrack ?? 0] ?? 0.5;
        return v * 2 - 1;
      }
      case 'pitchCV': {
        const p = stepCtx?.pitch ?? this.lastPitchByTrack[sourceTrack ?? 0] ?? 60;
        return Math.max(-1, Math.min(1, (p - 60) / 36));
      }
      case 'gateEnv': {
        const tIdx = sourceTrack ?? 0;
        const dt = timeSec - (this.lastStepTimeByTrack[tIdx] ?? -10);
        if (dt < 0 || dt > 0.8) return -1;
        return Math.exp(-dt * 6) * 2 - 1;
      }
      case 'stepSeqCV': {
        const srcIdx = sourceTrack ?? 0;
        const pat = project.patterns[project.activePatternId];
        const seq = pat?.tracks[srcIdx];
        const sIdx = stepCtx?.stepIndex ?? Math.max(0, this.lastSHStep);
        const cell = seq?.steps[sIdx % 64];
        if (!cell) return 0;
        return Math.max(-1, Math.min(1, (cell.pitch - 60) / 30));
      }
      default:
        return 0;
    }
  }

  public getLiveSourceLevels(project: ModulizerProject, timeSec: number): Record<ModSourceId, number> {
    return {
      lfo1: this.sampleSource('lfo1', project, timeSec),
      lfo2: this.sampleSource('lfo2', project, timeSec),
      clockDiv: this.sampleSource('clockDiv', project, timeSec),
      randomSH: this.sampleSource('randomSH', project, timeSec),
      macro1: this.sampleSource('macro1', project, timeSec),
      macro2: this.sampleSource('macro2', project, timeSec),
      velocity: this.sampleSource('velocity', project, timeSec),
      pitchCV: this.sampleSource('pitchCV', project, timeSec),
      gateEnv: this.sampleSource('gateEnv', project, timeSec, undefined, 0),
      stepSeqCV: this.sampleSource('stepSeqCV', project, timeSec, undefined, 4),
    };
  }

  public evaluateVoiceOverrides(
    project: ModulizerProject,
    targetTrack: number,
    stepCtx: StepModContext
  ): VoiceModOverrides {
    const active = project.patchCables.filter(
      (c) => c.enabled && c.targetTrack === targetTrack
    );
    if (active.length === 0) return {};

    const track = project.tracks[targetTrack];
    const params = track?.moduleParams[track.engineId] ?? {};
    const baseCutoff = typeof params.cutoff === 'number' ? params.cutoff : 2200;
    const baseRes = typeof params.resonance === 'number' ? params.resonance : 2.0;
    const baseDecay = typeof params.decay === 'number' ? params.decay : 0.35;

    let cutoffDelta = 0;
    let resDelta = 0;
    let fmDelta = 0;
    let decayDelta = 0;
    let pitchDelta = 0;

    let hasCutoff = false;
    let hasRes = false;
    let hasFm = false;
    let hasDecay = false;
    let hasPitch = false;

    for (const cable of active) {
      const raw = this.sampleSource(
        cable.source,
        project,
        stepCtx.timeSec,
        stepCtx,
        cable.sourceTrack ?? targetTrack
      );
      const val = applyCurve(raw, cable.curve) * cable.depth;

      switch (cable.destination) {
        case 'cutoff':
          cutoffDelta += val * 4200;
          hasCutoff = true;
          break;
        case 'resonance':
          resDelta += val * 8;
          hasRes = true;
          break;
        case 'fmDepth':
          fmDelta += val * 0.85;
          hasFm = true;
          break;
        case 'ampDecay':
          decayDelta += val * 0.65;
          hasDecay = true;
          break;
        case 'pitchOffset':
          pitchDelta += val * 12;
          hasPitch = true;
          break;
        default:
          break;
      }
    }

    const overrides: VoiceModOverrides = {};
    if (hasCutoff) {
      overrides.cutoff = Math.max(80, Math.min(16000, baseCutoff + cutoffDelta));
    }
    if (hasRes) {
      overrides.resonance = Math.max(0.5, Math.min(18, baseRes + resDelta));
    }
    if (hasFm) {
      overrides.fmDepth = Math.max(0, Math.min(1, 0.15 + fmDelta));
    }
    if (hasDecay) {
      overrides.ampDecay = Math.max(0.04, Math.min(2.2, baseDecay + decayDelta));
    }
    if (hasPitch) {
      overrides.pitchOffset = Math.round(pitchDelta);
    }
    return overrides;
  }

  public applyContinuousModulation(
    project: ModulizerProject,
    engine: ModulizerAudioEngine,
    timeSec: number
  ): void {
    const continuousDests: ModDestId[] = [
      'channelFilterCutoff',
      'channelFilterRes',
      'pan',
      'volume',
      'reverbSend',
      'delaySend',
    ];

    // Accumulate deltas per track/destination
    const accum = new Map<string, number>();

    for (const cable of project.patchCables) {
      if (!cable.enabled) continue;
      if (!continuousDests.includes(cable.destination)) continue;

      const raw = this.sampleSource(
        cable.source,
        project,
        timeSec,
        undefined,
        cable.sourceTrack ?? cable.targetTrack
      );
      const val = applyCurve(raw, cable.curve) * cable.depth;
      const key = `${cable.targetTrack}:${cable.destination}`;
      accum.set(key, (accum.get(key) ?? 0) + val);
    }

    for (let t = 0; t < 8; t++) {
      const track = project.tracks[t];
      if (!track) continue;

      const chCutKey = `${t}:channelFilterCutoff`;
      if (accum.has(chCutKey)) {
        const mod = accum.get(chCutKey)!;
        const hz = Math.max(120, Math.min(19500, 3800 * Math.pow(2, mod * 2.4)));
        engine.applyContinuousChannelParam(t, 'channelFilterCutoff', hz);
      } else {
        engine.applyContinuousChannelParam(t, 'channelFilterCutoff', 19500);
      }

      const chResKey = `${t}:channelFilterRes`;
      if (accum.has(chResKey)) {
        const mod = accum.get(chResKey)!;
        engine.applyContinuousChannelParam(
          t,
          'channelFilterRes',
          Math.max(0.7, Math.min(14, 1.5 + Math.abs(mod) * 10))
        );
      } else {
        engine.applyContinuousChannelParam(t, 'channelFilterRes', 0.7);
      }

      const panKey = `${t}:pan`;
      if (accum.has(panKey)) {
        engine.applyContinuousChannelParam(
          t,
          'pan',
          Math.max(-1, Math.min(1, track.mixer.pan + accum.get(panKey)!))
        );
      }

      const volKey = `${t}:volume`;
      if (accum.has(volKey)) {
        engine.applyContinuousChannelParam(
          t,
          'volume',
          Math.max(0, Math.min(1.5, track.mixer.volume * (1 + accum.get(volKey)! * 0.6)))
        );
      }

      const revKey = `${t}:reverbSend`;
      if (accum.has(revKey)) {
        engine.applyContinuousChannelParam(
          t,
          'reverbSend',
          Math.max(0, Math.min(1, track.mixer.reverbSend + accum.get(revKey)! * 0.65))
        );
      }

      const dlyKey = `${t}:delaySend`;
      if (accum.has(dlyKey)) {
        engine.applyContinuousChannelParam(
          t,
          'delaySend',
          Math.max(0, Math.min(1, track.mixer.delaySend + accum.get(dlyKey)! * 0.65))
        );
      }
    }
  }
}
