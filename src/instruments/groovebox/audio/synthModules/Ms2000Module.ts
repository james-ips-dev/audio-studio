/**
 * src/instruments/groovebox/audio/synthModules/Ms2000Module.ts
 *
 * Web Audio synthesis clone of the Korg MS2000 Virtual Analog Synthesizer.
 * Features Dual Oscillators (including DWGS metallic/organ harmonic wave + Cross-FM/Ring),
 * 4-mode Filter (24dB LP, 12dB LP, 12dB BP, 12dB HP), Distortion,
 * Dual ADSR Envelopes, LFO, and Stereo Mod Delay.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type Ms2000Osc1Wave = 'sawtooth' | 'square' | 'triangle' | 'dwgs';
export type Ms2000Osc2Wave = 'sawtooth' | 'square' | 'triangle';
export type Ms2000FilterType = 'lp24' | 'lp12' | 'bp12' | 'hp12';
export type Ms2000ModMode = 'off' | 'cross' | 'ring';

export interface Ms2000Params {
  // Oscillators
  osc1Wave: Ms2000Osc1Wave;
  osc1DetuneSpread: number; // 0..1 (unison/detune richness)
  osc1Level: number;
  osc2Wave: Ms2000Osc2Wave;
  osc2Semis: number; // -24..+24
  osc2Fine: number; // -50..+50 cents
  osc2ModMode: Ms2000ModMode;
  osc2ModDepth: number; // 0..1
  osc2Level: number;
  noiseLevel: number;
  // Filter
  filterType: Ms2000FilterType;
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  env1Depth: number; // -1..1
  drive: number; // 0..1
  // LFO
  lfoRate: number; // 0.2..20 Hz
  lfoToFilter: number; // 0..1
  // Envelopes (EG1 = Filter, EG2 = Amp)
  eg1Attack: number;
  eg1Decay: number;
  eg1Sustain: number;
  eg2Attack: number;
  eg2Decay: number;
  eg2Sustain: number;
  eg2Release: number;
  // Stereo Mod Delay
  delayMix: number; // 0..0.7
  delayTimeMs: number; // 60..500 ms
}

function makeMs2000DriveCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = 1 + drive * 12;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

function createDwgsWave(ctx: AudioContext): PeriodicWave {
  // Classic Korg DWGS glassy bell/organ harmonic spectrum
  const real = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const imag = new Float32Array([0, 1.0, 0.55, 0.35, 0.12, 0.28, 0.08, 0.18, 0.1]);
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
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

export const Ms2000Module: SynthModule<Ms2000Params> = {
  id: 'korg-ms2000',
  name: 'Korg MS2000 Virtual Analog',
  shortName: 'MS2000',
  badgeColor: '#06B6D4',
  description:
    'Late-90s Virtual Analog synth with DWGS wave, Cross-FM/Ring, 4-mode Filter, Drive & Stereo Delay.',
  createDefaultParams(): Ms2000Params {
    return {
      osc1Wave: 'sawtooth',
      osc1DetuneSpread: 0.35,
      osc1Level: 0.85,
      osc2Wave: 'square',
      osc2Semis: 0,
      osc2Fine: 10,
      osc2ModMode: 'off',
      osc2ModDepth: 0.25,
      osc2Level: 0.65,
      noiseLevel: 0.04,
      filterType: 'lp24',
      cutoff: 1800,
      resonance: 0.35,
      env1Depth: 0.58,
      drive: 0.15,
      lfoRate: 3.2,
      lfoToFilter: 0.08,
      eg1Attack: 0.008,
      eg1Decay: 0.45,
      eg1Sustain: 0.25,
      eg2Attack: 0.005,
      eg2Decay: 0.42,
      eg2Sustain: 0.62,
      eg2Release: 0.28,
      delayMix: 0.25,
      delayTimeMs: 220,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'MS2000 Cutoff', min: 40, max: 16000, defaultValue: 1800, unit: 'Hz' },
    { key: 'resonance', label: 'MS2000 Res', min: 0.5, max: 18, defaultValue: 5.0, unit: 'Q' },
    { key: 'fmDirt', label: 'EG1 / Mod', min: 0, max: 1, defaultValue: 0.58 },
    { key: 'ampDecay', label: 'EG2 Decay', min: 0.03, max: 2.5, defaultValue: 0.42, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Ms2000Params): void {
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

    const p: Ms2000Params = {
      osc1Wave: rawParams?.osc1Wave ?? 'sawtooth',
      osc1DetuneSpread: rawParams?.osc1DetuneSpread ?? 0.35,
      osc1Level: rawParams?.osc1Level ?? 0.85,
      osc2Wave: rawParams?.osc2Wave ?? 'square',
      osc2Semis: rawParams?.osc2Semis ?? 0,
      osc2Fine: rawParams?.osc2Fine ?? 10,
      osc2ModMode: rawParams?.osc2ModMode ?? 'off',
      osc2ModDepth: rawParams?.osc2ModDepth ?? 0.25,
      osc2Level: rawParams?.osc2Level ?? 0.65,
      noiseLevel: rawParams?.noiseLevel ?? 0.04,
      filterType: rawParams?.filterType ?? 'lp24',
      cutoff: rawParams?.cutoff ?? 1800,
      resonance: rawParams?.resonance ?? 0.35,
      env1Depth: rawParams?.env1Depth ?? 0.58,
      drive: rawParams?.drive ?? 0.15,
      lfoRate: rawParams?.lfoRate ?? 3.2,
      lfoToFilter: rawParams?.lfoToFilter ?? 0.08,
      eg1Attack: rawParams?.eg1Attack ?? 0.008,
      eg1Decay: rawParams?.eg1Decay ?? 0.45,
      eg1Sustain: rawParams?.eg1Sustain ?? 0.25,
      eg2Attack: rawParams?.eg2Attack ?? 0.005,
      eg2Decay: rawParams?.eg2Decay ?? 0.42,
      eg2Sustain: rawParams?.eg2Sustain ?? 0.62,
      eg2Release: rawParams?.eg2Release ?? 0.28,
      delayMix: rawParams?.delayMix ?? 0.25,
      delayTimeMs: rawParams?.delayTimeMs ?? 220,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effRes =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.resonance;
    const effEnv1 =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(-1, overrides.fmDepth))
        : p.env1Depth;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.5, Math.max(0.03, overrides.ampDecay))
        : p.eg2Decay;

    const atk2 = Math.max(0.002, p.eg2Attack);
    const dec2 = Math.max(0.03, effDecay);
    const sus2 = isTied ? Math.max(0.7, p.eg2Sustain) : Math.max(0.001, p.eg2Sustain);
    const rel2 = Math.max(0.02, p.eg2Release);

    const noteOffTime = startTime + Math.max(gateDurationSec, atk2 + 0.02);
    const delayTail = p.delayMix > 0.02 ? 0.55 : 0;
    const stopAt = noteOffTime + rel2 + delayTail + 0.04;

    const mixerBus = ctx.createGain();
    mixerBus.gain.setValueAtTime(0.8, startTime);

    const f1 = ctx.createBiquadFilter();
    const f2 = p.filterType === 'lp24' ? ctx.createBiquadFilter() : null;

    const biquadType: BiquadFilterType =
      p.filterType === 'bp12'
        ? 'bandpass'
        : p.filterType === 'hp12'
          ? 'highpass'
          : 'lowpass';
    f1.type = biquadType;
    if (f2) f2.type = 'lowpass';

    f1.Q.setValueAtTime(0.7 + effRes * 12.0, startTime);
    if (f2) f2.Q.setValueAtTime(0.6 + effRes * 3.5, startTime);

    const floorHz = Math.min(15500, Math.max(40, effCutoff));
    const peakHz = Math.min(
      17500,
      Math.max(45, floorHz + effEnv1 * 6500 * (0.45 + 0.55 * velocity))
    );
    const susHz = Math.max(45, floorHz + (peakHz - floorHz) * p.eg1Sustain);

    const fAtk = Math.max(0.002, p.eg1Attack);
    const fDec = Math.max(0.03, p.eg1Decay);
    for (const flt of f2 ? [f1, f2] : [f1]) {
      flt.frequency.setValueAtTime(floorHz, startTime);
      flt.frequency.linearRampToValueAtTime(peakHz, startTime + fAtk);
      flt.frequency.exponentialRampToValueAtTime(
        susHz,
        Math.min(noteOffTime, startTime + fAtk + fDec)
      );
      flt.frequency.setValueAtTime(susHz, noteOffTime);
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, floorHz), noteOffTime + rel2);
    }

    const shaper = p.drive > 0.02 ? ctx.createWaveShaper() : null;
    if (shaper) {
      shaper.curve = makeMs2000DriveCurve(p.drive);
    }

    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.24 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + atk2);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * sus2),
      Math.min(noteOffTime, startTime + atk2 + dec2)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * sus2), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + rel2);

    mixerBus.connect(f1);
    const filterOut: AudioNode = f2 ? (f1.connect(f2), f2) : f1;
    if (shaper) {
      filterOut.connect(shaper);
      shaper.connect(vca);
    } else {
      filterOut.connect(vca);
    }

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [mixerBus, f1, vca];
    if (f2) extraNodes.push(f2);
    if (shaper) extraNodes.push(shaper);

    // Output + Optional Stereo Mod Delay
    if (p.delayMix > 0.02) {
      const dry = ctx.createGain();
      dry.gain.setValueAtTime(1.0, startTime);
      vca.connect(dry);
      dry.connect(destination);

      const dlyL = ctx.createDelay(0.6);
      const dlyR = ctx.createDelay(0.6);
      const tSec = Math.max(0.05, Math.min(0.5, p.delayTimeMs / 1000));
      dlyL.delayTime.setValueAtTime(tSec, startTime);
      dlyR.delayTime.setValueAtTime(tSec * 1.33, startTime);

      const wetL = ctx.createGain();
      const wetR = ctx.createGain();
      wetL.gain.setValueAtTime(p.delayMix * 0.65, startTime);
      wetR.gain.setValueAtTime(p.delayMix * 0.5, startTime);

      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.setValueAtTime(-0.7, startTime);
      panR.pan.setValueAtTime(0.7, startTime);

      vca.connect(dlyL);
      vca.connect(dlyR);
      dlyL.connect(wetL);
      dlyR.connect(wetR);
      wetL.connect(panL);
      wetR.connect(panR);
      panL.connect(destination);
      panR.connect(destination);

      extraNodes.push(dry, dlyL, dlyR, wetL, wetR, panL, panR);
    } else {
      vca.connect(destination);
    }

    // LFO -> Filter
    if (p.lfoToFilter > 0.01) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(Math.max(0.2, p.lfoRate), startTime);
      lfoGain.gain.setValueAtTime(p.lfoToFilter * 1800, startTime);
      lfo.connect(lfoGain);
      lfoGain.connect(f1.frequency);
      if (f2) lfoGain.connect(f2.frequency);
      registerOsc(lfo);
      sources.push(lfo);
      extraNodes.push(lfoGain);
    }

    // OSC 1 (with optional Dual-Voice Unison Detune Spread)
    const osc1List: OscillatorNode[] = [];
    if (p.osc1Level > 0.01) {
      const count = p.osc1DetuneSpread > 0.08 ? 2 : 1;
      const dwgsWave = p.osc1Wave === 'dwgs' ? createDwgsWave(ctx) : null;
      for (let i = 0; i < count; i++) {
        const osc1 = ctx.createOscillator();
        const g1 = ctx.createGain();
        if (dwgsWave) {
          osc1.setPeriodicWave(dwgsWave);
        } else {
          osc1.type = p.osc1Wave as OscillatorType;
        }
        osc1.frequency.setValueAtTime(Math.max(18, baseFreq), startTime);
        const spread =
          count > 1 ? (i === 0 ? -1 : 1) * p.osc1DetuneSpread * 18 : 0;
        osc1.detune.setValueAtTime(spread + slopCents, startTime);
        g1.gain.setValueAtTime((p.osc1Level * 0.65) / Math.sqrt(count), startTime);
        osc1.connect(g1);
        g1.connect(mixerBus);
        registerOsc(osc1);
        sources.push(osc1);
        osc1List.push(osc1);
        extraNodes.push(g1);
      }
    }

    // OSC 2 (Audio + Cross-FM / Ring-style AM)
    if (p.osc2Level > 0.01 || p.osc2ModMode !== 'off') {
      const osc2 = ctx.createOscillator();
      osc2.type = p.osc2Wave;
      const osc2Hz = Math.max(18, baseFreq * Math.pow(2, p.osc2Semis / 12));
      osc2.frequency.setValueAtTime(osc2Hz, startTime);
      osc2.detune.setValueAtTime(p.osc2Fine + slopCents, startTime);

      if (p.osc2Level > 0.01) {
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(p.osc2Level * 0.6, startTime);
        osc2.connect(g2);
        g2.connect(mixerBus);
        extraNodes.push(g2);
      }

      if (p.osc2ModMode === 'cross' && p.osc2ModDepth > 0.01) {
        for (const o1 of osc1List) {
          const fmG = ctx.createGain();
          fmG.gain.setValueAtTime(p.osc2ModDepth * baseFreq * 2.2, startTime);
          osc2.connect(fmG);
          fmG.connect(o1.frequency);
          extraNodes.push(fmG);
        }
      } else if (p.osc2ModMode === 'ring' && p.osc2ModDepth > 0.01) {
        const ringG = ctx.createGain();
        ringG.gain.setValueAtTime(p.osc2ModDepth * 0.45, startTime);
        osc2.connect(ringG);
        ringG.connect(mixerBus.gain);
        extraNodes.push(ringG);
      }

      registerOsc(osc2);
      sources.push(osc2);
    }

    // NOISE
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
