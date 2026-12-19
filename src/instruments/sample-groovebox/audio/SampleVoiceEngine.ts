/**
 * src/instruments/sample-groovebox/audio/SampleVoiceEngine.ts
 *
 * PURE CLOCKLESS, CONTEXT-INJECTED SAMPLE VOICE ENGINE.
 * - Zero `new AudioContext()` ownership, zero `setInterval` timers, zero React state.
 * - Accepts `BaseAudioContext` so the exact same voice DSP runs both real-time
 *   playback (`AudioContext`) and offline bounce/stem exports (`OfflineAudioContext`).
 * - Can be imported directly into a future 16-track Hybrid Groovebox alongside
 *   `SynthVoiceEngine` without modifying a single line of code.
 */

import type {
  ChokeGroup,
  SampleEngineConfig,
  SampleModSource,
  Subdivision,
} from '../types';

export interface SampleTriggerOptions {
  trackIndex: number;
  midiNote: number;
  velocity: number; // 0..1
  gateDurationSec: number;
  when: number;
  bpm: number;
  config: SampleEngineConfig;
  pLocks?: Record<string, number>;
  kaossMod?: {
    cutoffNorm?: number;
    resonanceNorm?: number;
    sampleStartNorm?: number;
    loopLengthNorm?: number;
    driveNorm?: number;
    pitchSemis?: number;
    decayNorm?: number;
    panBipolar?: number;
  };
}

interface ActiveSampleVoice {
  trackIndex: number;
  chokeGroup: ChokeGroup;
  source: AudioBufferSourceNode;
  ampGain: GainNode;
  startedAtCtxTime: number;
  endCtxTime: number;
  offsetStartSec: number;
  offsetSpanSec: number;
  bufferDurationSec: number;
  reverse: boolean;
  looping: boolean;
}

const DRIVE_CURVE_CACHE = new Map<number, Float32Array<ArrayBuffer>>();

function getDriveCurve(driveAmount: number): Float32Array<ArrayBuffer> {
  const bucket = Math.round(Math.max(0, Math.min(1, driveAmount)) * 50);
  const cached = DRIVE_CURVE_CACHE.get(bucket);
  if (cached) return cached;

  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1 + (bucket / 50) * 14;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  DRIVE_CURVE_CACHE.set(bucket, curve);
  return curve;
}

function subdivisionToHz(div: Subdivision, bpm: number): number {
  const beatsPerSec = bpm / 60;
  switch (div) {
    case '1/4':
      return beatsPerSec;
    case '1/8':
      return beatsPerSec * 2;
    case '1/16':
      return beatsPerSec * 4;
    case '1/32':
      return beatsPerSec * 8;
    case '1/64':
      return beatsPerSec * 16;
    case '1/4T':
      return beatsPerSec * 1.5;
    case '1/8T':
      return beatsPerSec * 3;
    case '1/16T':
      return beatsPerSec * 6;
    case '1/32T':
      return beatsPerSec * 12;
    case '1/8D':
      return beatsPerSec * (4 / 3);
    case '1/16D':
      return beatsPerSec * (8 / 3);
    default:
      return beatsPerSec * 2;
  }
}

function applyModCurve(
  raw: number,
  curve: 'linear' | 'exponential' | 's-curve' | 'stepped'
): number {
  if (curve === 'exponential') {
    return Math.sign(raw) * Math.pow(Math.abs(raw), 2);
  }
  if (curve === 's-curve') {
    return Math.tanh(raw * 2) / Math.tanh(2);
  }
  if (curve === 'stepped') {
    return Math.round(raw * 4) / 4;
  }
  return raw;
}

export class SampleVoiceEngine {
  private bufferPool: Map<string, AudioBuffer> = new Map();
  private reversedBufferCache: Map<string, AudioBuffer> = new Map();
  private activeVoices: Set<ActiveSampleVoice> = new Set();
  private lastPlaybackRateByTrack: Map<number, number> = new Map();

  public setSampleBuffer(sampleId: string, buffer: AudioBuffer): void {
    this.bufferPool.set(sampleId, buffer);
    this.reversedBufferCache.delete(sampleId);
  }

