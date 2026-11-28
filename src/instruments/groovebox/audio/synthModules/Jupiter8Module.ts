/**
 * src/instruments/groovebox/audio/synthModules/Jupiter8Module.ts
 *
 * Web Audio synthesis clone of the Roland Jupiter-8 Analog Polyphonic Synthesizer.
 * Features Dual VCOs with Source Mix & Cross-Modulation, Unison Spread,
 * HPF + Switchable 12dB/24dB VCF, LFO, and Dual ADSR Envelopes (ENV-1 & ENV-2).
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type Jp8Wave = 'triangle' | 'sawtooth' | 'square';

export interface Jupiter8Params {
  // VCO-1 & VCO-2
  vco1Wave: Jp8Wave;
  vco1Range: -12 | 0 | 12;
  vco2Wave: Jp8Wave;
  vco2Semis: number; // -12..+12
  vco2Detune: number; // -50..+50 cents
  vcoMix: number; // 0 (VCO1) .. 1 (VCO2)
  crossMod: number; // 0..1 (VCO2 -> VCO1 FM)
  unisonSpread: number; // 0..1 (detuned stereo stack)
  // HPF & VCF
  hpfCutoff: number; // 20..1200 Hz
  filterSlope: '12dB' | '24dB';
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  env1Amt: number; // -1..1
  keyFollow: number; // 0..1
  // LFO
  lfoRate: number; // 0.2..16 Hz
  lfoToFilter: number; // 0..1
  lfoToPitch: number; // 0..1
  // ENV-1 (Filter)
  env1Attack: number;
  env1Decay: number;
  env1Sustain: number;
  env1Release: number;
  // ENV-2 (Amp)
  env2Attack: number;
  env2Decay: number;
  env2Sustain: number;
  env2Release: number;
}

export const Jupiter8Module: SynthModule<Jupiter8Params> = {
  id: 'jupiter-8',
  name: 'Roland Jupiter-8',
  shortName: 'JUPITER-8',
  badgeColor: '#F97316',
  description:
    'Flagship 80s analog polysynth with Dual VCOs, Cross-Mod, Unison Spread, 12/24dB VCF & Dual ADSR.',
  createDefaultParams(): Jupiter8Params {
    return {
      vco1Wave: 'sawtooth',
      vco1Range: 0,
      vco2Wave: 'sawtooth',
      vco2Semis: 0,
      vco2Detune: 12,
      vcoMix: 0.5,
      crossMod: 0,
      unisonSpread: 0.45,
      hpfCutoff: 40,
      filterSlope: '24dB',
      cutoff: 2200,
      resonance: 0.25,
      env1Amt: 0.55,
      keyFollow: 0.45,
      lfoRate: 2.2,
      lfoToFilter: 0.06,
      lfoToPitch: 0.04,
      env1Attack: 0.025,
      env1Decay: 0.65,
      env1Sustain: 0.45,
      env1Release: 0.45,
      env2Attack: 0.02,
      env2Decay: 0.55,
      env2Sustain: 0.72,
      env2Release: 0.48,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'JP-8 Cutoff', min: 40, max: 16000, defaultValue: 2200, unit: 'Hz' },
    { key: 'resonance', label: 'JP-8 Res', min: 0.5, max: 16, defaultValue: 3.5, unit: 'Q' },
    { key: 'fmDirt', label: 'Cross Mod', min: 0, max: 1, defaultValue: 0 },
    { key: 'ampDecay', label: 'ENV-2 Decay', min: 0.03, max: 2.5, defaultValue: 0.55, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Jupiter8Params): void {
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
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    const p: Jupiter8Params = {
      vco1Wave: rawParams?.vco1Wave ?? 'sawtooth',
      vco1Range: rawParams?.vco1Range ?? 0,
      vco2Wave: rawParams?.vco2Wave ?? 'sawtooth',
      vco2Semis: rawParams?.vco2Semis ?? 0,
      vco2Detune: rawParams?.vco2Detune ?? 12,
      vcoMix: rawParams?.vcoMix ?? 0.5,
      crossMod: rawParams?.crossMod ?? 0,
      unisonSpread: rawParams?.unisonSpread ?? 0.45,
      hpfCutoff: rawParams?.hpfCutoff ?? 40,
      filterSlope: rawParams?.filterSlope ?? '24dB',
      cutoff: rawParams?.cutoff ?? 2200,
      resonance: rawParams?.resonance ?? 0.25,
      env1Amt: rawParams?.env1Amt ?? 0.55,
      keyFollow: rawParams?.keyFollow ?? 0.45,
      lfoRate: rawParams?.lfoRate ?? 2.2,
      lfoToFilter: rawParams?.lfoToFilter ?? 0.06,
      lfoToPitch: rawParams?.lfoToPitch ?? 0.04,
      env1Attack: rawParams?.env1Attack ?? 0.025,
      env1Decay: rawParams?.env1Decay ?? 0.65,
      env1Sustain: rawParams?.env1Sustain ?? 0.45,
      env1Release: rawParams?.env1Release ?? 0.45,
      env2Attack: rawParams?.env2Attack ?? 0.02,
      env2Decay: rawParams?.env2Decay ?? 0.55,
      env2Sustain: rawParams?.env2Sustain ?? 0.72,
      env2Release: rawParams?.env2Release ?? 0.48,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effRes =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.resonance;
    const effCrossMod =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.crossMod;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.5, Math.max(0.03, overrides.ampDecay))
        : p.env2Decay;

    const atk2 = Math.max(0.002, p.env2Attack);
    const dec2 = Math.max(0.03, effDecay);
    const sus2 = isTied ? Math.max(0.7, p.env2Sustain) : Math.max(0.001, p.env2Sustain);
    const rel2 = Math.max(0.03, p.env2Release);

    const noteOffTime = startTime + Math.max(gateDurationSec, atk2 + 0.02);
    const stopAt = noteOffTime + Math.max(rel2, p.env1Release) + 0.04;

    // HPF -> 12dB or 24dB VCF -> VCA
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(Math.max(20, p.hpfCutoff), startTime);

    const lp1 = ctx.createBiquadFilter();
    const lp2 = p.filterSlope === '24dB' ? ctx.createBiquadFilter() : null;
    lp1.type = 'lowpass';
    if (lp2) lp2.type = 'lowpass';

    const keyRatio = Math.pow(Math.max(40, baseFreq) / 261.63, p.keyFollow);
    const floorHz = Math.min(15500, Math.max(40, effCutoff * keyRatio));
    const peakHz = Math.min(
      17500,
      Math.max(45, floorHz + p.env1Amt * 6500 * (0.45 + 0.55 * velocity))
    );
    const susHz = Math.max(45, floorHz + (peakHz - floorHz) * p.env1Sustain);

    lp1.Q.setValueAtTime(0.7 + effRes * 11.5, startTime);
    if (lp2) lp2.Q.setValueAtTime(0.6 + effRes * 3.5, startTime);

    const fAtk = Math.max(0.002, p.env1Attack);
    const fDec = Math.max(0.03, p.env1Decay);
    for (const f of lp2 ? [lp1, lp2] : [lp1]) {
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
    const peakGain = 0.22 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + atk2);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * sus2),
      Math.min(noteOffTime, startTime + atk2 + dec2)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * sus2), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + rel2);

    hpf.connect(lp1);
    const vcfTail: AudioNode = lp2 ? (lp1.connect(lp2), lp2) : lp1;
    vcfTail.connect(vca);
    vca.connect(destination);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [hpf, lp1, vca];
    if (lp2) extraNodes.push(lp2);

    // Optional LFO
    let lfoPitchGain: GainNode | null = null;
    if (p.lfoToFilter > 0.01 || p.lfoToPitch > 0.01) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(Math.max(0.2, p.lfoRate), startTime);
      if (p.lfoToFilter > 0.01) {
        const gF = ctx.createGain();
        gF.gain.setValueAtTime(p.lfoToFilter * 1500, startTime);
        lfo.connect(gF);
        gF.connect(lp1.frequency);
        if (lp2) gF.connect(lp2.frequency);
        extraNodes.push(gF);
      }
      if (p.lfoToPitch > 0.01) {
        lfoPitchGain = ctx.createGain();
        lfoPitchGain.gain.setValueAtTime(p.lfoToPitch * 40, startTime);
        lfo.connect(lfoPitchGain);
        extraNodes.push(lfoPitchGain);
      }
      registerOsc(lfo);
      sources.push(lfo);
    }

    const vco1Level = Math.max(0, 1 - p.vcoMix);
    const vco2Level = Math.max(0, p.vcoMix);
    const unisonLayers = p.unisonSpread > 0.1 ? 2 : 1;

    const vco1Oscs: OscillatorNode[] = [];
    const vco1Hz = Math.max(18, baseFreq * Math.pow(2, p.vco1Range / 12));
    if (vco1Level > 0.01) {
      for (let u = 0; u < unisonLayers; u++) {
        const osc1 = ctx.createOscillator();
        const g1 = ctx.createGain();
        osc1.type = p.vco1Wave;
        osc1.frequency.setValueAtTime(vco1Hz, startTime);
        const det = unisonLayers > 1 ? (u === 0 ? -1 : 1) * p.unisonSpread * 16 : 0;
        osc1.detune.setValueAtTime(det + slopCents, startTime);
        if (lfoPitchGain) lfoPitchGain.connect(osc1.detune);
        g1.gain.setValueAtTime((vco1Level * 0.72) / Math.sqrt(unisonLayers), startTime);
        osc1.connect(g1);
        g1.connect(hpf);
        registerOsc(osc1);
        sources.push(osc1);
        vco1Oscs.push(osc1);
        extraNodes.push(g1);
      }
    }

    const vco2Hz = Math.max(18, baseFreq * Math.pow(2, (p.vco1Range + p.vco2Semis) / 12));
    if (vco2Level > 0.01 || effCrossMod > 0.01) {
      const osc2 = ctx.createOscillator();
      osc2.type = p.vco2Wave;
      osc2.frequency.setValueAtTime(vco2Hz, startTime);
      osc2.detune.setValueAtTime(p.vco2Detune + slopCents, startTime);
      if (lfoPitchGain) lfoPitchGain.connect(osc2.detune);

      if (vco2Level > 0.01) {
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(vco2Level * 0.72, startTime);
        osc2.connect(g2);
        g2.connect(hpf);
        extraNodes.push(g2);
      }

      if (effCrossMod > 0.01) {
        for (const o1 of vco1Oscs) {
          const fmG = ctx.createGain();
          fmG.gain.setValueAtTime(effCrossMod * vco1Hz * 2.2, startTime);
          osc2.connect(fmG);
          fmG.connect(o1.frequency);
          extraNodes.push(fmG);
        }
      }

      registerOsc(osc2);
      sources.push(osc2);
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
