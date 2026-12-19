/**
 * src/instruments/groovebox/audio/synthModules/ProSynthModule.ts
 *
 * Standard built-in Groovebox synth engine wrapped as a pluggable SynthModule.
 * - Kick synthesis on Track 0 + Full Multi-Oscillator/FM/Sub/Noise synthesis on Tracks 1..7.
 * - True 24dB/oct cascaded 4-pole filter (`lp24`), pre-filter voice saturation (`filter.drive`),
 *   and dual-sawtooth phase-offset Pulse Width Modulation (`pwm`).
 * - Complete 8-Slot Modulation Matrix routing Dual LFOs (tempo-synced or free Hz, free-running
 *   song-clock phase or note-retriggered, fade-in, all 5 waveforms including Sample & Hold),
 *   Filter Env, Mod Env (with delay & loop), 16-Step Mod Sequencer, OSC2 FM, Velocity, KeyTrack,
 *   Voice Random, Kaoss X/Y, and Macros across all voice & bus destinations.
 */

import { createTrackDefaultSynth } from '../../presets/factoryPresets';
import type {
  LfoWave,
  ModMatrixSlot,
  ModMatrixSource,
  ProSynthConfig,
  Subdivision,
} from '../../types';
import type { SynthModule, SynthVoiceContext } from './types';

const VOICE_DRIVE_CACHE = new Map<number, Float32Array<ArrayBuffer>>();
const LFO_WAVE_BUFFER_CACHE = new WeakMap<
  BaseAudioContext,
  Map<string, AudioBuffer>
>();
const PWM_INVERT_CURVE = new Float32Array([-1, 1]);

function getVoiceDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const bucket = Math.round(Math.max(0, Math.min(1.5, amount)) * 60);
  const cached = VOICE_DRIVE_CACHE.get(bucket);
  if (cached) return cached;

  const n = 513;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1 + (bucket / 60) * 14;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  VOICE_DRIVE_CACHE.set(bucket, curve);
  return curve;
}

function getModCurveShaper(
  curveType: ModMatrixSlot['curve']
): Float32Array<ArrayBuffer> | null {
  if (curveType === 'linear') return null;
  const key =
    curveType === 'exponential' ? -101 : curveType === 's-curve' ? -102 : -103;
  const cached = VOICE_DRIVE_CACHE.get(key);
  if (cached) return cached;

  const n = 257;
  const arr = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    arr[i] = applyScalarModCurve(x, curveType);
  }
  VOICE_DRIVE_CACHE.set(key, arr);
  return arr;
}

function applyScalarModCurve(
  raw: number,
  curve: ModMatrixSlot['curve']
): number {
  if (curve === 'exponential') {
    return Math.sign(raw) * Math.pow(Math.abs(raw), 2);
  }
  if (curve === 's-curve') {
    return Math.tanh(raw * 2.2) / Math.tanh(2.2);
  }
  if (curve === 'stepped') {
    return Math.round(raw * 4) / 4;
  }
  return raw;
}