  public getSampleBuffer(sampleId: string | null | undefined): AudioBuffer | null {
    if (!sampleId) return null;
    return this.bufferPool.get(sampleId) ?? null;
  }

  public hasSampleBuffer(sampleId: string): boolean {
    return this.bufferPool.has(sampleId);
  }

  public removeSampleBuffer(sampleId: string): void {
    this.bufferPool.delete(sampleId);
    this.reversedBufferCache.delete(sampleId);
  }

  public getBufferPoolSnapshot(): ReadonlyMap<string, AudioBuffer> {
    return this.bufferPool;
  }

  private getOrCreateReversedBuffer(
    audioCtx: BaseAudioContext,
    sampleId: string,
    forward: AudioBuffer
  ): AudioBuffer {
    const existing = this.reversedBufferCache.get(sampleId);
    if (existing) return existing;

    const rev = audioCtx.createBuffer(
      forward.numberOfChannels,
      forward.length,
      forward.sampleRate
    );
    for (let c = 0; c < forward.numberOfChannels; c++) {
      const src = forward.getChannelData(c);
      const dst = rev.getChannelData(c);
      const len = src.length;
      for (let i = 0; i < len; i++) {
        dst[i] = src[len - 1 - i];
      }
    }
    this.reversedBufferCache.set(sampleId, rev);
    return rev;
  }

  /**
   * Returns normalized `[0..1]` buffer playhead position for the most recent active voice
   * on `trackIndex` (or `null` if silent) so `<WaveformSlicerCanvas />` can animate a 60fps playhead.
   */
  public getActiveTrackPlayhead(
    trackIndex: number,
    currentCtxTime: number
  ): number | null {
    let latest: ActiveSampleVoice | null = null;
    for (const v of this.activeVoices) {
      if (
        v.trackIndex === trackIndex &&
        currentCtxTime >= v.startedAtCtxTime &&
        currentCtxTime <= v.endCtxTime
      ) {
        if (!latest || v.startedAtCtxTime >= latest.startedAtCtxTime) {
          latest = v;
        }
      }
    }
    if (!latest || latest.bufferDurationSec <= 0.001) return null;

    const elapsed = Math.max(0, currentCtxTime - latest.startedAtCtxTime);
    const localPos = latest.looping
      ? latest.offsetStartSec + (elapsed % Math.max(0.01, latest.offsetSpanSec))
      : Math.min(
          latest.offsetStartSec + latest.offsetSpanSec,
          latest.offsetStartSec + elapsed
        );
    const norm = localPos / latest.bufferDurationSec;
    return latest.reverse
      ? Math.max(0, Math.min(1, 1 - norm))
      : Math.max(0, Math.min(1, norm));
  }

  /**
   * Smoothly 4ms micro-fades and halts all sounding voices matching `chokeGroup` (> 0).
   */
  public chokeVoicesInGroup(
    audioCtx: BaseAudioContext,
    chokeGroup: ChokeGroup,
    when: number
  ): void {
    if (chokeGroup <= 0) return;
    const t = Math.max(audioCtx.currentTime, when);
    for (const v of Array.from(this.activeVoices)) {
      if (v.chokeGroup === chokeGroup && v.endCtxTime > t) {
        try {
          v.ampGain.gain.cancelScheduledValues(t);
          v.ampGain.gain.setValueAtTime(Math.max(0.0001, v.ampGain.gain.value), t);
          v.ampGain.gain.linearRampToValueAtTime(0.0001, t + 0.004);
          v.source.stop(t + 0.005);
          v.endCtxTime = t + 0.005;
        } catch {
          // Already stopped
        }
        this.activeVoices.delete(v);
      }
    }
  }

