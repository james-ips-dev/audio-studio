/**
 * src/instruments/groovebox/audio/synthModules/Prophet5Module.ts
 *
 * Web Audio synthesis clone of the Sequential Circuits Prophet-5.
 * Features Dual VCOs (OSC A & OSC B), Signature Poly-Mod (OSC B / Filter Env -> Freq A / Filter),
 * Vintage Analog Drift, 24dB Lowpass VCF, LFO, and Dual ADSR Envelopes.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type ProphetWave = 'sawtooth' | 'square' | 'triangle';

export interface Prophet5Params {
  // OSC A & OSC B
  oscAWave: ProphetWave;
  oscAOctave: -1 | 0 | 1;
  oscALevel: number;
  oscBWave: ProphetWave;
  oscBSemis: number; // -12..+12
  oscBFine: number; // -50..+50 cents
  oscBLevel: number;
  noiseLevel: number;
  unisonSpread: number; // 0..1
  // Signature Prophet-5 Poly-Mod
  polyModOscBToFreqA: number; // 0..1
  polyModOscBToFilter: number; // 0..1
  vintageSlop: number; // 0..1
  // 24dB Lowpass Filter
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  filterEnvAmt: number; // -1..1
  keyFollow: number; // 0..1
  // LFO
  lfoRate: number; // 0.2..16 Hz
  lfoToFilter: number; // 0..1
  lfoToPitch: number; // 0..1
  // Envelopes
  filterAttack: number;
  filterDecay: number;
  filterSustain: number;
  filterRelease: number;
  ampAttack: number;
  ampDecay: number;
  ampSustain: number;
  ampRelease: number;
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

export const Prophet5Module: SynthModule<Prophet5Params> = {
  id: 'prophet-5',
  name: 'Sequential Prophet-5',
  shortName: 'PROPHET-5',
  badgeColor: '#DC2626',
  description:
    'Warm 5-voice analog polysynth with Dual VCOs, Poly-Mod (Osc B -> Osc A / Filter), Vintage drift & 24dB VCF.',
  createDefaultParams(): Prophet5Params {
    return {
      oscAWave: 'sawtooth',
      oscAOctave: 0,
      oscALevel: 0.85,
      oscBWave: 'sawtooth',
      oscBSemis: 0,
      oscBFine: 11,
      oscBLevel: 0.78,
      noiseLevel: 0.03,
      unisonSpread: 0.4,
      polyModOscBToFreqA: 0,
      polyModOscBToFilter: 0,
      vintageSlop: 0.35,
      cutoff: 1900,
      resonance: 0.28,
      filterEnvAmt: 0.58,
      keyFollow: 0.45,
      lfoRate: 2.0,
      lfoToFilter: 0.06,
      lfoToPitch: 0.03,
      filterAttack: 0.025,
      filterDecay: 0.65,
      filterSustain: 0.42,
      filterRelease: 0.45,
      ampAttack: 0.02,
      ampDecay: 0.6,
      ampSustain: 0.72,
      ampRelease: 0.48,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'Prophet Cutoff', min: 40, max: 16000, defaultValue: 1900, unit: 'Hz' },
    { key: 'resonance', label: 'Prophet Res', min: 0.5, max: 16, defaultValue: 3.8, unit: 'Q' },
    { key: 'fmDirt', label: 'Poly-Mod FM', min: 0, max: 1, defaultValue: 0 },
    { key: 'ampDecay', label: 'Amp Decay', min: 0.03, max: 2.5, defaultValue: 0.6, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Prophet5Params): void {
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

    const p: Prophet5Params = {
      oscAWave: rawParams?.oscAWave ?? 'sawtooth',
      oscAOctave: rawParams?.oscAOctave ?? 0,
      oscALevel: rawParams?.oscALevel ?? 0.85,
      oscBWave: rawParams?.oscBWave ?? 'sawtooth',
      oscBSemis: rawParams?.oscBSemis ?? 0,
      oscBFine: rawParams?.oscBFine ?? 11,
      oscBLevel: rawParams?.oscBLevel ?? 0.78,
      noiseLevel: rawParams?.noiseLevel ?? 0.03,
      unisonSpread: rawParams?.unisonSpread ?? 0.4,
      polyModOscBToFreqA: rawParams?.polyModOscBToFreqA ?? 0,
      polyModOscBToFilter: rawParams?.polyModOscBToFilter ?? 0,
      vintageSlop: rawParams?.vintageSlop ?? 0.35,
      cutoff: rawParams?.cutoff ?? 1900,
      resonance: rawParams?.resonance ?? 0.28,
      filterEnvAmt: rawParams?.filterEnvAmt ?? 0.58,
      keyFollow: rawParams?.keyFollow ?? 0.45,
      lfoRate: rawParams?.lfoRate ?? 2.0,
      lfoToFilter: rawParams?.lfoToFilter ?? 0.06,
      lfoToPitch: rawParams?.lfoToPitch ?? 0.03,
      filterAttack: rawParams?.filterAttack ?? 0.025,
      filterDecay: rawParams?.filterDecay ?? 0.65,
      filterSustain: rawParams?.filterSustain ?? 0.42,
      filterRelease: rawParams?.filterRelease ?? 0.45,
      ampAttack: rawParams?.ampAttack ?? 0.02,
      ampDecay: rawParams?.ampDecay ?? 0.6,
      ampSustain: rawParams?.ampSustain ?? 0.72,
      ampRelease: rawParams?.ampRelease ?? 0.48,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effRes =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.resonance;
    const effPolyFm =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.polyModOscBToFreqA;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.5, Math.max(0.03, overrides.ampDecay))
        : p.ampDecay;

    const vintageDriftCents = (Math.random() * 2 - 1) * p.vintageSlop * 14;
    const vintageCutoffMult = 1 + (Math.random() * 2 - 1) * p.vintageSlop * 0.12;

    const atk = Math.max(0.002, p.ampAttack);
    const dec = Math.max(0.03, effDecay);
    const sus = isTied ? Math.max(0.7, p.ampSustain) : Math.max(0.001, p.ampSustain);
    const rel = Math.max(0.03, p.ampRelease);

    const noteOffTime = startTime + Math.max(gateDurationSec, atk + 0.02);
    const stopAt = noteOffTime + Math.max(rel, p.filterRelease) + 0.04;

    // 24dB Cascaded Lowpass VCF
    const lp1 = ctx.createBiquadFilter();
    const lp2 = ctx.createBiquadFilter();
    lp1.type = 'lowpass';
    lp2.type = 'lowpass';

    const keyRatio = Math.pow(Math.max(40, baseFreq) / 261.63, p.keyFollow);
    const floorHz = Math.min(15500, Math.max(40, effCutoff * keyRatio * vintageCutoffMult));
    const peakHz = Math.min(
      17500,
      Math.max(45, floorHz + p.filterEnvAmt * 6500 * (0.45 + 0.55 * velocity))
    );
    const susHz = Math.max(45, floorHz + (peakHz - floorHz) * p.filterSustain);

    lp1.Q.setValueAtTime(0.7 + effRes * 11.5, startTime);
    lp2.Q.setValueAtTime(0.6 + effRes * 3.5, startTime);

    const fAtk = Math.max(0.002, p.filterAttack);
    const fDec = Math.max(0.03, p.filterDecay);
    for (const f of [lp1, lp2]) {
      f.frequency.setValueAtTime(floorHz, startTime);
      f.frequency.linearRampToValueAtTime(peakHz, startTime + fAtk);
      f.frequency.exponentialRampToValueAtTime(
        susHz,
        Math.min(noteOffTime, startTime + fAtk + fDec)
      );
      f.frequency.setValueAtTime(susHz, noteOffTime);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, floorHz), stopAt);
    }

    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.24 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + atk);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * sus),
      Math.min(noteOffTime, startTime + atk + dec)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * sus), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + rel);

    lp1.connect(lp2);
    lp2.connect(vca);
    vca.connect(destination);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [lp1, lp2, vca];

    // LFO
    let lfoPitchGain: GainNode | null = null;
    if (p.lfoToFilter > 0.01 || p.lfoToPitch > 0.01) {
      const lfo = ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(Math.max(0.2, p.lfoRate), startTime);
      if (p.lfoToFilter > 0.01) {
        const gF = ctx.createGain();
        gF.gain.setValueAtTime(p.lfoToFilter * 1500, startTime);
        lfo.connect(gF);
        gF.connect(lp1.frequency);
        gF.connect(lp2.frequency);
        extraNodes.push(gF);
      }
      if (p.lfoToPitch > 0.01) {
        lfoPitchGain = ctx.createGain();
        lfoPitchGain.gain.setValueAtTime(p.lfoToPitch * 42, startTime);
        lfo.connect(lfoPitchGain);
        extraNodes.push(lfoPitchGain);
      }
      registerOsc(lfo);
      sources.push(lfo);
    }

    // OSC A (with optional Unison Spread)
    const oscAOscs: OscillatorNode[] = [];
    const oscAHz = Math.max(18, baseFreq * Math.pow(2, p.oscAOctave));
    if (p.oscALevel > 0.01) {
      const layers = p.unisonSpread > 0.1 ? 2 : 1;
      for (let i = 0; i < layers; i++) {
        const oscA = ctx.createOscillator();
        const gA = ctx.createGain();
        oscA.type = p.oscAWave;
        oscA.frequency.setValueAtTime(oscAHz, startTime);
        const det = layers > 1 ? (i === 0 ? -1 : 1) * p.unisonSpread * 14 : 0;
        oscA.detune.setValueAtTime(det + slopCents + vintageDriftCents, startTime);
        if (lfoPitchGain) lfoPitchGain.connect(oscA.detune);
        gA.gain.setValueAtTime((p.oscALevel * 0.65) / Math.sqrt(layers), startTime);
        oscA.connect(gA);
        gA.connect(lp1);
        registerOsc(oscA);
        sources.push(oscA);
        oscAOscs.push(oscA);
        extraNodes.push(gA);
      }
    }

    // OSC B + Poly-Mod
    const oscBHz = Math.max(18, oscAHz * Math.pow(2, p.oscBSemis / 12));
    if (p.oscBLevel > 0.01 || effPolyFm > 0.01 || p.polyModOscBToFilter > 0.01) {
      const oscB = ctx.createOscillator();
      oscB.type = p.oscBWave;
      oscB.frequency.setValueAtTime(oscBHz, startTime);
      oscB.detune.setValueAtTime(p.oscBFine + slopCents - vintageDriftCents * 0.6, startTime);
      if (lfoPitchGain) lfoPitchGain.connect(oscB.detune);

      if (p.oscBLevel > 0.01) {
        const gB = ctx.createGain();
        gB.gain.setValueAtTime(p.oscBLevel * 0.62, startTime);
        oscB.connect(gB);
        gB.connect(lp1);
        extraNodes.push(gB);
      }

      if (effPolyFm > 0.01) {
        for (const oA of oscAOscs) {
          const fmG = ctx.createGain();
          fmG.gain.setValueAtTime(effPolyFm * oscAHz * 1.8, startTime);
          oscB.connect(fmG);
          fmG.connect(oA.frequency);
          extraNodes.push(fmG);
        }
      }

      if (p.polyModOscBToFilter > 0.01) {
        const filtModG = ctx.createGain();
        filtModG.gain.setValueAtTime(p.polyModOscBToFilter * 1200, startTime);
        oscB.connect(filtModG);
        filtModG.connect(lp1.frequency);
        extraNodes.push(filtModG);
      }

      registerOsc(oscB);
      sources.push(oscB);
    }

    // Noise
    if (p.noiseLevel > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffers?.white ?? createNoiseBuffer(ctx, 1.5);
      noise.loop = true;
      const gN = ctx.createGain();
      gN.gain.setValueAtTime(p.noiseLevel * 0.4, startTime);
      noise.connect(gN);
      gN.connect(lp1);
      sources.push(noise);
      extraNodes.push(gN);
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
