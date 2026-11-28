/**
 * src/instruments/groovebox/audio/synthModules/Tb303Module.ts
 *
 * Web Audio synthesis clone of the Roland TB-303 Bass Line.
 * Features Saw/Square oscillator, cascaded resonant acid filter,
 * Env Mod, Decay, velocity-triggered Accent squelch, Slide/Glide, and Overdrive.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export interface Tb303Params {
  waveform: 'sawtooth' | 'square';
  tuning: number; // -12..+12 semitones
  cutoff: number; // 40..6500 Hz
  resonance: number; // 0..1 (mapped to lush high-Q acid squelch)
  envMod: number; // 0..1
  decay: number; // 0..1
  accent: number; // 0..1 (boosts high-velocity notes >= 0.78)
  overdrive: number; // 0..1
  slideMs: number; // 20..160 ms
  alwaysSlide: boolean;
}

function makeDiodeAcidCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = 1.5 + drive * 22;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    // Slight asymmetric diode clipping for warm 303 acid bite
    curve[i] = Math.tanh((x + 0.08 * drive) * k) / Math.tanh(k);
  }
  return curve;
}

export const Tb303Module: SynthModule<Tb303Params> = {
  id: 'tb-303',
  name: 'TB-303 Bass Line',
  shortName: 'TB-303',
  badgeColor: '#94A3B8',
  description:
    'Iconic acid bass synthesizer with Saw/Square VCO, resonant 18dB-style filter, Env Mod, Accent & Slide.',
  createDefaultParams(): Tb303Params {
    return {
      waveform: 'sawtooth',
      tuning: 0,
      cutoff: 380,
      resonance: 0.68,
      envMod: 0.72,
      decay: 0.42,
      accent: 0.65,
      overdrive: 0.25,
      slideMs: 65,
      alwaysSlide: false,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: '303 Cutoff', min: 40, max: 6500, defaultValue: 380, unit: 'Hz' },
    { key: 'resonance', label: '303 Resonance', min: 0.5, max: 18, defaultValue: 10, unit: 'Q' },
    { key: 'fmDirt', label: '303 Env Mod', min: 0, max: 1, defaultValue: 0.72 },
    { key: 'ampDecay', label: '303 Decay', min: 0.08, max: 1.6, defaultValue: 0.42, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Tb303Params): void {
    const {
      ctx,
      destination,
      noteEvent,
      startTime,
      gateDurationSec,
      velocity,
      overrides,
      baseFreq,
      slopCents,
      isTied,
      prevMonophonicFreq,
      setLastMonophonicFreq,
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    const params: Tb303Params = {
      waveform: rawParams?.waveform ?? 'sawtooth',
      tuning: rawParams?.tuning ?? 0,
      cutoff: rawParams?.cutoff ?? 380,
      resonance: rawParams?.resonance ?? 0.68,
      envMod: rawParams?.envMod ?? 0.72,
      decay: rawParams?.decay ?? 0.42,
      accent: rawParams?.accent ?? 0.65,
      overdrive: rawParams?.overdrive ?? 0.25,
      slideMs: rawParams?.slideMs ?? 65,
      alwaysSlide: rawParams?.alwaysSlide ?? false,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(6500, Math.max(40, overrides.cutoff))
        : params.cutoff;
    const effResonance =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : params.resonance;
    const effEnvMod =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : params.envMod;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(1, Math.max(0.05, (overrides.ampDecay - 0.08) / 1.5))
        : params.decay;

    // Classic 303 accent triggers on high-velocity notes (>= 0.78)
    const isAccented = velocity >= 0.78;
    const accentBoost = isAccented ? params.accent : 0;

    const osc = ctx.createOscillator();
    osc.type = params.waveform;

    const tunedFreq = baseFreq * Math.pow(2, params.tuning / 12);
    const prevFreq = prevMonophonicFreq || tunedFreq;
    setLastMonophonicFreq(tunedFreq);

    const shouldSlide = noteEvent.glide || params.alwaysSlide;
    const slideSec = shouldSlide ? Math.max(0.015, params.slideMs / 1000) : 0;

    if (slideSec > 0) {
      osc.frequency.setValueAtTime(Math.max(20, prevFreq), startTime);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, tunedFreq),
        startTime + slideSec
      );
    } else {
      osc.frequency.setValueAtTime(Math.max(20, tunedFreq), startTime);
    }
    osc.detune.setValueAtTime(slopCents * 0.5, startTime);

    // Cascaded 2-stage lowpass filter for 18dB/24dB acid squelch character
    const lp1 = ctx.createBiquadFilter();
    const lp2 = ctx.createBiquadFilter();
    lp1.type = 'lowpass';
    lp2.type = 'lowpass';

    const q1 = 0.7 + effResonance * 13.5 + accentBoost * 4.5;
    const q2 = 0.6 + effResonance * 4.2;
    lp1.Q.setValueAtTime(Math.min(20, q1), startTime);
    lp2.Q.setValueAtTime(Math.min(10, q2), startTime);

    const decaySec = isAccented
      ? Math.max(0.09, (0.12 + effDecay * 0.95) * 0.68)
      : 0.14 + effDecay * 1.25;

    const envSweepHz =
      effCutoff +
      (effEnvMod * 4200 + accentBoost * 3800) * (0.45 + 0.55 * velocity);
    const peakCutoff = Math.min(15000, Math.max(60, envSweepHz));
    const floorCutoff = Math.min(12000, Math.max(40, effCutoff));

    const envAttack = isAccented ? 0.004 : 0.006;
    for (const f of [lp1, lp2]) {
      f.frequency.setValueAtTime(floorCutoff, startTime);
      f.frequency.linearRampToValueAtTime(peakCutoff, startTime + envAttack);
      f.frequency.exponentialRampToValueAtTime(
        Math.max(40, floorCutoff),
        startTime + envAttack + decaySec
      );
    }

    const vca = ctx.createGain();
    registerGain(vca);
    const noteDur = isTied
      ? Math.max(gateDurationSec, 0.2)
      : Math.max(0.09, Math.min(gateDurationSec, 0.25 + effDecay * 0.45));
    const releaseSec = 0.035;
    const stopAt = startTime + noteDur + releaseSec + 0.02;

    const ampPeak = (0.36 + accentBoost * 0.22) * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(ampPeak, startTime + 0.003);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.02, ampPeak * (isTied ? 0.65 : 0.35)),
      startTime + noteDur
    );
    vca.gain.exponentialRampToValueAtTime(0.0001, startTime + noteDur + releaseSec);

    osc.connect(lp1);
    lp1.connect(lp2);

    let shaper: WaveShaperNode | null = null;
    if (params.overdrive > 0.02) {
      shaper = ctx.createWaveShaper();
      shaper.curve = makeDiodeAcidCurve(params.overdrive);
      shaper.oversample = '2x';
      lp2.connect(shaper);
      shaper.connect(vca);
    } else {
      lp2.connect(vca);
    }

    vca.connect(destination);
    registerOsc(osc);
    osc.start(startTime);
    osc.stop(stopAt);

    osc.onended = () => {
      unregisterGain(vca);
      unregisterOsc(osc);
      osc.disconnect();
      lp1.disconnect();
      lp2.disconnect();
      if (shaper) shaper.disconnect();
      vca.disconnect();
    };
  },
};