  /**
   * Steals oldest voice on `trackIndex` if active voice count exceeds `maxPoly`.
   */
  private enforceTrackPolyphony(
    audioCtx: BaseAudioContext,
    trackIndex: number,
    maxPoly: number,
    when: number
  ): void {
    const trackVoices: ActiveSampleVoice[] = [];
    for (const v of this.activeVoices) {
      if (v.trackIndex === trackIndex && v.endCtxTime > when) {
        trackVoices.push(v);
      }
    }
    if (trackVoices.length < maxPoly) return;

    trackVoices.sort((a, b) => a.startedAtCtxTime - b.startedAtCtxTime);
    const toSteal = trackVoices.length - maxPoly + 1;
    const t = Math.max(audioCtx.currentTime, when);

    for (let i = 0; i < toSteal; i++) {
      const victim = trackVoices[i];
      try {
        victim.ampGain.gain.cancelScheduledValues(t);
        victim.ampGain.gain.setValueAtTime(
          Math.max(0.0001, victim.ampGain.gain.value),
          t
        );
        victim.ampGain.gain.linearRampToValueAtTime(0.0001, t + 0.004);
        victim.source.stop(t + 0.005);
      } catch {
        // Ignore
      }
      this.activeVoices.delete(victim);
    }
  }

  /**
   * Triggers a complete modulated sample voice into `destinationNode`.
   */
  public triggerVoice(
    audioCtx: BaseAudioContext,
    destinationNode: AudioNode,
    opts: SampleTriggerOptions,
    isLiveContext: boolean = true,
    ecoMode: boolean = false
  ): void {
    const {
      trackIndex,
      midiNote,
      velocity,
      gateDurationSec,
      bpm,
      config,
      pLocks,
      kaossMod,
    } = opts;

    const forwardBuffer = this.getSampleBuffer(config.sampleId);
    if (!forwardBuffer) return;

    const when = Math.max(audioCtx.currentTime, opts.when);
    const useReverse =
      pLocks?.reverse !== undefined ? pLocks.reverse >= 0.5 : config.reverse;
    const playBuffer =
      useReverse && config.sampleId
        ? this.getOrCreateReversedBuffer(audioCtx, config.sampleId, forwardBuffer)
        : forwardBuffer;

    // 1. Choke group & polyphony voice stealing (only tracked on live contexts)
    if (isLiveContext) {
      if (config.chokeGroup > 0) {
        this.chokeVoicesInGroup(audioCtx, config.chokeGroup, when);
      }
      const maxVoices = ecoMode
        ? Math.min(2, Math.max(1, config.polyVoices))
        : Math.max(1, Math.min(6, config.polyVoices));
      this.enforceTrackPolyphony(audioCtx, trackIndex, maxVoices, when);
    }

    // 2. Evaluate static & random ModMatrix offsets
    const voiceRand = Math.random() * 2 - 1;
    const keyTrackNorm = (midiNote - config.rootNote) / 24;
    const velNorm = Math.max(0.01, Math.min(1, velocity));

    const evalSourceScalar = (src: SampleModSource): number => {
      switch (src) {
        case 'velocity':
          return velNorm;
        case 'keyTrack':
          return Math.max(-1, Math.min(1, keyTrackNorm));
        case 'voiceRandom':
          return voiceRand;
        case 'kaossX':
          return (kaossMod?.cutoffNorm ?? 0.5) * 2 - 1;
        case 'kaossY':
          return (kaossMod?.sampleStartNorm ?? 0.5) * 2 - 1;
        default:
          return 0;
      }
    };

    let modPitchSemis = 0;
    let modSampleStart = 0;
    let modLoopLen = 0;
    let modCutoffOctaves = 0;
    let modResonance = 0;
    let modDrive = 0;
    let modPan = 0;
    let modLevel = 0;
    let modAttack = 0;
    let modDecay = 0;

    for (const slot of config.modMatrix) {
      if (!slot.enabled || Math.abs(slot.depth) < 0.001) continue;
      if (slot.source === 'lfo1' || slot.source === 'lfo2') continue; // Handled via audio-rate LFO nodes below
      const shaped = applyModCurve(evalSourceScalar(slot.source), slot.curve) * slot.depth;
      switch (slot.destination) {
        case 'pitch':
          modPitchSemis += shaped * 12;
          break;
        case 'sampleStart':
          modSampleStart += shaped * 0.5;
          break;
        case 'loopLength':
          modLoopLen += shaped * 0.5;
          break;
        case 'cutoff':
          modCutoffOctaves += shaped * 4;
          break;
        case 'resonance':
          modResonance += shaped * 10;
          break;
        case 'drive':
          modDrive += shaped * 0.7;
          break;
        case 'pan':
          modPan += shaped;
          break;
        case 'level':
          modLevel += shaped * 0.5;
          break;
        case 'ampAttack':
          modAttack += shaped * 0.4;
          break;
        case 'ampDecay':
          modDecay += shaped * 0.8;
          break;
      }
    }

    // 3. Determine playback region (Slice Mode vs Trim/Scrub Mode)
    const bufDur = playBuffer.duration;
    let regionStart = Math.max(0, Math.min(bufDur - 0.005, config.trimStartSec));
    let regionEnd =
      config.trimEndSec > regionStart + 0.005
        ? Math.min(bufDur, config.trimEndSec)
        : bufDur;

    const lockedSliceIdx = pLocks?.sliceIndex;
    let activeSlice: { attackMs?: number; decayMs?: number; gain?: number } | null = null;
    if (
      (config.keyMappingMode === 'slice' || lockedSliceIdx !== undefined) &&
      config.slices.length > 0
    ) {
      const rawIdx =
        lockedSliceIdx !== undefined
          ? Math.round(lockedSliceIdx)
          : midiNote >= 48
            ? midiNote - 48
            : ((midiNote % config.slices.length) + config.slices.length) %
              config.slices.length;
      const clampedIdx = Math.max(
        0,
        Math.min(config.slices.length - 1, rawIdx)
      );
      const sl = config.slices[clampedIdx];
      if (sl) {
        activeSlice = sl;
        regionStart = Math.max(0, Math.min(bufDur - 0.004, sl.startSec));
        regionEnd = Math.max(regionStart + 0.004, Math.min(bufDur, sl.endSec));
      }
    }

    // Apply P-Lock / Kaoss / ModMatrix Sample Start scrub
    const startScrubNorm =
      (pLocks?.startTrim !== undefined ? pLocks.startTrim : 0) +
      (kaossMod?.sampleStartNorm !== undefined ? kaossMod.sampleStartNorm * 0.75 : 0) +
      modSampleStart;
    if (Math.abs(startScrubNorm) > 0.001) {
      const span = regionEnd - regionStart;
      regionStart = Math.max(
        0,
        Math.min(regionEnd - 0.008, regionStart + startScrubNorm * span)
      );
    }

    // Map forward region to reversed buffer coordinates when `useReverse` is active
    const playStartSec = useReverse
      ? Math.max(0, bufDur - regionEnd)
      : regionStart;
    const playSpanSec = Math.max(0.005, regionEnd - regionStart);

    // 4. Compute Playback Rate (Chromatic vs Slice + Coarse/Fine + Pitch Env + Glide)
    const pLockSemis = pLocks?.pitch ?? 0;
    const kaossSemis = kaossMod?.pitchSemis ?? 0;
    const keySemis =
      config.keyMappingMode === 'chromatic' && config.pitch.keyTrack
        ? midiNote - config.rootNote
        : 0;
    const totalSemis =
      keySemis +
      config.pitch.coarseSemis +
      config.pitch.fineCents / 100 +
      pLockSemis +
      kaossSemis +
      modPitchSemis;

    const targetRate = Math.max(0.125, Math.min(8.0, Math.pow(2, totalSemis / 12)));
    const prevRate = this.lastPlaybackRateByTrack.get(trackIndex) ?? targetRate;
    this.lastPlaybackRateByTrack.set(trackIndex, targetRate);

    const source = audioCtx.createBufferSource();
    source.buffer = playBuffer;

    if (config.pitch.glideTimeMs > 2 && prevRate !== targetRate) {
      source.playbackRate.setValueAtTime(prevRate, when);
      source.playbackRate.exponentialRampToValueAtTime(
        targetRate,
        when + config.pitch.glideTimeMs / 1000
      );
    } else if (Math.abs(config.pitch.pitchEnvSemis) > 0.1) {
      const startRate = Math.max(
        0.125,
        Math.min(
          8,
          targetRate * Math.pow(2, config.pitch.pitchEnvSemis / 12)
        )
      );
      source.playbackRate.setValueAtTime(startRate, when);
      source.playbackRate.exponentialRampToValueAtTime(
        targetRate,
        when + Math.max(0.015, config.filterEnv.decay * 0.35)
      );
    } else {
      source.playbackRate.setValueAtTime(targetRate, when);
    }

    // 5. Loop Configuration (`loop` mode OR Kaoss stutter)
    const isLoopMode =
      config.playbackMode === 'loop' || kaossMod?.loopLengthNorm !== undefined;
    if (isLoopMode) {
      source.loop = true;
      const baseLoopStart =
        config.loopStartSec > regionStart
          ? Math.min(regionEnd - 0.01, config.loopStartSec)
          : playStartSec;
      const rawLoopEnd =
        config.loopEndSec > baseLoopStart + 0.01
          ? Math.min(bufDur, config.loopEndSec)
          : playStartSec + playSpanSec;
      const stutterScale =
        kaossMod?.loopLengthNorm !== undefined
          ? Math.max(0.03, Math.pow(kaossMod.loopLengthNorm, 2))
          : Math.max(0.05, 1 + modLoopLen);
      const loopLen = Math.max(0.008, (rawLoopEnd - baseLoopStart) * stutterScale);
      source.loopStart = baseLoopStart;
      source.loopEnd = Math.min(bufDur, baseLoopStart + loopLen);
    }

    // 6. Voice Filter + Optional Pre-Filter Drive
    const driveVal = Math.max(
      0,
      Math.min(
        1,
        (pLocks?.grit ?? config.filter.drive) +
          (kaossMod?.driveNorm ?? 0) +
          modDrive
      )
    );

    const filter = audioCtx.createBiquadFilter();
    if (config.filter.type === 'hp12') filter.type = 'highpass';
    else if (config.filter.type === 'bp12') filter.type = 'bandpass';
    else if (config.filter.type === 'notch') filter.type = 'notch';
    else filter.type = 'lowpass';

    const baseCutoff =
      pLocks?.cutoff !== undefined
        ? pLocks.cutoff
        : kaossMod?.cutoffNorm !== undefined
          ? 40 * Math.pow(19000 / 40, kaossMod.cutoffNorm)
          : config.filter.cutoff;

    const velBrightOct = config.filter.velocityTimbre * (velNorm - 0.5) * 2.2;
    const keyCutoffOct = config.filter.keyTrack * keyTrackNorm;
    const computedCutoff = Math.max(
      30,
      Math.min(
        20000,
        baseCutoff * Math.pow(2, modCutoffOctaves + velBrightOct + keyCutoffOct)
      )
    );

    const computedQ = Math.max(
      0.5,
      Math.min(
        20,
        (pLocks?.resonance ??
          (kaossMod?.resonanceNorm !== undefined
            ? 0.5 + kaossMod.resonanceNorm * 16
            : config.filter.resonance)) + modResonance
      )
    );
    filter.Q.setValueAtTime(computedQ, when);

    if (Math.abs(config.filter.envDepth) > 0.01) {
      const peakCutoff = Math.max(
        35,
        Math.min(20000, computedCutoff * Math.pow(2, config.filter.envDepth * 4))
      );
      const fAtk = Math.max(0.002, config.filterEnv.attack);
      const fDec = Math.max(0.015, config.filterEnv.decay);
      filter.frequency.setValueAtTime(computedCutoff, when);
      filter.frequency.exponentialRampToValueAtTime(peakCutoff, when + fAtk);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(
          35,
          computedCutoff + (peakCutoff - computedCutoff) * config.filterEnv.sustain
        ),
        when + fAtk + fDec
      );
    } else {
      filter.frequency.setValueAtTime(computedCutoff, when);
    }