function subdivisionToHz(div: Subdivision, bpm: number): number {
  const beatsPerSec = Math.max(40, bpm) / 60;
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

/**
 * Builds (and caches per AudioContext) a 1-second normalized cycle `AudioBuffer`
 * (`sampleRate` frames = 1.0s period at `playbackRate = 1.0`) for any LFO waveform.
 * Playing this buffer looped with `playbackRate = hz` gives:
 * - Sample-accurate phase offset (`start(startTime, phaseNorm * 1.0)`) for free-running vs retriggered LFOs!
 * - True audio-rate stepped Sample & Hold (`sample-hold`) modulation!
 * - Direct audio-rate FM of LFO speed via `source.playbackRate`!
 */
function getLfoCycleBuffer(ctx: BaseAudioContext, wave: LfoWave): AudioBuffer {
  let ctxMap = LFO_WAVE_BUFFER_CACHE.get(ctx);
  if (!ctxMap) {
    ctxMap = new Map();
    LFO_WAVE_BUFFER_CACHE.set(ctx, ctxMap);
  }
  const existing = ctxMap.get(wave);
  if (existing) return existing;

  const sr = ctx.sampleRate;
  // For sample-hold, create an 8-second deterministic stepped random sequence (8 steps @ 1Hz)
  if (wave === 'sample-hold') {
    const stepsCount = 16;
    const totalFrames = sr * stepsCount;
    const buf = ctx.createBuffer(1, totalFrames, sr);
    const data = buf.getChannelData(0);
    let seed = 1337;
    for (let st = 0; st < stepsCount; st++) {
      seed = (seed * 16807) % 2147483647;
      const val = ((seed / 2147483647) * 2 - 1) * 0.98;
      const startIdx = st * sr;
      const endIdx = startIdx + sr;
      data.fill(val, startIdx, endIdx);
    }
    ctxMap.set(wave, buf);
    return buf;
  }

  const buf = ctx.createBuffer(1, sr, sr);
  const data = buf.getChannelData(0);
  for (let i = 0; i < sr; i++) {
    const p = i / sr;
    if (wave === 'sine') {
      data[i] = Math.sin(p * Math.PI * 2);
    } else if (wave === 'triangle') {
      data[i] = p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
    } else if (wave === 'saw') {
      data[i] = 1 - 2 * p; // Classic downward/upward bipolar saw LFO
    } else {
      data[i] = p < 0.5 ? 1 : -1;
    }
  }
  ctxMap.set(wave, buf);
  return buf;
}

export const ProSynthModule: SynthModule<ProSynthConfig> = {
  id: 'pro-synth',
  name: 'ProSynth Studio',
  shortName: 'PRO SYNTH',
  badgeColor: '#38BDF8',
  description:
    'Dual-oscillator + FM + dual sub + noise subtractive synthesizer with 3 envelopes and mod matrix.',
  createDefaultParams: (trackIndex) => createTrackDefaultSynth(trackIndex),
  automatableParams: [
    { key: 'cutoff', label: 'Filter Cutoff', min: 20, max: 18000, defaultValue: 2200, unit: 'Hz' },
    { key: 'resonance', label: 'Resonance', min: 0.5, max: 18, defaultValue: 2.0, unit: 'Q' },
    { key: 'fmDirt', label: 'FM Depth', min: 0, max: 1, defaultValue: 0 },
    { key: 'ampDecay', label: 'Amp Decay', min: 0.03, max: 2.5, defaultValue: 0.35, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, synth: ProSynthConfig): void {
    const {
      ctx,
      destination,
      reverbSendDest,
      delaySendDest,
      kaossCoords,
      track: trk,
      trackIndex,
      project,
      noteEvent,
      startTime,
      gateDurationSec,
      velocity: vel,
      cutoff,
      resonance,
      fmDepth,
      ampDecay,
      baseFreq,
      slopCents,
      transAtk,
      transSus,
      isTied,
      noiseBuffers,
      prevMonophonicFreq,
      setLastMonophonicFreq,
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    // Collect active modulation matrix slots (skipping disabled or 0-depth slots)
    const activeModSlots = (synth.modMatrix ?? []).filter(
      (slot) => slot.enabled && Math.abs(slot.depth) >= 0.005
    );

    // Evaluate static per-voice scalar sources (`velocity`, `keyTrack`, `voiceRandom`, `kaossX`, `kaossY`, `macro1`, `macro2`)
    const voiceRand = Math.random() * 2 - 1;
    const keyTrackBipolar = Math.max(-1, Math.min(1, (noteEvent.midiNote - 60) / 24));
    const kaossXBipolar = kaossCoords ? kaossCoords.x * 2 - 1 : 0;
    const kaossYBipolar = kaossCoords ? kaossCoords.y * 2 - 1 : 0;
    const macro1Bipolar = ((project.macros?.[0]?.value ?? 0.5) - 0.5) * 2;
    const macro2Bipolar = ((project.macros?.[1]?.value ?? 0.5) - 0.5) * 2;

    const isDynamicSource = (src: ModMatrixSource): boolean =>
      src === 'lfo1' ||
      src === 'lfo2' ||
      src === 'filterEnv' ||
      src === 'modEnv' ||
      src === 'modSeq' ||
      src === 'osc2Fm';

    const evalStaticSource = (src: ModMatrixSource): number => {
      switch (src) {
        case 'velocity':
          return vel;
        case 'keyTrack':
          return keyTrackBipolar;
        case 'voiceRandom':
          return voiceRand;
        case 'kaossX':
          return kaossXBipolar;
        case 'kaossY':
          return kaossYBipolar;
        case 'macro1':
          return macro1Bipolar;
        case 'macro2':
          return macro2Bipolar;
        default:
          return 0;
      }
    };

    // Accumulate static per-note modulation offsets
    let staticCutoffOctaves = 0;
    let staticResonanceAdd = 0;
    let staticDriveAdd = 0;
    let staticOsc1Cents = 0;
    let staticOsc2Cents = 0;
    let staticPwmAdd = 0;
    let staticFmAdd = 0;
    let staticOsc1LvlAdd = 0;
    let staticOsc2LvlAdd = 0;
    let staticSub1LvlAdd = 0;
    let staticSub2LvlAdd = 0;
    let staticNoiseLvlAdd = 0;
    let staticPanAdd = 0;
    let staticStereoWidthAdd = 0;
    let staticUnisonDetuneAdd = 0;
    let staticGlideMsAdd = 0;
    let staticAmpAttackAdd = 0;
    let staticAmpDecayAdd = 0;
    let staticFilterEnvAmtAdd = 0;
    let staticLfo1RateOct = 0;
    let staticLfo2RateOct = 0;
    let staticRevSendAdd = 0;
    let staticDlySendAdd = 0;

    for (const slot of activeModSlots) {
      if (isDynamicSource(slot.source)) continue;
      const val = applyScalarModCurve(evalStaticSource(slot.source), slot.curve) * slot.depth;
      switch (slot.destination) {
        case 'cutoff':
          staticCutoffOctaves += val * 3.5;
          break;
        case 'resonance':
          staticResonanceAdd += val * 12;
          break;
        case 'drive':
          staticDriveAdd += val * 0.85;
          break;
        case 'osc1Pitch':
          staticOsc1Cents += val * 1200;
          break;
        case 'osc2Pitch':
          staticOsc2Cents += val * 1200;
          break;
        case 'pwm':
          staticPwmAdd += val * 0.4;
          break;
        case 'fmCrossMod':
          staticFmAdd += val * 0.85;
          break;
        case 'osc1Level':
          staticOsc1LvlAdd += val * 0.85;
          break;
        case 'osc2Level':
          staticOsc2LvlAdd += val * 0.85;
          break;
        case 'sub1Level':
          staticSub1LvlAdd += val * 0.85;
          break;
        case 'sub2Level':
          staticSub2LvlAdd += val * 0.85;
          break;
        case 'noiseLevel':
          staticNoiseLvlAdd += val * 0.85;
          break;
        case 'pan':
          staticPanAdd += val;
          break;
        case 'stereoWidth':
          staticStereoWidthAdd += val * 0.8;
          break;
        case 'unisonDetune':
          staticUnisonDetuneAdd += val * 45;
          break;
        case 'glideTime':
          staticGlideMsAdd += val * 350;
          break;
        case 'ampAttack':
          staticAmpAttackAdd += val * 0.35;
          break;
        case 'ampDecay':
          staticAmpDecayAdd += val * 0.9;
          break;
        case 'filterEnvAmt':
          staticFilterEnvAmtAdd += val * 0.85;
          break;
        case 'lfo1Rate':
          staticLfo1RateOct += val * 2.5;
          break;
        case 'lfo2Rate':
          staticLfo2RateOct += val * 2.5;
          break;
        case 'reverbSend':
          staticRevSendAdd += val * 0.75;
          break;
        case 'delaySend':
          staticDlySendAdd += val * 0.75;
          break;
      }
    }

    // Specialized Kick synthesis (Track 0)
    if (trackIndex === 0) {
      const kickOsc = ctx.createOscillator();
      const clickOsc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const vca = ctx.createGain();
      const cleanupNodes: AudioNode[] = [kickOsc, clickOsc, filter, vca];
      const extraSources: AudioScheduledSourceNode[] = [];
      registerGain(vca);
      registerOsc(kickOsc);

      const effKickFreq = baseFreq * Math.pow(2, staticOsc1Cents / 1200);
      const effKickDecay = Math.max(0.08, ampDecay + staticAmpDecayAdd);
      const effKickFm = Math.max(0, Math.min(1.5, fmDepth + staticFmAdd));
      const effKickCutoff = Math.max(
        90,
        Math.min(18000, cutoff * 4 * Math.pow(2, staticCutoffOctaves))
      );

      kickOsc.type = 'sine';
      const punchMult = 1 + Math.max(0.2, synth.beginnerMacros.pitchEnv) * 3.2;
      kickOsc.frequency.setValueAtTime(effKickFreq * punchMult, startTime);
      kickOsc.frequency.exponentialRampToValueAtTime(
        Math.max(32, effKickFreq),
        startTime + 0.055
      );
      kickOsc.frequency.exponentialRampToValueAtTime(
        Math.max(28, effKickFreq * 0.78),
        startTime + Math.max(0.12, effKickDecay)
      );

      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(effKickFreq * 5, startTime);
      clickOsc.frequency.exponentialRampToValueAtTime(60, startTime + 0.02);
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.35 * effKickFm, startTime);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.025);
      cleanupNodes.push(clickGain);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(effKickCutoff, startTime);
      filter.Q.setValueAtTime(
        Math.max(0.5, Math.min(18, resonance + staticResonanceAdd)),
        startTime
      );

      const totalDur = isTied
        ? Math.max(gateDurationSec, effKickDecay)
        : Math.max(0.1, effKickDecay);
      const stopAt = startTime + totalDur + 0.06;

      // Support LFO1 / LFO2 pitch & cutoff modulation on Kick if enabled in Mod Matrix
      const kickDynamicSlots = activeModSlots.filter((s) =>
        (s.source === 'lfo1' || s.source === 'lfo2') &&
        (s.destination === 'cutoff' || s.destination === 'osc1Pitch')
      );
      for (const slot of kickDynamicSlots) {
        const lfoCfg = slot.source === 'lfo1' ? synth.lfo1 : synth.lfo2;
        const hz = Math.max(
          0.05,
          Math.min(
            40,
            lfoCfg.sync
              ? subdivisionToHz(lfoCfg.rateDiv, project.bpm)
              : lfoCfg.rateHz
          )
        );
        const lfoSrc = ctx.createBufferSource();
        lfoSrc.buffer = getLfoCycleBuffer(ctx, lfoCfg.wave);
        lfoSrc.loop = true;
        lfoSrc.playbackRate.setValueAtTime(hz, startTime);
        const phaseSec = lfoCfg.retrigger ? 0 : (startTime * hz) % 1;
        const modGain = ctx.createGain();
        if (slot.destination === 'cutoff') {
          modGain.gain.setValueAtTime(slot.depth * 3600, startTime);
          lfoSrc.connect(modGain);
          modGain.connect(filter.detune);
        } else {
          modGain.gain.setValueAtTime(slot.depth * 1200, startTime);
          lfoSrc.connect(modGain);
          modGain.connect(kickOsc.detune);
        }
        lfoSrc.start(startTime, phaseSec);
        lfoSrc.stop(stopAt);
        extraSources.push(lfoSrc);
        cleanupNodes.push(lfoSrc, modGain);
      }

      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(0.82 * vel, startTime + 0.003);
      if (isTied) {
        const holdEnd = startTime + Math.max(0.04, gateDurationSec * 0.88);
        vca.gain.exponentialRampToValueAtTime(
          0.62 * vel,
          startTime + Math.min(0.08, gateDurationSec * 0.3)
        );
        vca.gain.setValueAtTime(0.62 * vel, holdEnd);
        vca.gain.exponentialRampToValueAtTime(0.0001, startTime + totalDur + 0.04);
      } else {
        vca.gain.exponentialRampToValueAtTime(0.0001, startTime + totalDur);
      }

      kickOsc.connect(filter);
      clickOsc.connect(clickGain);
      clickGain.connect(filter);
      filter.connect(vca);
      vca.connect(destination);

      kickOsc.start(startTime);
      clickOsc.start(startTime);
      kickOsc.stop(stopAt);
      clickOsc.stop(startTime + 0.03);
      kickOsc.onended = () => {
        unregisterGain(vca);
        unregisterOsc(kickOsc);
        for (const s of extraSources) {
          try {
            s.disconnect();
          } catch {
            // Ignore
          }
        }
        for (const n of cleanupNodes) {
          try {
            n.disconnect();
          } catch {
            // Ignore
          }
        }
      };
      return;
    }

    // ========================================================================
    // Full Multi-Oscillator + Sub + Noise + 8-Slot Mod Matrix Voice (Tracks 1..7)
    // ========================================================================
    const cleanupNodes: AudioNode[] = [];
    const activeSourceNodes: AudioScheduledSourceNode[] = [];

    const effCutoff = Math.min(
      18500,
      Math.max(30, cutoff * Math.pow(2, staticCutoffOctaves))
    );
    const effResonance = Math.min(19, Math.max(0.5, resonance + staticResonanceAdd));
    const effFilterEnvDepth = Math.max(
      -1,
      Math.min(1, synth.filter.envDepth + staticFilterEnvAmtAdd)
    );
    const effDrive = Math.max(0, Math.min(1.2, (synth.filter.drive ?? 0) + staticDriveAdd));

    const biquadType: BiquadFilterType =
      synth.filter.type === 'hp12'
        ? 'highpass'
        : synth.filter.type === 'bp12'
          ? 'bandpass'
          : synth.filter.type === 'notch'
            ? 'notch'
            : 'lowpass';
    const isLp24 = synth.filter.type === 'lp24';

    const filter1 = ctx.createBiquadFilter();
    filter1.type = biquadType;
    cleanupNodes.push(filter1);

    const filter2 = isLp24 ? ctx.createBiquadFilter() : null;
    if (filter2) {
      filter2.type = 'lowpass';
      cleanupNodes.push(filter2);
    }

    const keyCutoffMult = Math.pow(
      2,
      ((noteEvent.midiNote - 60) / 12) * (synth.filter.keyTrack ?? 0)
    );
    const baseKeyCutoff = Math.min(18500, Math.max(30, effCutoff * keyCutoffMult));

    const velCutoffBoost =
      vel * (synth.filter.velocityTimbre || 0.4) * 2600;
    const envTargetCutoff = Math.min(
      18500,
      Math.max(
        35,
        baseKeyCutoff + velCutoffBoost + effFilterEnvDepth * 4800
      )
    );

    const vca = ctx.createGain();
    registerGain(vca);
    cleanupNodes.push(vca);

    const attackSec = Math.max(
      0.002,
      (synth.ampEnv.attack + staticAmpAttackAdd) * Math.max(0.25, 1 - transAtk * 0.65)
    );
    const decaySec = Math.max(
      0.03,
      (ampDecay + staticAmpDecayAdd) * Math.max(0.4, 1 + transSus * 0.65)
    );
    const sustainLvl = isTied
      ? Math.max(0.72, synth.ampEnv.sustain)
      : trk.isDrum
        ? 0.0001
        : Math.max(0.001, synth.ampEnv.sustain);
    const releaseSec = Math.max(0.03, synth.ampEnv.release);

    const isHatTrack = trackIndex === 2;
    const isPercTrack = trackIndex === 3;
    const baseTrackGain = isHatTrack
      ? 0.36
      : isPercTrack
        ? 0.40
        : trk.isDrum
          ? 0.46
          : trackIndex === 6
            ? 0.15
            : 0.21;
    const peakGain =
      baseTrackGain *
      vel *
      (1 + Math.max(0, transAtk) * 0.35);
    const noteOffTime =
      trk.isDrum && !isTied
        ? startTime + attackSec + decaySec
        : startTime + Math.max(gateDurationSec, attackSec + 0.02);
    const stopTime = noteOffTime + releaseSec + 0.04;

    const scheduleFilterEnvelope = (flt: BiquadFilterNode, qVal: number) => {
      flt.frequency.setValueAtTime(baseKeyCutoff, startTime);
      flt.frequency.linearRampToValueAtTime(
        envTargetCutoff,
        startTime + Math.max(0.003, synth.filterEnv.attack)
      );
      if (isTied) {
        const heldCutoff = Math.min(
          18500,
          Math.max(
            35,
            baseKeyCutoff + (envTargetCutoff - baseKeyCutoff) * Math.max(0.2, synth.filterEnv.sustain || 0.65)
          )
        );
        flt.frequency.exponentialRampToValueAtTime(
          Math.max(40, heldCutoff),
          startTime + Math.max(0.02, synth.filterEnv.attack + synth.filterEnv.decay)
        );
        flt.frequency.setValueAtTime(Math.max(40, heldCutoff), noteOffTime);
        flt.frequency.exponentialRampToValueAtTime(
          Math.max(40, baseKeyCutoff),
          stopTime
        );
      } else {
        flt.frequency.exponentialRampToValueAtTime(
          Math.max(40, baseKeyCutoff),
          startTime + Math.max(0.02, synth.filterEnv.attack + synth.filterEnv.decay)
        );
      }
      flt.Q.setValueAtTime(qVal, startTime);
    };

    if (filter2) {
      // Split Q across the two 12dB poles so 24dB resonance sings warmly without runaway self-clipping
      const perStageQ = Math.max(0.5, Math.sqrt(effResonance) * 1.35);
      scheduleFilterEnvelope(filter1, perStageQ);
      scheduleFilterEnvelope(filter2, perStageQ * 0.85);
    } else {
      scheduleFilterEnvelope(filter1, effResonance);
    }

    // Optional pre-filter voice drive stage (engages when filter.drive > 0 or Mod Matrix targets 'drive')
    const hasDynamicDriveMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'drive'
    );
    const voiceInputBus = ctx.createGain();
    cleanupNodes.push(voiceInputBus);
    let voiceDriveInGain: GainNode | null = null;

    if (effDrive > 0.02 || hasDynamicDriveMod) {
      voiceDriveInGain = ctx.createGain();
      voiceDriveInGain.gain.setValueAtTime(1 + effDrive * 1.8, startTime);
      const voiceShaper = ctx.createWaveShaper();
      voiceShaper.curve = getVoiceDriveCurve(Math.max(0.15, effDrive));
      voiceInputBus.connect(voiceDriveInGain);
      voiceDriveInGain.connect(voiceShaper);
      voiceShaper.connect(filter1);
      cleanupNodes.push(voiceDriveInGain, voiceShaper);
    } else {
      voiceInputBus.connect(filter1);
    }

    if (filter2) {
      filter1.connect(filter2);
      filter2.connect(vca);
    } else {
      filter1.connect(vca);
    }

    // Optional per-voice StereoPannerNode (when pan is modulated or unison stereo spread is active)
    const hasDynamicPanMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'pan'
    );
    const voicePanner =
      Math.abs(staticPanAdd) > 0.01 || hasDynamicPanMod
        ? ctx.createStereoPanner()
        : null;
    if (voicePanner) {
      voicePanner.pan.setValueAtTime(
        Math.max(-1, Math.min(1, staticPanAdd)),
        startTime
      );
      vca.connect(voicePanner);
      voicePanner.connect(destination);
      cleanupNodes.push(voicePanner);
    } else {
      vca.connect(destination);
    }

    const postVoiceOut: AudioNode = voicePanner ?? vca;

    // Optional per-voice Reverb / Delay mod matrix auxiliary sends
    let voiceRevSendGain: GainNode | null = null;
    let voiceDlySendGain: GainNode | null = null;
    const hasDynamicRevMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'reverbSend'
    );
    const hasDynamicDlyMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'delaySend'
    );
    if (reverbSendDest && (Math.abs(staticRevSendAdd) > 0.01 || hasDynamicRevMod)) {
      voiceRevSendGain = ctx.createGain();
      voiceRevSendGain.gain.setValueAtTime(Math.max(0, staticRevSendAdd), startTime);
      postVoiceOut.connect(voiceRevSendGain);
      voiceRevSendGain.connect(reverbSendDest);
      cleanupNodes.push(voiceRevSendGain);
    }
    if (delaySendDest && (Math.abs(staticDlySendAdd) > 0.01 || hasDynamicDlyMod)) {
      voiceDlySendGain = ctx.createGain();
      voiceDlySendGain.gain.setValueAtTime(Math.max(0, staticDlySendAdd), startTime);
      postVoiceOut.connect(voiceDlySendGain);
      voiceDlySendGain.connect(delaySendDest);
      cleanupNodes.push(voiceDlySendGain);
    }

    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    if (trk.isDrum && !isTied) {
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime);
    } else {
      const decEnd = Math.min(noteOffTime, startTime + attackSec + decaySec);
      vca.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, peakGain * sustainLvl),
        decEnd
      );
      vca.gain.setValueAtTime(
        Math.max(0.0001, peakGain * sustainLvl),
        noteOffTime
      );
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec);
    }

    // Portamento / Glide calculation
    const prevFreq = prevMonophonicFreq || baseFreq;
    setLastMonophonicFreq(baseFreq);
    const effGlideMs = Math.max(0, synth.voice.glideTime + staticGlideMsAdd);
    const glideSec =
      effGlideMs > 0 &&
      (noteEvent.glide || synth.voice.glideTrigger === 'always')
        ? effGlideMs / 1000
        : 0;

    const effOsc1Level = Math.max(0, Math.min(1.4, synth.osc1.level + staticOsc1LvlAdd));
    const effOsc2Level = Math.max(0, Math.min(1.4, synth.osc2.level + staticOsc2LvlAdd));
    const effSub1Level = Math.max(0, Math.min(1.4, synth.sub1.level + staticSub1LvlAdd));
    const effSub2Level = Math.max(0, Math.min(1.4, synth.sub2.level + staticSub2LvlAdd));
    const effNoiseLevel = Math.max(0, Math.min(1.4, synth.noise.level + staticNoiseLvlAdd));
    const effFmDepth = Math.max(0, Math.min(1.5, fmDepth + staticFmAdd));
    const effUnisonDetune = Math.max(0, synth.voice.unisonDetune + staticUnisonDetuneAdd);
    const effStereoSpread = Math.max(0, Math.min(1, (synth.voice.unisonSpread ?? 0.35) + staticStereoWidthAdd));
    const effPwmWidth = Math.max(0.08, Math.min(0.92, (synth.osc1.pwm ?? 0.5) + staticPwmAdd));

    const hasDynamicPwmMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'pwm'
    );
    const hasDynamicOsc1LvlMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'osc1Level'
    );
    const hasDynamicOsc2LvlMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'osc2Level'
    );
    const hasDynamicSub1LvlMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'sub1Level'
    );
    const hasDynamicSub2LvlMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'sub2Level'
    );
    const hasDynamicNoiseLvlMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'noiseLevel'
    );
    const hasDynamicFmMod = activeModSlots.some(
      (s) => isDynamicSource(s.source) && s.destination === 'fmCrossMod'
    );
    const needsOsc2ForModSource = activeModSlots.some(
      (s) => s.source === 'osc2Fm'
    );

    const osc1PitchTargets: AudioParam[] = [];
    const osc2PitchTargets: AudioParam[] = [];
    const osc1GainTargets: AudioParam[] = [];
    const osc2GainTargets: AudioParam[] = [];
    const pwmDelayTargets: { param: AudioParam; periodSec: number }[] = [];
    const fmGainTargets: { param: AudioParam; baseHz: number }[] = [];
    let primaryOsc2Node: OscillatorNode | null = null;

    // OSC 1 (with optional Unison / SuperSaw stack & true dual-saw PWM)
    if (effOsc1Level > 0.005 || hasDynamicOsc1LvlMod) {
      const unisonCount =
        synth.osc1.wave === 'supersaw' || synth.voice.mode === 'unison'
          ? Math.min(3, Math.max(2, synth.voice.unisonVoices))
          : 1;

      const useTruePwm =
        synth.osc1.wave === 'pwm' ||
        (synth.osc1.wave === 'square' && (hasDynamicPwmMod || Math.abs(staticPwmAdd) > 0.02));

      for (let u = 0; u < unisonCount; u++) {
        const osc1 = ctx.createOscillator();
        const osc1Gain = ctx.createGain();
        cleanupNodes.push(osc1, osc1Gain);

        osc1.type = useTruePwm
          ? 'sawtooth'
          : synth.osc1.wave === 'supersaw'
            ? 'sawtooth'
            : synth.osc1.wave === 'pwm'
              ? 'square'
              : synth.osc1.wave;

        const osc1Freq = Math.max(
          20,
          baseFreq * Math.pow(2, synth.osc1.coarse / 12)
        );
        if (glideSec > 0) {
          osc1.frequency.setValueAtTime(prevFreq, startTime);
          osc1.frequency.exponentialRampToValueAtTime(
            osc1Freq,
            startTime + glideSec
          );
        } else {
          osc1.frequency.setValueAtTime(osc1Freq, startTime);
        }

        const spreadNorm =
          unisonCount > 1 ? (u - (unisonCount - 1) / 2) : 0;
        const spreadDetune = spreadNorm * effUnisonDetune;
        osc1.detune.setValueAtTime(
          synth.osc1.fine + spreadDetune + slopCents + staticOsc1Cents,
          startTime
        );
        osc1PitchTargets.push(osc1.detune);

        const baseUnisonGain = effOsc1Level / Math.sqrt(unisonCount);
        osc1Gain.gain.setValueAtTime(baseUnisonGain, startTime);
        osc1GainTargets.push(osc1Gain.gain);

        let unisonDest: AudioNode = voiceInputBus;
        if (unisonCount > 1 && effStereoSpread > 0.05) {
          const uPan = ctx.createStereoPanner();
          uPan.pan.setValueAtTime(
            Math.max(-1, Math.min(1, spreadNorm * effStereoSpread * 1.4)),
            startTime
          );
          osc1Gain.connect(uPan);
          uPan.connect(voiceInputBus);
          cleanupNodes.push(uPan);
          unisonDest = osc1Gain;
        } else {
          osc1Gain.connect(voiceInputBus);
          unisonDest = osc1Gain;
        }

        if (useTruePwm) {
          // Analog comparator PWM: Sawtooth A + Delayed Inverted Sawtooth B
          const osc1PwmB = ctx.createOscillator();
          osc1PwmB.type = 'sawtooth';
          if (glideSec > 0) {
            osc1PwmB.frequency.setValueAtTime(prevFreq, startTime);
            osc1PwmB.frequency.exponentialRampToValueAtTime(
              osc1Freq,
              startTime + glideSec
            );
          } else {
            osc1PwmB.frequency.setValueAtTime(osc1Freq, startTime);
          }
          osc1PwmB.detune.setValueAtTime(
            synth.osc1.fine + spreadDetune + slopCents + staticOsc1Cents,
            startTime
          );
          osc1PitchTargets.push(osc1PwmB.detune);

          const invShaper = ctx.createWaveShaper();
          invShaper.curve = PWM_INVERT_CURVE;
          const periodSec = 1 / osc1Freq;
          const pwmDelay = ctx.createDelay(0.1);
          pwmDelay.delayTime.setValueAtTime(
            Math.min(0.08, periodSec * effPwmWidth),
            startTime
          );
          pwmDelayTargets.push({ param: pwmDelay.delayTime, periodSec });

          const pwmTrim = ctx.createGain();
          pwmTrim.gain.setValueAtTime(0.55, startTime);

          osc1.connect(pwmTrim);
          osc1PwmB.connect(invShaper);
          invShaper.connect(pwmDelay);
          pwmDelay.connect(pwmTrim);
          pwmTrim.connect(unisonDest);

          osc1PwmB.start(startTime);
          osc1PwmB.stop(stopTime);
          registerOsc(osc1PwmB);
          activeSourceNodes.push(osc1PwmB);
          cleanupNodes.push(osc1PwmB, invShaper, pwmDelay, pwmTrim);
        } else {
          osc1.connect(unisonDest);
        }

        osc1.start(startTime);
        osc1.stop(stopTime);
        registerOsc(osc1);
        activeSourceNodes.push(osc1);

        // OSC 2 (Secondary + FM Modulator onto OSC 1 when u === 0)
        if (
          u === 0 &&
          (effOsc2Level > 0.005 ||
            hasDynamicOsc2LvlMod ||
            effFmDepth > 0.005 ||
            hasDynamicFmMod ||
            needsOsc2ForModSource)
        ) {
          const osc2 = ctx.createOscillator();
          primaryOsc2Node = osc2;
          cleanupNodes.push(osc2);
          osc2.type =
            synth.osc2.wave === 'supersaw' || synth.osc2.wave === 'pwm'
              ? 'sawtooth'
              : synth.osc2.wave;
          const osc2Freq = Math.max(
            20,
            baseFreq * Math.pow(2, synth.osc2.coarse / 12)
          );
          osc2.frequency.setValueAtTime(osc2Freq, startTime);
          osc2.detune.setValueAtTime(synth.osc2.fine + staticOsc2Cents, startTime);
          osc2PitchTargets.push(osc2.detune);

          if (effFmDepth > 0.005 || hasDynamicFmMod) {
            const fmGain = ctx.createGain();
            fmGain.gain.setValueAtTime(effFmDepth * baseFreq * 2.5, startTime);
            osc2.connect(fmGain);
            fmGain.connect(osc1.frequency);
            fmGainTargets.push({ param: fmGain.gain, baseHz: baseFreq });
            cleanupNodes.push(fmGain);
          }

          if (effOsc2Level > 0.005 || hasDynamicOsc2LvlMod) {
            const osc2Gain = ctx.createGain();
            osc2Gain.gain.setValueAtTime(effOsc2Level * 0.7, startTime);
            osc2.connect(osc2Gain);
            osc2Gain.connect(voiceInputBus);
            osc2GainTargets.push(osc2Gain.gain);
            cleanupNodes.push(osc2Gain);
          }

          osc2.start(startTime);
          osc2.stop(stopTime);
          registerOsc(osc2);
          activeSourceNodes.push(osc2);
        }
      }
    }

    // SUB 1 (-12 semitones)
    let sub1GainNode: GainNode | null = null;
    if (effSub1Level > 0.005 || hasDynamicSub1LvlMod) {
      const sub1 = ctx.createOscillator();
      sub1GainNode = ctx.createGain();
      sub1.type = synth.sub1.wave;
      sub1.frequency.setValueAtTime(baseFreq * 0.5, startTime);
      sub1.detune.setValueAtTime(staticOsc1Cents, startTime);
      osc1PitchTargets.push(sub1.detune);
      sub1GainNode.gain.setValueAtTime(effSub1Level * 0.65, startTime);
      sub1.connect(sub1GainNode);
      sub1GainNode.connect(voiceInputBus);
      sub1.start(startTime);
      sub1.stop(stopTime);
      registerOsc(sub1);
      activeSourceNodes.push(sub1);
      cleanupNodes.push(sub1, sub1GainNode);
    }

    // SUB 2 (-24, -12, or +7 semitones)
    let sub2GainNode: GainNode | null = null;
    if (effSub2Level > 0.005 || hasDynamicSub2LvlMod) {
      const sub2 = ctx.createOscillator();
      sub2GainNode = ctx.createGain();
      sub2.type = synth.sub2.wave;
      const ratio = Math.pow(2, synth.sub2.semitoneOffset / 12);
      sub2.frequency.setValueAtTime(baseFreq * ratio, startTime);
      sub2.detune.setValueAtTime(staticOsc1Cents, startTime);
      osc1PitchTargets.push(sub2.detune);
      sub2GainNode.gain.setValueAtTime(effSub2Level * 0.5, startTime);
      sub2.connect(sub2GainNode);
      sub2GainNode.connect(voiceInputBus);
      sub2.start(startTime);
      sub2.stop(stopTime);
      registerOsc(sub2);
      activeSourceNodes.push(sub2);
      cleanupNodes.push(sub2, sub2GainNode);
    }

    // NOISE GENERATOR (White / Pink / Metallic)
    let noiseGainNode: GainNode | null = null;
    if ((effNoiseLevel > 0.005 || hasDynamicNoiseLvlMod) && noiseBuffers) {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffers[synth.noise.type];
      noiseSrc.loop = true;
      noiseGainNode = ctx.createGain();
      const noiseScale = isHatTrack
        ? 0.78
        : isPercTrack
          ? 0.82
          : trk.isDrum
            ? 0.88
            : 0.75;
      noiseGainNode.gain.setValueAtTime(effNoiseLevel * noiseScale, startTime);
      noiseSrc.connect(noiseGainNode);
      noiseGainNode.connect(voiceInputBus);
      noiseSrc.start(startTime);
      noiseSrc.stop(stopTime);
      activeSourceNodes.push(noiseSrc);
      cleanupNodes.push(noiseSrc, noiseGainNode);
    }

    // ========================================================================
    // Dynamic Audio-Rate Mod Matrix Sources (`lfo1`, `lfo2`, `filterEnv`, `modEnv`, `modSeq`, `osc2Fm`)
    // ========================================================================
    const dynamicSlots = activeModSlots.filter((s) => isDynamicSource(s.source));
    if (dynamicSlots.length > 0) {
      const sourceNodes = new Map<ModMatrixSource, AudioNode>();
      let lfo1PlaybackRateParam: AudioParam | null = null;
      let lfo2PlaybackRateParam: AudioParam | null = null;
      let lfo1BaseHz = 1;
      let lfo2BaseHz = 1;

      const buildLfoSource = (
        lfoCfg: ProSynthConfig['lfo1'],
        rateOctShift: number,
        which: 'lfo1' | 'lfo2'
      ): AudioNode => {
        const rawHz = lfoCfg.sync
          ? subdivisionToHz(lfoCfg.rateDiv, project.bpm)
          : lfoCfg.rateHz;
        const hz = Math.max(
          0.05,
          Math.min(48, rawHz * Math.pow(2, rateOctShift))
        );
        const src = ctx.createBufferSource();
        src.buffer = getLfoCycleBuffer(ctx, lfoCfg.wave);
        src.loop = true;
        src.playbackRate.setValueAtTime(hz, startTime);

        if (which === 'lfo1') {
          lfo1PlaybackRateParam = src.playbackRate;
          lfo1BaseHz = hz;
        } else {
          lfo2PlaybackRateParam = src.playbackRate;
          lfo2BaseHz = hz;
        }

        const bufDur = src.buffer.duration; // 1.0s (or 16.0s for sample-hold)
        const phaseOffsetSec = lfoCfg.retrigger
          ? 0
          : (startTime * hz) % bufDur;

        src.start(startTime, phaseOffsetSec);
        src.stop(stopTime);
        activeSourceNodes.push(src);
        cleanupNodes.push(src);

        if (lfoCfg.fadeIn > 0.005) {
          const fadeGain = ctx.createGain();
          fadeGain.gain.setValueAtTime(0, startTime);
          fadeGain.gain.linearRampToValueAtTime(1, startTime + lfoCfg.fadeIn);
          src.connect(fadeGain);
          cleanupNodes.push(fadeGain);
          return fadeGain;
        }
        return src;
      };

      const getOrCreateDynamicSource = (srcId: ModMatrixSource): AudioNode | null => {
        const cached = sourceNodes.get(srcId);
        if (cached) return cached;

        let outNode: AudioNode | null = null;
        if (srcId === 'lfo1') {
          outNode = buildLfoSource(synth.lfo1, staticLfo1RateOct, 'lfo1');
        } else if (srcId === 'lfo2') {
          outNode = buildLfoSource(synth.lfo2, staticLfo2RateOct, 'lfo2');
        } else if (srcId === 'filterEnv') {
          const cs = ctx.createConstantSource();
          const envG = ctx.createGain();
          const fAtk = Math.max(0.002, synth.filterEnv.attack);
          const fDec = Math.max(0.015, synth.filterEnv.decay);
          const fSus = Math.max(0, Math.min(1, synth.filterEnv.sustain));
          const fRel = Math.max(0.015, synth.filterEnv.release);
          envG.gain.setValueAtTime(0, startTime);
          envG.gain.linearRampToValueAtTime(1, startTime + fAtk);
          envG.gain.linearRampToValueAtTime(
            fSus,
            Math.min(noteOffTime, startTime + fAtk + fDec)
          );
          envG.gain.setValueAtTime(fSus, noteOffTime);
          envG.gain.linearRampToValueAtTime(0, Math.min(stopTime, noteOffTime + fRel));
          cs.connect(envG);
          cs.start(startTime);
          cs.stop(stopTime);
          activeSourceNodes.push(cs);
          cleanupNodes.push(cs, envG);
          outNode = envG;
        } else if (srcId === 'modEnv') {
          const cs = ctx.createConstantSource();
          const envG = ctx.createGain();
          const mDly = Math.max(0, synth.modEnv.delay);
          const mAtk = Math.max(0.002, synth.modEnv.attack);
          const mDec = Math.max(0.015, synth.modEnv.decay);
          const mSus = Math.max(0, Math.min(1, synth.modEnv.sustain));
          const mRel = Math.max(0.015, synth.modEnv.release);
          envG.gain.setValueAtTime(0, startTime);
          if (mDly > 0) {
            envG.gain.setValueAtTime(0, startTime + mDly);
          }
          if (synth.modEnv.loop) {
            const cycle = Math.max(0.03, mAtk + mDec);
            let cursor = startTime + mDly;
            let iter = 0;
            while (cursor < stopTime && iter < 64) {
              envG.gain.linearRampToValueAtTime(1, cursor + mAtk);
              envG.gain.linearRampToValueAtTime(mSus, cursor + cycle);
              cursor += cycle;
              iter++;
            }
          } else {
            const t0 = startTime + mDly;
            envG.gain.linearRampToValueAtTime(1, t0 + mAtk);
            envG.gain.linearRampToValueAtTime(
              mSus,
              Math.min(noteOffTime, t0 + mAtk + mDec)
            );
            envG.gain.setValueAtTime(mSus, Math.max(t0 + mAtk, noteOffTime));
            envG.gain.linearRampToValueAtTime(0, Math.min(stopTime, noteOffTime + mRel));
          }
          cs.connect(envG);
          cs.start(startTime);
          cs.stop(stopTime);
          activeSourceNodes.push(cs);
          cleanupNodes.push(cs, envG);
          outNode = envG;
        } else if (srcId === 'modSeq') {
          const steps = synth.modSequencer?.steps;
          if (steps && steps.length > 0) {
            const cs = ctx.createConstantSource();
            const stepHz = subdivisionToHz(
              synth.modSequencer.subdivision ?? '1/16',
              project.bpm
            );
            const stepDur = 1 / Math.max(0.25, stepHz);
            const startIdx = Math.floor(startTime / stepDur);
            let t = startTime;
            let k = 0;
            while (t < stopTime && k < 128) {
              const val = steps[(startIdx + k) % steps.length] ?? 0;
              cs.offset.setValueAtTime(val, t);
              t += stepDur;
              k++;
            }
            cs.start(startTime);
            cs.stop(stopTime);
            activeSourceNodes.push(cs);
            cleanupNodes.push(cs);
            outNode = cs;
          }
        } else if (srcId === 'osc2Fm') {
          outNode = primaryOsc2Node;
        }

        if (outNode) {
          sourceNodes.set(srcId, outNode);
        }
        return outNode;
      };

      // Ensure LFO1 / LFO2 exist first if another slot modulates `lfo1Rate` / `lfo2Rate`
      if (dynamicSlots.some((s) => s.destination === 'lfo1Rate' || s.source === 'lfo1')) {
        getOrCreateDynamicSource('lfo1');
      }
      if (dynamicSlots.some((s) => s.destination === 'lfo2Rate' || s.source === 'lfo2')) {
        getOrCreateDynamicSource('lfo2');
      }

      for (const slot of dynamicSlots) {
        const rawSrc = getOrCreateDynamicSource(slot.source);
        if (!rawSrc) continue;

        let shapedSrc: AudioNode = rawSrc;
        const curveArr = getModCurveShaper(slot.curve);
        if (curveArr) {
          const shaper = ctx.createWaveShaper();
          shaper.curve = curveArr;
          rawSrc.connect(shaper);
          cleanupNodes.push(shaper);
          shapedSrc = shaper;
        }

        const connectScaled = (target: AudioParam, amount: number) => {
          if (Math.abs(amount) < 1e-6) return;
          const g = ctx.createGain();
          g.gain.setValueAtTime(amount, startTime);
          shapedSrc.connect(g);
          g.connect(target);
          cleanupNodes.push(g);
        };

        switch (slot.destination) {
          case 'cutoff': {
            // Exponential filter modulation in cents (±3600 cents = ±3 octaves for deep musical wobble)
            const centsDepth = slot.depth * 3600;
            connectScaled(filter1.detune, centsDepth);
            if (filter2) connectScaled(filter2.detune, centsDepth);
            break;
          }
          case 'resonance': {
            const qDepth = slot.depth * (filter2 ? 6 : 12);
            connectScaled(filter1.Q, qDepth);
            if (filter2) connectScaled(filter2.Q, qDepth * 0.85);
            break;
          }
          case 'drive': {
            if (voiceDriveInGain) {
              connectScaled(voiceDriveInGain.gain, slot.depth * 2.2);
            }
            break;
          }
          case 'osc1Pitch': {
            for (const p of osc1PitchTargets) {
              connectScaled(p, slot.depth * 1200);
            }
            break;
          }
          case 'osc2Pitch': {
            for (const p of osc2PitchTargets) {
              connectScaled(p, slot.depth * 1200);
            }
            break;
          }
          case 'pwm': {
            for (const item of pwmDelayTargets) {
              connectScaled(item.param, slot.depth * item.periodSec * 0.38);
            }
            break;
          }
          case 'fmCrossMod': {
            for (const item of fmGainTargets) {
              connectScaled(item.param, slot.depth * item.baseHz * 2.5);
            }
            break;
          }
          case 'osc1Level': {
            for (const p of osc1GainTargets) {
              connectScaled(p, slot.depth * 0.65);
            }
            break;
          }
          case 'osc2Level': {
            for (const p of osc2GainTargets) {
              connectScaled(p, slot.depth * 0.6);
            }
            break;
          }
          case 'sub1Level': {
            if (sub1GainNode) connectScaled(sub1GainNode.gain, slot.depth * 0.6);
            break;
          }
          case 'sub2Level': {
            if (sub2GainNode) connectScaled(sub2GainNode.gain, slot.depth * 0.5);
            break;
          }
          case 'noiseLevel': {
            if (noiseGainNode) connectScaled(noiseGainNode.gain, slot.depth * 0.65);
            break;
          }
          case 'pan': {
            if (voicePanner) connectScaled(voicePanner.pan, slot.depth * 0.95);
            break;
          }
          case 'unisonDetune': {
            if (osc1PitchTargets.length > 1) {
              osc1PitchTargets.forEach((p, idx) => {
                const sign = idx % 2 === 0 ? 1 : -1;
                connectScaled(p, slot.depth * 35 * sign);
              });
            }
            break;
          }
          case 'lfo1Rate': {
            if (lfo1PlaybackRateParam) {
              connectScaled(lfo1PlaybackRateParam, slot.depth * lfo1BaseHz * 1.5);
            }
            break;
          }
          case 'lfo2Rate': {
            if (lfo2PlaybackRateParam) {
              connectScaled(lfo2PlaybackRateParam, slot.depth * lfo2BaseHz * 1.5);
            }
            break;
          }
          case 'reverbSend': {
            if (voiceRevSendGain) {
              connectScaled(voiceRevSendGain.gain, slot.depth * 0.75);
            }
            break;
          }
          case 'delaySend': {
            if (voiceDlySendGain) {
              connectScaled(voiceDlySendGain.gain, slot.depth * 0.75);
            }
            break;
          }
          default:
            break;
        }
      }
    }

    if (activeSourceNodes.length > 0) {
      activeSourceNodes[0].onended = () => {
        unregisterGain(vca);
        for (const node of activeSourceNodes) {
          if (node instanceof OscillatorNode) {
            unregisterOsc(node);
          }
          try {
            node.disconnect();
          } catch {
            // Ignore
          }
        }
        for (const n of cleanupNodes) {
          try {
            n.disconnect();
          } catch {
            // Ignore
          }
        }
      };
    } else {
      unregisterGain(vca);
      for (const n of cleanupNodes) {
        try {
          n.disconnect();
        } catch {
          // Ignore
        }
      }
    }
  },
};
