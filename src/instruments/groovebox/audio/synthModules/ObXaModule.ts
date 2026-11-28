/**
 * src/instruments/groovebox/audio/synthModules/ObXaModule.ts
 *
 * Web Audio synthesis clone of the Oberheim OB-Xa Analog Polyphonic Synthesizer.
 * Features Dual VCOs, X-Mod, Stereo Voice Spread, Switchable 12dB/24dB VCF,
 * LFO, and Dual Filter/Loudness ADSR Envelopes.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type ObXaWave = 'sawtooth' | 'square' | 'triangle';

export interface ObXaParams {
  osc1Wave: ObXaWave;
  osc1Octave: -1 | 0 | 1;
  osc1Level: number;
  osc2Wave: ObXaWave;
  osc2Semis: number; // -12..+12
  osc2Detune: number; // -50..+50 cents
  osc2Level: number;
  xMod: number; // 0..1
  voiceSpread: number; // 0..1 (stereo width + detune)
  filterMode: '12dB' | '24dB';
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  filterEnvAmt: number; // -1..1
  lfoRate: number; // 0.2..16 Hz
  lfoToFilter: number; // 0..1
  filterAttack: number;
  filterDecay: number;
  filterSustain: number;
  filterRelease: number;
  ampAttack: number;
  ampDecay: number;
  ampSustain: number;
  ampRelease: number;
}

export const ObXaModule: SynthModule<ObXaParams> = {
  id: 'oberheim-obxa',
  name: 'Oberheim OB-Xa',
  shortName: 'OB-Xa',
  badgeColor: '#0284C7',
  description:
    'Massive 80s analog polysynth with Dual VCOs, Stereo Voice Spread, 12dB/24dB Filter & Dual ADSR.',
  createDefaultParams(): ObXaParams {
    return {
      osc1Wave: 'sawtooth',
      osc1Octave: 0,
      osc1Level: 0.88,
      osc2Wave: 'sawtooth',
      osc2Semis: 0,
      osc2Detune: 14,
      osc2Level: 0.85,
      xMod: 0,
      voiceSpread: 0.72,
      filterMode: '12dB',
      cutoff: 2400,
      resonance: 0.24,
      filterEnvAmt: 0.55,
      lfoRate: 1.8,
      lfoToFilter: 0.06,
      filterAttack: 0.015,
      filterDecay: 0.55,
      filterSustain: 0.52,
      filterRelease: 0.42,
      ampAttack: 0.012,
      ampDecay: 0.55,
      ampSustain: 0.78,
      ampRelease: 0.45,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'OB-Xa Cutoff', min: 40, max: 16000, defaultValue: 2400, unit: 'Hz' },
    { key: 'resonance', label: 'OB-Xa Res', min: 0.5, max: 16, defaultValue: 3.4, unit: 'Q' },
    { key: 'fmDirt', label: 'X-Mod', min: 0, max: 1, defaultValue: 0 },
    { key: 'ampDecay', label: 'Amp Decay', min: 0.03, max: 2.5, defaultValue: 0.55, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: ObXaParams): void {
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

    const p: ObXaParams = {
      osc1Wave: rawParams?.osc1Wave ?? 'sawtooth',
      osc1Octave: rawParams?.osc1Octave ?? 0,
      osc1Level: rawParams?.osc1Level ?? 0.88,
      osc2Wave: rawParams?.osc2Wave ?? 'sawtooth',
      osc2Semis: rawParams?.osc2Semis ?? 0,
      osc2Detune: rawParams?.osc2Detune ?? 14,
      osc2Level: rawParams?.osc2Level ?? 0.85,
      xMod: rawParams?.xMod ?? 0,
      voiceSpread: rawParams?.voiceSpread ?? 0.72,
      filterMode: rawParams?.filterMode ?? '12dB',
      cutoff: rawParams?.cutoff ?? 2400,
      resonance: rawParams?.resonance ?? 0.24,
      filterEnvAmt: rawParams?.filterEnvAmt ?? 0.55,
      lfoRate: rawParams?.lfoRate ?? 1.8,
      lfoToFilter: rawParams?.lfoToFilter ?? 0.06,
      filterAttack: rawParams?.filterAttack ?? 0.015,
      filterDecay: rawParams?.filterDecay ?? 0.55,
      filterSustain: rawParams?.filterSustain ?? 0.52,
      filterRelease: rawParams?.filterRelease ?? 0.42,
      ampAttack: rawParams?.ampAttack ?? 0.012,
      ampDecay: rawParams?.ampDecay ?? 0.55,
      ampSustain: rawParams?.ampSustain ?? 0.78,
      ampRelease: rawParams?.ampRelease ?? 0.45,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effRes =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.resonance;
    const effXMod =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.xMod;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.5, Math.max(0.03, overrides.ampDecay))
        : p.ampDecay;

    const atk = Math.max(0.002, p.ampAttack);
    const dec = Math.max(0.03, effDecay);
    const sus = isTied ? Math.max(0.72, p.ampSustain) : Math.max(0.001, p.ampSustain);
    const rel = Math.max(0.03, p.ampRelease);

    const noteOffTime = startTime + Math.max(gateDurationSec, atk + 0.02);
    const stopAt = noteOffTime + Math.max(rel, p.filterRelease) + 0.04;

    const lp1 = ctx.createBiquadFilter();
    const lp2 = p.filterMode === '24dB' ? ctx.createBiquadFilter() : null;
    lp1.type = 'lowpass';
    if (lp2) lp2.type = 'lowpass';

    const floorHz = Math.min(15500, Math.max(40, effCutoff));
    const peakHz = Math.min(
      17500,
      Math.max(45, floorHz + p.filterEnvAmt * 6500 * (0.45 + 0.55 * velocity))
    );
    const susHz = Math.max(45, floorHz + (peakHz - floorHz) * p.filterSustain);

    lp1.Q.setValueAtTime(0.7 + effRes * 11.5, startTime);
    if (lp2) lp2.Q.setValueAtTime(0.6 + effRes * 3.5, startTime);

    const fAtk = Math.max(0.002, p.filterAttack);
    const fDec = Math.max(0.03, p.filterDecay);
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
    const peakGain = 0.23 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + atk);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * sus),
      Math.min(noteOffTime, startTime + atk + dec)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * sus), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + rel);

    // Subtle per-voice Oberheim stereo pan spread
    const panner = ctx.createStereoPanner();
    const panAmt = (Math.random() * 2 - 1) * p.voiceSpread * 0.75;
    panner.pan.setValueAtTime(panAmt, startTime);

    const vcfTail: AudioNode = lp2 ? (lp1.connect(lp2), lp2) : lp1;
    vcfTail.connect(vca);
    vca.connect(panner);
    panner.connect(destination);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [lp1, vca, panner];
    if (lp2) extraNodes.push(lp2);

    // LFO -> Filter
    if (p.lfoToFilter > 0.01) {
      const lfo = ctx.createOscillator();
      const gF = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(Math.max(0.2, p.lfoRate), startTime);
      gF.gain.setValueAtTime(p.lfoToFilter * 1600, startTime);
      lfo.connect(gF);
      gF.connect(lp1.frequency);
      if (lp2) gF.connect(lp2.frequency);
      registerOsc(lfo);
      sources.push(lfo);
      extraNodes.push(gF);
    }

    // OSC 1 (with stereo/detune spread)
    const osc1List: OscillatorNode[] = [];
    const osc1Hz = Math.max(18, baseFreq * Math.pow(2, p.osc1Octave));
    if (p.osc1Level > 0.01) {
      const layers = p.voiceSpread > 0.15 ? 2 : 1;
      for (let i = 0; i < layers; i++) {
        const osc1 = ctx.createOscillator();
        const g1 = ctx.createGain();
        osc1.type = p.osc1Wave;
        osc1.frequency.setValueAtTime(osc1Hz, startTime);
        const det = layers > 1 ? (i === 0 ? -1 : 1) * p.voiceSpread * 16 : 0;
        osc1.detune.setValueAtTime(det + slopCents, startTime);
        g1.gain.setValueAtTime((p.osc1Level * 0.65) / Math.sqrt(layers), startTime);
        osc1.connect(g1);
        g1.connect(lp1);
        registerOsc(osc1);
        sources.push(osc1);
        osc1List.push(osc1);
        extraNodes.push(g1);
      }
    }

    // OSC 2 + X-Mod
    const osc2Hz = Math.max(18, osc1Hz * Math.pow(2, p.osc2Semis / 12));
    if (p.osc2Level > 0.01 || effXMod > 0.01) {
      const osc2 = ctx.createOscillator();
      osc2.type = p.osc2Wave;
      osc2.frequency.setValueAtTime(osc2Hz, startTime);
      osc2.detune.setValueAtTime(p.osc2Detune + slopCents, startTime);

      if (p.osc2Level > 0.01) {
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(p.osc2Level * 0.65, startTime);
        osc2.connect(g2);
        g2.connect(lp1);
        extraNodes.push(g2);
      }

      if (effXMod > 0.01) {
        for (const o1 of osc1List) {
          const fmG = ctx.createGain();
          fmG.gain.setValueAtTime(effXMod * osc1Hz * 1.9, startTime);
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