    // 7. Voice Amplitude Envelope (`oneshot` vs `gate` / `loop`)
    const ampGain = audioCtx.createGain();
    const linearTrim = Math.pow(10, config.gainDb / 20);
    const sliceGain = Math.max(0, Math.min(2.0, activeSlice?.gain ?? 1));
    const peakGain = Math.max(
      0.001,
      Math.min(1.15, velNorm * linearTrim * sliceGain * (1 + modLevel))
    );

    const sliceAttackSec = Math.max(0, (activeSlice?.attackMs ?? 0) / 1000);
    const sliceDecaySec =
      activeSlice?.decayMs && activeSlice.decayMs > 0
        ? activeSlice.decayMs / 1000
        : null;
    const attack = Math.max(0.0015, config.ampEnv.attack + sliceAttackSec + modAttack);
    const decay = Math.max(
      0.015,
      (pLocks?.ampDecay ??
        (kaossMod?.decayNorm !== undefined
          ? 0.03 + kaossMod.decayNorm * 1.6
          : config.ampEnv.decay)) + modDecay
    );
    const sustain = Math.max(0.001, Math.min(1, config.ampEnv.sustain));
    const release = Math.max(0.008, config.ampEnv.release);

    const acousticPlayDur = playSpanSec / targetRate;
    let stopAtTime: number;

