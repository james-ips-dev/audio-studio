/**
 * src/instruments/groovebox/audio/synthModules/ArpOdysseyModule.ts
 *
 * Web Audio synthesis clone of the ARP Odyssey Synthesizer.
 * Features Dual VCOs, Ring Modulator, Noise, HPF + Switchable MkI/MkII/MkIII VCF,
 * LFO, AR + ADSR Envelopes, and Portamento.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type ArpFilterRev = 'mk1' | 'mk2' | 'mk3';
export type ArpSkin = 'rev3' | 'rev1' | 'rev2';

export interface ArpOdysseyParams {
  skin: ArpSkin;
  // VCOs & Ring Mod
  vco1Wave: 'sawtooth' | 'square';
  vco1Octave: -1 | 0 | 1;
  vco1Level: number;
  vco2Wave: 'sawtooth' | 'square';
  vco2Semis: number; // -12..+12
  vco2Fine: number; // -50..+50 cents
  vco2Level: number;
  ringModLevel: number; // 0..1
  noiseLevel: number; // 0..1
  // HPF & 3-Rev VCF
  filterRev: ArpFilterRev;
  hpfCutoff: number; // 20..1200 Hz
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  adsrToFilter: number; // 0..1
  // LFO
  lfoRate: number; // 0.2..18 Hz
  lfoToFilter: number; // 0..1
  lfoToPitch: number; // 0..1
  // AR & ADSR
  arAttack: number;
  arRelease: number;
  adsrAttack: number;
  adsrDecay: number;
  adsrSustain: number;
  adsrRelease: number;
  portamentoMs: number;
}

function makeArpSaturation(rev: ArpFilterRev): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = rev === 'mk3' ? 3.2 : rev === 'mk2' ? 2.1 : 1.4;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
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

export const ArpOdysseyModule: SynthModule<ArpOdysseyParams> = {
  id: 'arp-odyssey',
  name: 'ARP Odyssey',
  shortName: 'ARP ODYSSEY',
  badgeColor: '#F97316',
  description:
    'Classic 70s duophonic/monosynth with Dual VCOs, Ring Mod, HPF, MkI/II/III VCF & AR/ADSR envelopes.',
  createDefaultParams(): ArpOdysseyParams {
    return {
      skin: 'rev3',
      vco1Wave: 'sawtooth',
      vco1Octave: 0,
      vco1Level: 0.85,
      vco2Wave: 'square',
      vco2Semis: 0,
      vco2Fine: 10,
      vco2Level: 0.72,
      ringModLevel: 0,
      noiseLevel: 0.04,
      filterRev: 'mk2',
      hpfCutoff: 40,
      cutoff: 1200,
      resonance: 0.42,
      adsrToFilter: 0.68,
      lfoRate: 4.2,
      lfoToFilter: 0.06,
      lfoToPitch: 0,
      arAttack: 0.005,
      arRelease: 0.25,
      adsrAttack: 0.004,
      adsrDecay: 0.38,
      adsrSustain: 0.55,
      adsrRelease: 0.2,
      portamentoMs: 30,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'Odyssey VCF', min: 40, max: 16000, defaultValue: 1200, unit: 'Hz' },
    { key: 'resonance', label: 'Odyssey Res', min: 0.5, max: 18, defaultValue: 6.0, unit: 'Q' },
    { key: 'fmDirt', label: 'ADSR -> VCF', min: 0, max: 1, defaultValue: 0.68 },
    { key: 'ampDecay', label: 'ADSR Decay', min: 0.03, max: 2.2, defaultValue: 0.38, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: ArpOdysseyParams): void {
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

    const p: ArpOdysseyParams = {
      skin: rawParams?.skin ?? 'rev3',
      vco1Wave: rawParams?.vco1Wave ?? 'sawtooth',
      vco1Octave: rawParams?.vco1Octave ?? 0,
      vco1Level: rawParams?.vco1Level ?? 0.85,
      vco2Wave: rawParams?.vco2Wave ?? 'square',
      vco2Semis: rawParams?.vco2Semis ?? 0,
      vco2Fine: rawParams?.vco2Fine ?? 10,
      vco2Level: rawParams?.vco2Level ?? 0.72,
      ringModLevel: rawParams?.ringModLevel ?? 0,
      noiseLevel: rawParams?.noiseLevel ?? 0.04,
      filterRev: rawParams?.filterRev ?? 'mk2',
      hpfCutoff: rawParams?.hpfCutoff ?? 40,
      cutoff: rawParams?.cutoff ?? 1200,
      resonance: rawParams?.resonance ?? 0.42,
      adsrToFilter: rawParams?.adsrToFilter ?? 0.68,
      lfoRate: rawParams?.lfoRate ?? 4.2,
      lfoToFilter: rawParams?.lfoToFilter ?? 0.06,
      lfoToPitch: rawParams?.lfoToPitch ?? 0,
      arAttack: rawParams?.arAttack ?? 0.005,
      arRelease: rawParams?.arRelease ?? 0.25,
      adsrAttack: rawParams?.adsrAttack ?? 0.004,
      adsrDecay: rawParams?.adsrDecay ?? 0.38,
      adsrSustain: rawParams?.adsrSustain ?? 0.55,
      adsrRelease: rawParams?.adsrRelease ?? 0.2,
      portamentoMs: rawParams?.portamentoMs ?? 30,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effRes =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.resonance;
    const effEnv =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.adsrToFilter;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.2, Math.max(0.03, overrides.ampDecay))
        : p.adsrDecay;

    const prevFreq = prevMonophonicFreq || baseFreq;
    setLastMonophonicFreq(baseFreq);
    const glideSec =
      p.portamentoMs > 2 && (noteEvent.glide || p.portamentoMs > 12)
        ? p.portamentoMs / 1000
        : 0;

    const atk = Math.max(0.002, p.adsrAttack);
    const dec = Math.max(0.03, effDecay);
    const sus = isTied ? Math.max(0.7, p.adsrSustain) : Math.max(0.001, p.adsrSustain);
    const rel = Math.max(0.02, p.adsrRelease);

    const noteOffTime = startTime + Math.max(gateDurationSec, atk + 0.02);
    const stopAt = noteOffTime + Math.max(rel, p.arRelease) + 0.04;

    const mixerBus = ctx.createGain();
    mixerBus.gain.setValueAtTime(0.8, startTime);

    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(Math.max(20, p.hpfCutoff), startTime);

    const sat = ctx.createWaveShaper();
    sat.curve = makeArpSaturation(p.filterRev);

    const lp1 = ctx.createBiquadFilter();
    const lp2 = p.filterRev !== 'mk1' ? ctx.createBiquadFilter() : null;
    lp1.type = 'lowpass';
    if (lp2) lp2.type = 'lowpass';

    lp1.Q.setValueAtTime(0.7 + effRes * (p.filterRev === 'mk3' ? 14.0 : 11.5), startTime);
    if (lp2) lp2.Q.setValueAtTime(0.6 + effRes * 3.5, startTime);

    const floorHz = Math.min(15500, Math.max(40, effCutoff));
    const peakHz = Math.min(
      17500,
      Math.max(45, floorHz + effEnv * 6800 * (0.45 + 0.55 * velocity))
    );
    const susHz = Math.max(45, floorHz + (peakHz - floorHz) * sus);

    for (const flt of lp2 ? [lp1, lp2] : [lp1]) {
      flt.frequency.setValueAtTime(floorHz, startTime);
      flt.frequency.linearRampToValueAtTime(peakHz, startTime + atk);
      flt.frequency.exponentialRampToValueAtTime(
        susHz,
        Math.min(noteOffTime, startTime + atk + dec)
      );
      flt.frequency.setValueAtTime(susHz, noteOffTime);
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, floorHz), stopAt);
    }

    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.26 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + atk);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * sus),
      Math.min(noteOffTime, startTime + atk + dec)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * sus), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + rel);

    mixerBus.connect(hpf);
    hpf.connect(sat);
    sat.connect(lp1);
    const vcfTail: AudioNode = lp2 ? (lp1.connect(lp2), lp2) : lp1;
    vcfTail.connect(vca);
    vca.connect(destination);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [mixerBus, hpf, sat, lp1, vca];
    if (lp2) extraNodes.push(lp2);

    // LFO
    let lfoPitchGain: GainNode | null = null;
    if (p.lfoToFilter > 0.01 || p.lfoToPitch > 0.01) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(Math.max(0.2, p.lfoRate), startTime);
      if (p.lfoToFilter > 0.01) {
        const gF = ctx.createGain();
        gF.gain.setValueAtTime(p.lfoToFilter * 1600, startTime);
        lfo.connect(gF);
        gF.connect(lp1.frequency);
        if (lp2) gF.connect(lp2.frequency);
        extraNodes.push(gF);
      }
      if (p.lfoToPitch > 0.01) {
        lfoPitchGain = ctx.createGain();
        lfoPitchGain.gain.setValueAtTime(p.lfoToPitch * 55, startTime);
        lfo.connect(lfoPitchGain);
        extraNodes.push(lfoPitchGain);
      }
      registerOsc(lfo);
      sources.push(lfo);
    }

    const setupPitch = (osc: OscillatorNode, semis: number, fine: number) => {
      const mult = Math.pow(2, semis / 12);
      const targetHz = Math.max(18, baseFreq * mult);
      const startHz = Math.max(18, prevFreq * mult);
      if (glideSec > 0) {
        osc.frequency.setValueAtTime(startHz, startTime);
        osc.frequency.exponentialRampToValueAtTime(targetHz, startTime + glideSec);
      } else {
        osc.frequency.setValueAtTime(targetHz, startTime);
      }
      osc.detune.setValueAtTime(fine + slopCents, startTime);
      if (lfoPitchGain) lfoPitchGain.connect(osc.detune);
    };

    // VCO 1
    const vco1 = ctx.createOscillator();
    vco1.type = p.vco1Wave;
    setupPitch(vco1, p.vco1Octave * 12, 0);
    if (p.vco1Level > 0.01) {
      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(p.vco1Level * 0.65, startTime);
      vco1.connect(g1);
      g1.connect(mixerBus);
      extraNodes.push(g1);
    }
    registerOsc(vco1);
    sources.push(vco1);

    // VCO 2
    const vco2 = ctx.createOscillator();
    vco2.type = p.vco2Wave;
    setupPitch(vco2, p.vco1Octave * 12 + p.vco2Semis, p.vco2Fine);
    if (p.vco2Level > 0.01) {
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(p.vco2Level * 0.62, startTime);
      vco2.connect(g2);
      g2.connect(mixerBus);
      extraNodes.push(g2);
    }
    registerOsc(vco2);
    sources.push(vco2);

    // Ring Modulator (VCO1 amplitude-modulated by VCO2)
    if (p.ringModLevel > 0.01) {
      const ringCarrier = ctx.createGain();
      ringCarrier.gain.setValueAtTime(0, startTime);
      const modScale = ctx.createGain();
      modScale.gain.setValueAtTime(p.ringModLevel * 0.75, startTime);
      vco1.connect(ringCarrier);
      vco2.connect(modScale);
      modScale.connect(ringCarrier.gain);
      ringCarrier.connect(mixerBus);
      extraNodes.push(ringCarrier, modScale);
    }

    // Noise
    if (p.noiseLevel > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffers?.white ?? createNoiseBuffer(ctx, 1.5);
      noise.loop = true;
      const gN = ctx.createGain();
      gN.gain.setValueAtTime(p.noiseLevel * 0.45, startTime);
      noise.connect(gN);
      gN.connect(mixerBus);
      sources.push(noise);
      extraNodes.push(gN);
    }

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
  },
};
