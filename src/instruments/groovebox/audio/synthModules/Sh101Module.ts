/**
 * src/instruments/groovebox/audio/synthModules/Sh101Module.ts
 *
 * Web Audio synthesis clone of the Roland SH-101 Monophonic Synthesizer.
 * Features simultaneously mixable Pulse (PWM), Sawtooth, Sub (-1/-2 Oct), and Noise,
 * a 24dB-style cascaded lowpass VCF with Key Follow & Env/LFO modulation,
 * shared ADSR with ENV/GATE VCA mode, and Portamento.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export interface Sh101Params {
  chassisColor: 'grey' | 'red' | 'blue';
  // Source Mixer
  pulseLevel: number; // 0..1
  pulseWidth: number; // 0.1..0.9
  sawLevel: number; // 0..1
  subLevel: number; // 0..1
  subOctave: -1 | -2;
  noiseLevel: number; // 0..1
  // Modulator (LFO)
  lfoRate: number; // 0.2..18 Hz
  lfoWave: 'triangle' | 'square';
  pitchMod: number; // 0..1
  filterMod: number; // 0..1
  // VCF
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  envMod: number; // 0..1
  keyFollow: number; // 0..1
  // VCA & ADSR
  vcaMode: 'env' | 'gate';
  attack: number; // 0.002..1.2 s
  decay: number; // 0.03..2.0 s
  sustain: number; // 0..1
  release: number; // 0.02..1.8 s
  portamentoMs: number; // 0..350 ms
}

function createWhiteNoiseBuffer(ctx: AudioContext, durationSec = 1.5): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

export const Sh101Module: SynthModule<Sh101Params> = {
  id: 'sh-101',
  name: 'SH-101 Monosynth',
  shortName: 'SH-101',
  badgeColor: '#3B82F6',
  description:
    'Punchy Roland SH-101 monosynth with mixable Pulse/Saw/Sub(-1/-2 Oct)/Noise, 24dB VCF, ADSR & Portamento.',
  createDefaultParams(): Sh101Params {
    return {
      chassisColor: 'grey',
      pulseLevel: 0.55,
      pulseWidth: 0.35,
      sawLevel: 0.75,
      subLevel: 0.65,
      subOctave: -1,
      noiseLevel: 0.05,
      lfoRate: 4.5,
      lfoWave: 'triangle',
      pitchMod: 0,
      filterMod: 0.08,
      cutoff: 950,
      resonance: 0.35,
      envMod: 0.62,
      keyFollow: 0.35,
      vcaMode: 'env',
      attack: 0.004,
      decay: 0.34,
      sustain: 0.45,
      release: 0.16,
      portamentoMs: 25,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: '101 Cutoff', min: 40, max: 16000, defaultValue: 950, unit: 'Hz' },
    { key: 'resonance', label: '101 Resonance', min: 0.5, max: 16, defaultValue: 4.5, unit: 'Q' },
    { key: 'fmDirt', label: '101 Env Mod', min: 0, max: 1, defaultValue: 0.62 },
    { key: 'ampDecay', label: '101 Decay', min: 0.03, max: 2.0, defaultValue: 0.34, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Sh101Params): void {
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
      noiseBuffers,
      prevMonophonicFreq,
      setLastMonophonicFreq,
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    const params: Sh101Params = {
      chassisColor: rawParams?.chassisColor ?? 'grey',
      pulseLevel: rawParams?.pulseLevel ?? 0.55,
      pulseWidth: rawParams?.pulseWidth ?? 0.35,
      sawLevel: rawParams?.sawLevel ?? 0.75,
      subLevel: rawParams?.subLevel ?? 0.65,
      subOctave: rawParams?.subOctave ?? -1,
      noiseLevel: rawParams?.noiseLevel ?? 0.05,
      lfoRate: rawParams?.lfoRate ?? 4.5,
      lfoWave: rawParams?.lfoWave ?? 'triangle',
      pitchMod: rawParams?.pitchMod ?? 0,
      filterMod: rawParams?.filterMod ?? 0.08,
      cutoff: rawParams?.cutoff ?? 950,
      resonance: rawParams?.resonance ?? 0.35,
      envMod: rawParams?.envMod ?? 0.62,
      keyFollow: rawParams?.keyFollow ?? 0.35,
      vcaMode: rawParams?.vcaMode ?? 'env',
      attack: rawParams?.attack ?? 0.004,
      decay: rawParams?.decay ?? 0.34,
      sustain: rawParams?.sustain ?? 0.45,
      release: rawParams?.release ?? 0.16,
      portamentoMs: rawParams?.portamentoMs ?? 25,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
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
        ? Math.min(2.0, Math.max(0.03, overrides.ampDecay))
        : params.decay;

    const prevFreq = prevMonophonicFreq || baseFreq;
    setLastMonophonicFreq(baseFreq);
    const glideSec =
      params.portamentoMs > 2 && (noteEvent.glide || params.portamentoMs > 15)
        ? params.portamentoMs / 1000
        : 0;

    // 24dB/oct Cascaded Lowpass VCF
    const lp1 = ctx.createBiquadFilter();
    const lp2 = ctx.createBiquadFilter();
    lp1.type = 'lowpass';
    lp2.type = 'lowpass';

    const keyTrackRatio = Math.pow(Math.max(40, baseFreq) / 261.63, params.keyFollow);
    const baseCutoff = Math.min(16000, Math.max(40, effCutoff * keyTrackRatio));
    const envPeakCutoff = Math.min(
      17500,
      Math.max(45, baseCutoff + effEnvMod * 6500 * (0.5 + 0.5 * velocity))
    );

    const q1 = 0.7 + effResonance * 11.5;
    const q2 = 0.6 + effResonance * 3.5;
    lp1.Q.setValueAtTime(q1, startTime);
    lp2.Q.setValueAtTime(q2, startTime);

    const atkSec = Math.max(0.002, params.attack);
    const decSec = Math.max(0.03, effDecay);
    const susLvl = isTied ? Math.max(0.65, params.sustain) : Math.max(0.001, params.sustain);
    const relSec = Math.max(0.02, params.release);

    const noteOffTime = startTime + Math.max(gateDurationSec, atkSec + 0.02);
    const stopAt = noteOffTime + relSec + 0.03;

    const sustainCutoff = Math.max(
      45,
      baseCutoff + (envPeakCutoff - baseCutoff) * susLvl
    );

    for (const f of [lp1, lp2]) {
      f.frequency.setValueAtTime(baseCutoff, startTime);
      f.frequency.linearRampToValueAtTime(envPeakCutoff, startTime + atkSec);
      f.frequency.exponentialRampToValueAtTime(
        sustainCutoff,
        Math.min(noteOffTime, startTime + atkSec + decSec)
      );
      f.frequency.setValueAtTime(sustainCutoff, noteOffTime);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, baseCutoff), stopAt);
    }

    // VCA (ENV vs GATE mode)
    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.28 * velocity;

    vca.gain.setValueAtTime(0.0001, startTime);
    if (params.vcaMode === 'gate') {
      vca.gain.linearRampToValueAtTime(peakGain, startTime + 0.004);
      vca.gain.setValueAtTime(peakGain, noteOffTime);
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + 0.025);
    } else {
      vca.gain.linearRampToValueAtTime(peakGain, startTime + atkSec);
      vca.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, peakGain * susLvl),
        Math.min(noteOffTime, startTime + atkSec + decSec)
      );
      vca.gain.setValueAtTime(Math.max(0.0001, peakGain * susLvl), noteOffTime);
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + relSec);
    }

    lp1.connect(lp2);
    lp2.connect(vca);
    vca.connect(destination);

    // Optional Modulator LFO
    let lfo: OscillatorNode | null = null;
    let lfoPitchGain: GainNode | null = null;
    let lfoFilterGain: GainNode | null = null;
    if (params.pitchMod > 0.01 || params.filterMod > 0.01) {
      lfo = ctx.createOscillator();
      lfo.type = params.lfoWave;
      lfo.frequency.setValueAtTime(Math.max(0.2, params.lfoRate), startTime);
      if (params.filterMod > 0.01) {
        lfoFilterGain = ctx.createGain();
        lfoFilterGain.gain.setValueAtTime(params.filterMod * 1400, startTime);
        lfo.connect(lfoFilterGain);
        lfoFilterGain.connect(lp1.frequency);
      }
      if (params.pitchMod > 0.01) {
        lfoPitchGain = ctx.createGain();
        lfoPitchGain.gain.setValueAtTime(params.pitchMod * 120, startTime);
        lfo.connect(lfoPitchGain);
      }
      registerOsc(lfo);
      lfo.start(startTime);
      lfo.stop(stopAt);
    }

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [lp1, lp2, vca];
    if (lfoFilterGain) extraNodes.push(lfoFilterGain);
    if (lfoPitchGain) extraNodes.push(lfoPitchGain);

    const setupPitch = (osc: OscillatorNode, mult: number) => {
      if (glideSec > 0) {
        osc.frequency.setValueAtTime(Math.max(20, prevFreq * mult), startTime);
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, baseFreq * mult),
          startTime + glideSec
        );
      } else {
        osc.frequency.setValueAtTime(Math.max(20, baseFreq * mult), startTime);
      }
      osc.detune.setValueAtTime(slopCents, startTime);
      if (lfoPitchGain) {
        lfoPitchGain.connect(osc.detune);
      }
    };

    // 1. SAWTOOTH
    if (params.sawLevel > 0.01) {
      const saw = ctx.createOscillator();
      const sawGain = ctx.createGain();
      saw.type = 'sawtooth';
      setupPitch(saw, 1);
      sawGain.gain.setValueAtTime(params.sawLevel * 0.7, startTime);
      saw.connect(sawGain);
      sawGain.connect(lp1);
      registerOsc(saw);
      sources.push(saw);
      extraNodes.push(sawGain);
    }

    // 2. PULSE / SQUARE (approximate PWM timbre with slight detune or square)
    if (params.pulseLevel > 0.01) {
      const pulse = ctx.createOscillator();
      const pulseGain = ctx.createGain();
      pulse.type = 'square';
      setupPitch(pulse, 1);
      // Narrower pulse width slightly trims fundamental warmth & adds bite
      pulseGain.gain.setValueAtTime(params.pulseLevel * 0.65, startTime);
      pulse.connect(pulseGain);
      pulseGain.connect(lp1);
      registerOsc(pulse);
      sources.push(pulse);
      extraNodes.push(pulseGain);
    }

    // 3. SUB OSCILLATOR (-1 or -2 OCTAVE)
    if (params.subLevel > 0.01) {
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'square';
      setupPitch(sub, params.subOctave === -2 ? 0.25 : 0.5);
      subGain.gain.setValueAtTime(params.subLevel * 0.6, startTime);
      sub.connect(subGain);
      subGain.connect(lp1);
      registerOsc(sub);
      sources.push(sub);
      extraNodes.push(subGain);
    }

    // 4. WHITE NOISE
    if (params.noiseLevel > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffers?.white ?? createWhiteNoiseBuffer(ctx, 1.5);
      noise.loop = true;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(params.noiseLevel * 0.5, startTime);
      noise.connect(noiseGain);
      noiseGain.connect(lp1);
      sources.push(noise);
      extraNodes.push(noiseGain);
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
        if (lfo) {
          unregisterOsc(lfo);
          try {
            lfo.disconnect();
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