    if (config.playbackMode === 'oneshot' && !isLoopMode) {
      // One-Shot plays up to the trimmed/sliced sample duration, shaped by attack + tail decay
      const envMaxDur = sliceDecaySec !== null ? attack + sliceDecaySec : attack + decay * 2.2;
      const naturalDur = Math.min(acousticPlayDur, Math.max(0.04, envMaxDur));
      stopAtTime = when + naturalDur;
      ampGain.gain.setValueAtTime(0.0001, when);
      ampGain.gain.linearRampToValueAtTime(peakGain, when + Math.min(attack, naturalDur * 0.4));
      if (sustain < 0.98 && naturalDur > attack + 0.02) {
        ampGain.gain.exponentialRampToValueAtTime(
          Math.max(0.0002, peakGain * sustain),
          when + Math.min(naturalDur - 0.006, attack + decay)
        );
      }
      // Anti-click 5ms tail ramp
      const fadeStart = Math.max(when + 0.005, stopAtTime - 0.006);
      ampGain.gain.setValueAtTime(peakGain * Math.max(0.15, sustain), fadeStart);
      ampGain.gain.linearRampToValueAtTime(0.0001, stopAtTime);
    } else {
      // Gate or Loop mode obeys `gateDurationSec` + ADSR release
      const holdDur = isLoopMode
        ? Math.max(0.05, gateDurationSec)
        : Math.min(acousticPlayDur, Math.max(0.04, gateDurationSec));
      const noteOffTime = when + holdDur;
      stopAtTime = isLoopMode
        ? noteOffTime + release
        : Math.min(when + acousticPlayDur + 0.01, noteOffTime + release);

      ampGain.gain.setValueAtTime(0.0001, when);
      ampGain.gain.linearRampToValueAtTime(peakGain, when + Math.min(attack, holdDur));
      if (holdDur > attack + 0.005) {
        ampGain.gain.exponentialRampToValueAtTime(
          Math.max(0.0002, peakGain * sustain),
          Math.min(noteOffTime, when + attack + decay)
        );
      }
      ampGain.gain.setValueAtTime(
        Math.max(0.0002, peakGain * sustain),
        noteOffTime
      );
      ampGain.gain.exponentialRampToValueAtTime(
        0.0001,
        Math.max(noteOffTime + 0.006, stopAtTime)
      );
    }

