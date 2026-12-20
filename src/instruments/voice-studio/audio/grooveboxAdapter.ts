import { getSynthModule } from '../../groovebox/audio/synthModules/registry';
import type { SynthVoiceContext } from '../../groovebox/audio/synthModules/types';
import { createEmptyProject } from '../../groovebox/presets/factoryPresets';
import type {
  GrooveboxProject,
  NoteEvent as GrooveboxNoteEvent,
  ProSynthConfig,
  TrackConfig,
} from '../../groovebox/types';
import type {
  CustomDrumParams,
  CustomTrackSynthParams,
  DrumEngineId,
  DrumPercVoice,
  MelodicEngineId,
} from '../state/types';
import type { ActiveVoiceHandle } from './synthVoices';

type NoiseBufferSet = Record<'white' | 'pink' | 'metallic', AudioBuffer>;

const noiseSetCache = new WeakMap<AudioContext, NoiseBufferSet>();

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  F: 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
};

export function parseNoteToMidi(noteStr: string): number | null {
  const match = /^([A-Ga-g])([#bB]?)(-?\d)$/.exec(noteStr.trim());
  if (!match) return null;
  const letter = match[1].toUpperCase();
  const accidental = match[2].toUpperCase();
  const octave = parseInt(match[3], 10);
  const semitone = NOTE_SEMITONES[`${letter}${accidental}`];
  if (semitone === undefined || Number.isNaN(octave)) return null;
  return Math.min(108, Math.max(12, (octave + 1) * 12 + semitone));
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getSharedNoiseBuffers(ctx: AudioContext): NoiseBufferSet {
  const cached = noiseSetCache.get(ctx);
  if (cached) return cached;

  const length = Math.floor(ctx.sampleRate * 1.6);

  // White noise
  const white = ctx.createBuffer(1, length, ctx.sampleRate);
  const wData = white.getChannelData(0);
  for (let i = 0; i < length; i++) {
    wData[i] = Math.random() * 2 - 1;
  }

  // Pink noise
  const pink = ctx.createBuffer(1, length, ctx.sampleRate);
  const pData = pink.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.95 * b2 + w * 0.048;
    pData[i] = (b0 + b1 + b2 + w * 0.18) * 1.35;
  }

  // Metallic noise (inharmonic ring cluster for hi-hats & cymbals)
  const metallic = ctx.createBuffer(1, length, ctx.sampleRate);
  const mData = metallic.getChannelData(0);
  const freqs = [312, 468, 634, 851, 1147, 1582];
  for (let i = 0; i < length; i++) {
    const t = i / ctx.sampleRate;
    let s = 0;
    for (const f of freqs) {
      s += Math.sin(2 * Math.PI * f * t) >= 0 ? 0.16 : -0.16;
    }
    mData[i] = s * 0.7 + (Math.random() * 2 - 1) * 0.3;
  }

  const bundle: NoiseBufferSet = { white, pink, metallic };
  noiseSetCache.set(ctx, bundle);
  return bundle;
}

function mapPercVoiceForEngine(
  engineId: DrumEngineId,
  perc: DrumPercVoice | undefined
): string {
  const requested = perc ?? 'cp';
  if (engineId === 'tr-808') {
    if (requested === 'tamb' || requested === 'cabasa') return 'cb';
    if (requested === 'cr' || requested === 'rd') return 'cy';
    return requested;
  }
  if (engineId === 'tr-909') {
    if (requested === 'cb' || requested === 'tamb' || requested === 'cabasa') {
      return 'rs';
    }
    return requested;
  }
  if (engineId === 'linndrum') {
    if (requested === 'rs') return 'sidestick';
    if (requested === 'cr' || requested === 'rd') return 'tamb';
    return requested;
  }
  return requested;
}

/**
 * Isolated bridge reusing Groovebox's 16 pure Web Audio SynthModules inside Voice 3D Studio
 * without sharing AudioContexts, clocks, or state with the Groovebox instrument.
 */
export class GrooveboxSynthBridge {
  private stubProject: GrooveboxProject;
  private lastMonoFreqByRole: Record<'bassline' | 'chords' | 'melody', number> = {
    bassline: 110,
    chords: 261.63,
    melody: 440,
  };
  private defaultParamsCache = new Map<string, Record<string, unknown>>();

  constructor() {
    this.stubProject = createEmptyProject('pro');
  }

  public syncBpm(bpm: number): void {
    this.stubProject.bpm = bpm;
  }

  private getModuleDefaultParams(
    engineId: string,
    trackIndex: number,
    track: TrackConfig
  ): Record<string, unknown> {
    const cacheKey = `${engineId}:${trackIndex}`;
    const existing = this.defaultParamsCache.get(cacheKey);
    if (existing) {
      return structuredClone(existing);
    }
    const mod = getSynthModule(engineId);
    const created = mod.createDefaultParams(trackIndex, track) as Record<
      string,
      unknown
    >;
    this.defaultParamsCache.set(cacheKey, created);
    return structuredClone(created);
  }

  public triggerDrumHit(
    ctx: AudioContext,
    destination: AudioNode,
    engineId: DrumEngineId,
    lane: 'kick' | 'snare' | 'hihat' | 'perc',
    startTime: number,
    velocity: number,
    custom: CustomDrumParams
  ): ActiveVoiceHandle {
    const trackIndex =
      lane === 'kick' ? 0 : lane === 'snare' ? 1 : lane === 'hihat' ? 2 : 3;
    const track = this.stubProject.tracks[trackIndex];
    const mod = getSynthModule(engineId);
    const params = this.getModuleDefaultParams(engineId, trackIndex, track);

    const voiceCode =
      lane === 'kick'
        ? 'bd'
        : lane === 'snare'
          ? 'sd'
          : lane === 'hihat'
            ? velocity >= 0.82
              ? 'oh'
              : 'ch'
            : mapPercVoiceForEngine(engineId, custom.percVoice);

    if (engineId !== 'pro-synth') {
      params.voice = voiceCode;
      if (custom.tune !== undefined) params.tune = custom.tune;
      if (custom.decay !== undefined) params.decay = custom.decay;
      if (custom.tone !== undefined) {
        params.tone = custom.tone;
      }
      if (custom.drive !== undefined) params.drive = custom.drive;
    }

    const baseMidi = lane === 'kick' ? 36 : lane === 'snare' ? 38 : 42;
    const tunedMidi = baseMidi + (custom.tune ?? 0);
    const freq = midiToHz(tunedMidi);
    const durSec = 0.22;

    return this.invokeModuleVoice(
      ctx,
      destination,
      mod,
      params,
      track,
      trackIndex,
      {
        midiNote: Math.round(tunedMidi),
        velocity,
        durationSteps: 1,
        glide: false,
      },
      freq,
      startTime,
      durSec,
      velocity,
      {
        cutoff:
          custom.tone !== undefined ? 200 + custom.tone * 12000 : undefined,
        ampDecay:
          custom.decay !== undefined ? 0.08 + custom.decay * 0.9 : undefined,
      },
      'bassline'
    );
  }

  public triggerMelodicNote(
    ctx: AudioContext,
    destination: AudioNode,
    role: 'bassline' | 'chords' | 'melody',
    engineId: MelodicEngineId,
    midiNote: number,
    startTime: number,
    gateDurationSec: number,
    velocity: number,
    glide: boolean,
    custom: CustomTrackSynthParams
  ): ActiveVoiceHandle {
    const trackIndex = role === 'bassline' ? 4 : role === 'melody' ? 5 : 6;
    const track = this.stubProject.tracks[trackIndex];
    const mod = getSynthModule(engineId);
    const params = this.getModuleDefaultParams(engineId, trackIndex, track);

    this.applyCustomMelodicParams(engineId, params, custom);

    const overrides: SynthVoiceContext['overrides'] = {};
    if (custom.cutoff !== undefined) overrides.cutoff = custom.cutoff;
    if (custom.resonance !== undefined) overrides.resonance = custom.resonance;
    if (custom.fmDepth !== undefined || custom.envMod !== undefined) {
      overrides.fmDepth = custom.fmDepth ?? custom.envMod;
    }
    if (custom.decay !== undefined) overrides.ampDecay = custom.decay;

    const noteEvent: GrooveboxNoteEvent = {
      midiNote,
      velocity,
      durationSteps: Math.max(1, Math.round(gateDurationSec * 8)),
      glide: glide || (custom.glideMs !== undefined && custom.glideMs > 10),
    };

    return this.invokeModuleVoice(
      ctx,
      destination,
      mod,
      params,
      track,
      trackIndex,
      noteEvent,
      midiToHz(midiNote),
      startTime,
      gateDurationSec,
      velocity,
      overrides,
      role
    );
  }

  private applyCustomMelodicParams(
    engineId: MelodicEngineId,
    params: Record<string, unknown>,
    custom: CustomTrackSynthParams
  ): void {
    if (engineId === 'pro-synth') {
      const ps = params as unknown as ProSynthConfig;
      if (custom.wave1) ps.osc1.wave = custom.wave1;
      if (custom.wave2) ps.osc2.wave = custom.wave2;
      if (custom.osc2Mix !== undefined) ps.osc2.level = custom.osc2Mix;
      if (custom.fmDepth !== undefined) ps.osc2.fmDepth = custom.fmDepth;
      if (custom.subLevel !== undefined) ps.sub1.level = custom.subLevel;
      if (custom.noiseLevel !== undefined) ps.noise.level = custom.noiseLevel;
      if (custom.cutoff !== undefined) ps.filter.cutoff = custom.cutoff;
      if (custom.resonance !== undefined) ps.filter.resonance = custom.resonance;
      if (custom.envMod !== undefined) ps.filter.envDepth = custom.envMod;
      if (custom.drive !== undefined) ps.filter.drive = custom.drive;
      if (custom.attack !== undefined) ps.ampEnv.attack = custom.attack;
      if (custom.decay !== undefined) ps.ampEnv.decay = custom.decay;
      if (custom.sustain !== undefined) ps.ampEnv.sustain = custom.sustain;
      if (custom.release !== undefined) ps.ampEnv.release = custom.release;
      if (custom.detune !== undefined) {
        ps.voice.unisonDetune = custom.detune;
        if (custom.detune > 12) ps.voice.mode = 'unison';
      }
      if (custom.glideMs !== undefined) ps.voice.glideTime = custom.glideMs;
      return;
    }

    // Apply common matching parameter fields on dedicated hardware emulations
    if (custom.wave1 === 'sawtooth' || custom.wave1 === 'square') {
      if ('waveform' in params) params.waveform = custom.wave1;
      if ('osc1Wave' in params) params.osc1Wave = custom.wave1;
    }
    if (custom.wave2 === 'sawtooth' || custom.wave2 === 'square' || custom.wave2 === 'triangle') {
      if ('osc2Wave' in params) params.osc2Wave = custom.wave2;
    }
    if (custom.subLevel !== undefined && 'subLevel' in params) {
      params.subLevel = custom.subLevel;
    }
    if (custom.noiseLevel !== undefined && 'noiseLevel' in params) {
      params.noiseLevel = custom.noiseLevel;
    }
    if (custom.drive !== undefined) {
      if ('drive' in params) params.drive = custom.drive;
      if ('overdrive' in params) params.overdrive = custom.drive;
    }
    if (custom.envMod !== undefined) {
      if ('envMod' in params) params.envMod = custom.envMod;
      if ('envDepth' in params) params.envDepth = custom.envMod;
      if ('contourAmt' in params) params.contourAmt = custom.envMod;
    }
    if (custom.fmDepth !== undefined && 'brilliance' in params) {
      params.brilliance = custom.fmDepth;
    }
    if (custom.attack !== undefined) {
      if ('attack' in params) params.attack = custom.attack;
      if ('ampAttack' in params) params.ampAttack = custom.attack;
    }
    if (custom.decay !== undefined) {
      if ('decay' in params) params.decay = custom.decay;
      if ('ampDecay' in params) params.ampDecay = custom.decay;
    }
    if (custom.sustain !== undefined) {
      if ('sustain' in params) params.sustain = custom.sustain;
      if ('ampSustain' in params) params.ampSustain = custom.sustain;
    }
    if (custom.release !== undefined) {
      if ('release' in params) params.release = custom.release;
      if ('ampRelease' in params) params.ampRelease = custom.release;
    }
    if (custom.glideMs !== undefined) {
      if ('slideMs' in params) params.slideMs = custom.glideMs;
      if ('glideMs' in params) params.glideMs = custom.glideMs;
      if ('portamento' in params) params.portamento = custom.glideMs / 300;
    }
    if (custom.detune !== undefined) {
      if ('detuneSpread' in params) params.detuneSpread = custom.detune / 60;
      if ('osc2Detune' in params) params.osc2Detune = custom.detune;
    }
  }

  private invokeModuleVoice(
    ctx: AudioContext,
    destination: AudioNode,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mod: { triggerVoice: (vCtx: SynthVoiceContext, p: any) => void },
    params: Record<string, unknown>,
    track: TrackConfig,
    trackIndex: number,
    noteEvent: GrooveboxNoteEvent,
    baseFreq: number,
    startTime: number,
    gateDurationSec: number,
    velocity: number,
    overrides: SynthVoiceContext['overrides'],
    monoRole: 'bassline' | 'chords' | 'melody'
  ): ActiveVoiceHandle {
    const oscs = new Set<OscillatorNode>();
    const gains = new Set<GainNode>();

    // Wrap voice output in a dedicated stealable envelope guard node so any of the
    // 16 Groovebox modules can be cleanly stolen in 6ms without clicks!
    const voiceGuardGain = ctx.createGain();
    voiceGuardGain.gain.setValueAtTime(1.0, startTime);
    voiceGuardGain.connect(destination);

    const voiceCtx: SynthVoiceContext = {
      ctx,
      destination: voiceGuardGain,
      track,
      trackIndex,
      project: this.stubProject,
      noteEvent,
      startTime,
      gateDurationSec,
      velocity,
      pLocks: {},
      cutoff: overrides.cutoff ?? track.synth.filter.cutoff,
      resonance: overrides.resonance ?? track.synth.filter.resonance,
      fmDepth: overrides.fmDepth ?? track.synth.osc2.fmDepth,
      ampDecay: overrides.ampDecay ?? track.synth.ampEnv.decay,
      overrides,
      baseFreq,
      slopCents: (Math.random() - 0.5) * 4,
      transAtk: 0,
      transSus: 0,
      isTied: gateDurationSec > 0.35,
      isTapeStop: false,
      noiseBuffers: getSharedNoiseBuffers(ctx),
      prevMonophonicFreq: this.lastMonoFreqByRole[monoRole],
      setLastMonophonicFreq: (f: number) => {
        this.lastMonoFreqByRole[monoRole] = f;
      },
      registerOsc: (o) => oscs.add(o),
      unregisterOsc: (o) => oscs.delete(o),
      registerGain: (g) => gains.add(g),
      unregisterGain: (g) => gains.delete(g),
    };

    mod.triggerVoice(voiceCtx, params);

    const estimatedRelease =
      typeof params.release === 'number'
        ? params.release
        : typeof params.ampRelease === 'number'
          ? params.ampRelease
          : 0.45;
    const stopAt = startTime + gateDurationSec + estimatedRelease + 0.25;

    // Auto-disconnect guard gain slightly after natural tail finishes
    const disconnectDelayMs = Math.max(50, (stopAt - ctx.currentTime + 0.15) * 1000);
    const cleanupTid = window.setTimeout(() => {
      try {
        voiceGuardGain.disconnect();
      } catch {
        // Ignore
      }
    }, disconnectDelayMs);

    let stolen = false;
    return {
      stopAt,
      steal(now: number) {
        if (stolen) return;
        stolen = true;
        window.clearTimeout(cleanupTid);
        try {
          voiceGuardGain.gain.cancelScheduledValues(now);
          voiceGuardGain.gain.setValueAtTime(
            Math.max(0.0001, voiceGuardGain.gain.value),
            now
          );
          voiceGuardGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.006);
          for (const osc of oscs) {
            try {
              osc.stop(now + 0.008);
            } catch {
              // Already stopped
            }
          }
          window.setTimeout(() => {
            try {
              voiceGuardGain.disconnect();
            } catch {
              // Ignore
            }
          }, 25);
        } catch {
          // Context closing
        }
      },
    };
  }
}
