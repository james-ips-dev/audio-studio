/**
 * src/instruments/groovebox/audio/synthModules/Juno106Module.ts
 *
 * Web Audio synthesis clone of the Roland Juno-106 Polyphonic Synthesizer.
 * Features DCO (Pulse/PWM, Saw, -1 Oct Sub, Noise), 4-step HPF,
 * 24dB-style VCF, ADSR with ENV/GATE VCA, LFO, and iconic Stereo BBD Chorus (I / II / I+II).
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type JunoChorusMode = 'off' | 'I' | 'II' | 'I+II';

export interface Juno106Params {
  // LFO
  lfoRate: number; // 0.2..16 Hz
  // DCO
  range: -12 | 0 | 12; // 16', 8', 4'
  pulseOn: boolean;
  sawOn: boolean;
  subLevel: number; // 0..1
  noiseLevel: number; // 0..1
  lfoToPitch: number; // 0..1
  // HPF & VCF
  hpfMode: 0 | 1 | 2 | 3; // 0=flat, 1=100Hz, 2=240Hz, 3=520Hz
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  envDepth: number; // -1..1
  lfoToFilter: number; // 0..1
  keyFollow: number; // 0..1
  // VCA & ADSR
  vcaMode: 'env' | 'gate';
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  // Iconic BBD Stereo Chorus
  chorusMode: JunoChorusMode;
}

function createNoiseBuffer(ctx: AudioContext, durationSec = 1.5): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

export const Juno106Module: SynthModule<Juno106Params> = {
  id: 'juno-106',
  name: 'Roland Juno-106',
  shortName: 'JUNO-106',
  badgeColor: '#EC4899',
  description:
    'Lush polyphonic DCO synthesizer with Sub, 4-step HPF, 24dB VCF, ADSR & iconic Stereo BBD Chorus (I / II).',
  createDefaultParams(): Juno106Params {
    return {
      lfoRate: 1.8,
      range: 0,
      pulseOn: true,
      sawOn: true,
      subLevel: 0.45,
      noiseLevel: 0.03,
      lfoToPitch: 0.04,
      hpfMode: 1,
      cutoff: 2400,
      resonance: 0.28,
      envDepth: 0.45,
      lfoToFilter: 0.08,
      keyFollow: 0.5,
      vcaMode: 'env',
      attack: 0.035,
      decay: 0.55,
      sustain: 0.68,
      release: 0.45,
      chorusMode: 'II',
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'Juno Cutoff', min: 40, max: 16000, defaultValue: 2400, unit: 'Hz' },
    { key: 'resonance', label: 'Juno Resonance', min: 0.5, max: 16, defaultValue: 3.5, unit: 'Q' },
    { key: 'fmDirt', label: 'VCF Env Depth', min: 0, max: 1, defaultValue: 0.45 },
    { key: 'ampDecay', label: 'Juno Decay', min: 0.03, max: 2.5, defaultValue: 0.55, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Juno106Params): void {
    const {
      ctx,
      destination,
      startTime,
      gateDurationSec,
      velocity,
      overrides,
      baseFreq,
      slopCents,
      isTied,
      noiseBuffers,
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    const p: Juno106Params = {
      lfoRate: rawParams?.lfoRate ?? 1.8,
      range: rawParams?.range ?? 0,
      pulseOn: rawParams?.pulseOn ?? true,
      sawOn: rawParams?.sawOn ?? true,
      subLevel: rawParams?.subLevel ?? 0.45,
      noiseLevel: rawParams?.noiseLevel ?? 0.03,
      lfoToPitch: rawParams?.lfoToPitch ?? 0.04,
      hpfMode: rawParams?.hpfMode ?? 1,
      cutoff: rawParams?.cutoff ?? 2400,
      resonance: rawParams?.resonance ?? 0.28,
      envDepth: rawParams?.envDepth ?? 0.45,
      lfoToFilter: rawParams?.lfoToFilter ?? 0.08,
      keyFollow: rawParams?.keyFollow ?? 0.5,
      vcaMode: rawParams?.vcaMode ?? 'env',
      attack: rawParams?.attack ?? 0.035,
      decay: rawParams?.decay ?? 0.55,
      sustain: rawParams?.sustain ?? 0.68,
      release: rawParams?.release ?? 0.45,
      chorusMode: rawParams?.chorusMode ?? 'II',
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effRes =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.resonance;
    const effEnvDepth =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(-1, overrides.fmDepth))
        : p.envDepth;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.5, Math.max(0.03, overrides.ampDecay))
        : p.decay;

    const noteFreq = Math.max(20, baseFreq * Math.pow(2, p.range / 12));

    // 4-Position HPF
    const hpfFreqMap = [22, 100, 240, 520];
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(hpfFreqMap[p.hpfMode] ?? 22, startTime);

    // 24dB-style Cascaded Lowpass VCF
    const lp1 = ctx.createBiquadFilter();
    const lp2 = ctx.createBiquadFilter();
    lp1.type = 'lowpass';
    lp2.type = 'lowpass';

    const keyTrackRatio = Math.pow(Math.max(40, noteFreq) / 261.63, p.keyFollow);
    const floorCutoff = Math.min(15500, Math.max(40, effCutoff * keyTrackRatio));
    const peakCutoff = Math.min(
      17500,
      Math.max(45, floorCutoff + effEnvDepth * 6200 * (0.45 + 0.55 * velocity))
    );

    lp1.Q.setValueAtTime(0.7 + effRes * 11.0, startTime);
    lp2.Q.setValueAtTime(0.6 + effRes * 3.2, startTime);

    const atkSec = Math.max(0.002, p.attack);
    const decSec = Math.max(0.03, effDecay);
    const susLvl = isTied ? Math.max(0.7, p.sustain) : Math.max(0.001, p.sustain);
    const relSec = Math.max(0.03, p.release);

    const noteOffTime = startTime + Math.max(gateDurationSec, atkSec + 0.02);
    const stopAt = noteOffTime + relSec + 0.05;

    const sustainCutoff = Math.max(
      45,
      floorCutoff + (peakCutoff - floorCutoff) * susLvl
    );

    for (const f of [lp1, lp2]) {
      f.frequency.setValueAtTime(floorCutoff, startTime);
      f.frequency.linearRampToValueAtTime(peakCutoff, startTime + atkSec);
      f.frequency.exponentialRampToValueAtTime(
        sustainCutoff,
        Math.min(noteOffTime, startTime + atkSec + decSec)
      );
      f.frequency.setValueAtTime(sustainCutoff, noteOffTime);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, floorCutoff), stopAt);
    }

    // VCA
    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.22 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    if (p.vcaMode === 'gate') {
      vca.gain.linearRampToValueAtTime(peakGain, startTime + 0.004);
      vca.gain.setValueAtTime(peakGain, noteOffTime);
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + 0.03);
    } else {
      vca.gain.linearRampToValueAtTime(peakGain, startTime + atkSec);
      vca.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, peakGain * susLvl),
        Math.min(noteOffTime, startTime + atkSec + decSec)
      );
      vca.gain.setValueAtTime(Math.max(0.0001, peakGain * susLvl), noteOffTime);
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + relSec);
    }

    hpf.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(vca);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [hpf, lp1, lp2, vca];

    // Iconic Juno-106 Stereo BBD Chorus (I / II / I+II)
    if (p.chorusMode === 'off') {
      vca.connect(destination);
    } else {
      const dryGain = ctx.createGain();
      dryGain.gain.setValueAtTime(0.68, startTime);
      vca.connect(dryGain);
      dryGain.connect(destination);
      extraNodes.push(dryGain);

      const delayL = ctx.createDelay(0.05);
      const delayR = ctx.createDelay(0.05);
      delayL.delayTime.setValueAtTime(0.007, startTime);
      delayR.delayTime.setValueAtTime(0.009, startTime);

      const chorusLfo = ctx.createOscillator();
      chorusLfo.type = 'sine';
      const lfoHz =
        p.chorusMode === 'I' ? 0.52 : p.chorusMode === 'II' ? 0.88 : 1.35;
      const depthSec =
        p.chorusMode === 'I' ? 0.0018 : p.chorusMode === 'II' ? 0.0028 : 0.0038;
      chorusLfo.frequency.setValueAtTime(lfoHz, startTime);

      const modGainL = ctx.createGain();
      const modGainR = ctx.createGain();
      modGainL.gain.setValueAtTime(depthSec, startTime);
      modGainR.gain.setValueAtTime(-depthSec, startTime); // Inverted phase for wide stereo BBD spread

      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.setValueAtTime(-0.85, startTime);
      panR.pan.setValueAtTime(0.85, startTime);

      const wetGainL = ctx.createGain();
      const wetGainR = ctx.createGain();
      wetGainL.gain.setValueAtTime(0.55, startTime);
      wetGainR.gain.setValueAtTime(0.55, startTime);

      chorusLfo.connect(modGainL);
      chorusLfo.connect(modGainR);
      modGainL.connect(delayL.delayTime);
      modGainR.connect(delayR.delayTime);

      vca.connect(delayL);
      vca.connect(delayR);
      delayL.connect(wetGainL);
      delayR.connect(wetGainR);
      wetGainL.connect(panL);
      wetGainR.connect(panR);
      panL.connect(destination);
      panR.connect(destination);

      registerOsc(chorusLfo);
      sources.push(chorusLfo);
      extraNodes.push(
        delayL,
        delayR,
        modGainL,
        modGainR,
        panL,
        panR,
        wetGainL,
        wetGainR
      );
    }

    // Optional LFO -> Pitch / Filter
    let lfoPitchGain: GainNode | null = null;
    if (p.lfoToPitch > 0.01 || p.lfoToFilter > 0.01) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(Math.max(0.2, p.lfoRate), startTime);
      if (p.lfoToFilter > 0.01) {
        const lfoFiltGain = ctx.createGain();
        lfoFiltGain.gain.setValueAtTime(p.lfoToFilter * 1500, startTime);
        lfo.connect(lfoFiltGain);
        lfoFiltGain.connect(lp1.frequency);
        lfoFiltGain.connect(lp2.frequency);
        extraNodes.push(lfoFiltGain);
      }
      if (p.lfoToPitch > 0.01) {
        lfoPitchGain = ctx.createGain();
        lfoPitchGain.gain.setValueAtTime(p.lfoToPitch * 45, startTime);
        lfo.connect(lfoPitchGain);
        extraNodes.push(lfoPitchGain);
      }
      registerOsc(lfo);
      sources.push(lfo);
    }

    // DCO: SAWTOOTH
    if (p.sawOn) {
      const saw = ctx.createOscillator();
      const gSaw = ctx.createGain();
      saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(noteFreq, startTime);
      saw.detune.setValueAtTime(slopCents, startTime);
      if (lfoPitchGain) lfoPitchGain.connect(saw.detune);
      gSaw.gain.setValueAtTime(0.58, startTime);
      saw.connect(gSaw);
      gSaw.connect(hpf);
      registerOsc(saw);
      sources.push(saw);
      extraNodes.push(gSaw);
    }

    // DCO: PULSE
    if (p.pulseOn) {
      const pulse = ctx.createOscillator();
      const gPulse = ctx.createGain();
      pulse.type = 'square';
      pulse.frequency.setValueAtTime(noteFreq, startTime);
      pulse.detune.setValueAtTime(slopCents + (p.sawOn ? 3.5 : 0), startTime);
      if (lfoPitchGain) lfoPitchGain.connect(pulse.detune);
      gPulse.gain.setValueAtTime(0.52, startTime);
      pulse.connect(gPulse);
      gPulse.connect(hpf);
      registerOsc(pulse);
      sources.push(pulse);
      extraNodes.push(gPulse);
    }

    // DCO: SUB (-1 OCT)
    if (p.subLevel > 0.01) {
      const sub = ctx.createOscillator();
      const gSub = ctx.createGain();
      sub.type = 'square';
      sub.frequency.setValueAtTime(Math.max(18, noteFreq * 0.5), startTime);
      sub.detune.setValueAtTime(slopCents, startTime);
      gSub.gain.setValueAtTime(p.subLevel * 0.55, startTime);
      sub.connect(gSub);
      gSub.connect(hpf);
      registerOsc(sub);
      sources.push(sub);
      extraNodes.push(gSub);
    }

    // DCO: NOISE
    if (p.noiseLevel > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffers?.white ?? createNoiseBuffer(ctx, 1.5);
      noise.loop = true;
      const gNoise = ctx.createGain();
      gNoise.gain.setValueAtTime(p.noiseLevel * 0.4, startTime);
      noise.connect(gNoise);
      gNoise.connect(hpf);
      sources.push(noise);
      extraNodes.push(gNoise);
    }

    if (sources.length > 0) {
      sources[0].onended = () => {
        unregisterGain(vca);
        for (const s of sources) {
          if (s instanceof OscillatorNode) unregisterOsc(s);
          try {
            s.disconnect();
          } catch {
            // Ignore
          }
        }
        for (const n of extraNodes) {
          try {
            n.disconnect();
          } catch {
            // Ignore
          }
        }
      };
      for (const s of sources) {
        s.start(startTime);
        s.stop(stopAt);
      }
    } else {
      unregisterGain(vca);
    }
  },
};