    // 8. Optional LFO1 / LFO2 Audio-Rate Modulation (when enabled in ModMatrix & not ecoMode)
    const activeLfoSlots = ecoMode
      ? []
      : config.modMatrix.filter(
          (s) =>
            s.enabled &&
            Math.abs(s.depth) > 0.01 &&
            (s.source === 'lfo1' || s.source === 'lfo2')
        );

    const panner =
      Math.abs(modPan) > 0.01 ||
      pLocks?.pan !== undefined ||
      kaossMod?.panBipolar !== undefined ||
      activeLfoSlots.some((s) => s.destination === 'pan')
        ? audioCtx.createStereoPanner()
        : null;

    if (panner) {
      const panVal = Math.max(
        -1,
        Math.min(
          1,
          (pLocks?.pan ?? 0) + (kaossMod?.panBipolar ?? 0) + modPan
        )
      );
      panner.pan.setValueAtTime(panVal, when);
    }

    const spawnedLfos: OscillatorNode[] = [];
    for (const slot of activeLfoSlots) {
      const lfoCfg = slot.source === 'lfo1' ? config.lfo1 : config.lfo2;
      if (lfoCfg.wave === 'sample-hold') continue;
      const osc = audioCtx.createOscillator();
      osc.type = lfoCfg.wave === 'saw' ? 'sawtooth' : lfoCfg.wave;
      const hz = lfoCfg.sync
        ? subdivisionToHz(lfoCfg.rateDiv, bpm)
        : lfoCfg.rateHz;
      osc.frequency.setValueAtTime(Math.max(0.05, Math.min(40, hz)), when);

      const modGain = audioCtx.createGain();
      if (slot.destination === 'cutoff') {
        modGain.gain.setValueAtTime(slot.depth * 2400, when);
        osc.connect(modGain);
        modGain.connect(filter.frequency);
      } else if (slot.destination === 'pitch') {
        modGain.gain.setValueAtTime(slot.depth * targetRate * 0.12, when);
        osc.connect(modGain);
        modGain.connect(source.playbackRate);
      } else if (slot.destination === 'pan' && panner) {
        modGain.gain.setValueAtTime(slot.depth * 0.85, when);
        osc.connect(modGain);
        modGain.connect(panner.pan);
      } else {
        continue;
      }

      osc.start(when);
      osc.stop(stopAtTime + 0.02);
      spawnedLfos.push(osc);
    }

    // 9. Connect Voice Chain -> `destinationNode`
    if (driveVal > 0.015 && !ecoMode) {
      const shaper = audioCtx.createWaveShaper();
      shaper.curve = getDriveCurve(driveVal);
      source.connect(shaper);
      shaper.connect(filter);
    } else {
      source.connect(filter);
    }

    filter.connect(ampGain);
    if (panner) {
      ampGain.connect(panner);
      panner.connect(destinationNode);
    } else {
      ampGain.connect(destinationNode);
    }

    if (isLoopMode) {
      source.start(when, playStartSec);
    } else {
      source.start(when, playStartSec, playSpanSec);
    }
    source.stop(stopAtTime + 0.01);

    if (isLiveContext) {
      const voiceEntry: ActiveSampleVoice = {
        trackIndex,
        chokeGroup: config.chokeGroup,
        source,
        ampGain,
        startedAtCtxTime: when,
        endCtxTime: stopAtTime,
        offsetStartSec: playStartSec,
        offsetSpanSec: playSpanSec,
        bufferDurationSec: bufDur,
        reverse: useReverse,
        looping: isLoopMode,
      };
      this.activeVoices.add(voiceEntry);
      source.onended = () => {
        this.activeVoices.delete(voiceEntry);
        try {
          source.disconnect();
          filter.disconnect();
          ampGain.disconnect();
          if (panner) panner.disconnect();
          for (const lfo of spawnedLfos) lfo.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };
    }
  }

  /**
   * Immediately silences all active sample voices across all tracks (`!PANIC`).
   */
  public panic(audioCtx?: BaseAudioContext | null): void {
    const now = audioCtx ? audioCtx.currentTime : 0;
    for (const v of Array.from(this.activeVoices)) {
      try {
        if (audioCtx) {
          v.ampGain.gain.cancelScheduledValues(now);
          v.ampGain.gain.setValueAtTime(0.0001, now);
        }
        v.source.stop();
      } catch {
        // Ignore
      }
    }
    this.activeVoices.clear();
  }

  public dispose(audioCtx?: BaseAudioContext | null): void {
    this.panic(audioCtx);
    this.reversedBufferCache.clear();
  }
}
