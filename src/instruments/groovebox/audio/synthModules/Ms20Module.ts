/**
 * src/instruments/groovebox/audio/synthModules/Ms20Module.ts
 *
 * Web Audio synthesis clone of the Korg MS-20 Semi-Modular Monosynth.
 * Features Dual VCOs, series Korg-35 style resonant HPF + LPF,
 * MG (LFO), EG1 & EG2 envelopes, Portamento, and dynamic Patchbay routing.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type Ms20OutJack =
  | 'mg_tri'
  | 'eg1_out'
  | 'eg2_out'
  | 'noise_pink'
  | 'vco2_out';

export type Ms20InJack =
  | 'vco_freq'
  | 'vco2_freq'
  | 'hpf_cutoff'
  | 'lpf_cutoff'
  | 'total'
  | 'vca_gain';

export interface Ms20PatchCable {
  id: string;
  from: Ms20OutJack;
  to: Ms20InJack;
  color: string;
}

export interface Ms20Params {
  // VCO 1 & 2
  vco1Wave: 'triangle' | 'sawtooth' | 'square';
  vco1Octave: -1 | 0 | 1 | 2;
  vco1Level: number;
  vco2Wave: 'sawtooth' | 'square' | 'triangle';
  vco2Pitch: number; // -12..+12 semitones
  vco2Fine: number; // -50..+50 cents
  vco2Level: number;
  noiseLevel: number;
  // Series HPF -> LPF
  hpfCutoff: number; // 20..4000 Hz
  hpfPeak: number; // 0..1
  lpfCutoff: number; // 60..16000 Hz
  lpfPeak: number; // 0..1
  // Normalled Modulation
  mgRate: number; // 0.2..22 Hz
  mgWave: 'triangle' | 'sawtooth' | 'square';
  mgToCutoff: number; // 0..1
  mgToPitch: number; // 0..1
  eg2ToCutoff: number; // 0..1
  // EG 1 (Attack / Decay)
  eg1Attack: number;
  eg1Decay: number;
  // EG 2 (ADSR)
  eg2Attack: number;
  eg2Decay: number;
  eg2Sustain: number;
  eg2Release: number;
  portamentoMs: number;
  patches: Ms20PatchCable[];
}

function makeMs20GritCurve(): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * 2.4) / Math.tanh(2.4);
  }
  return curve;
}

function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 1.5): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.95 * b2 + w * 0.048;
    data[i] = (b0 + b1 + b2 + w * 0.18) * 1.4;
  }
  return buf;
}

export const Ms20Module: SynthModule<Ms20Params> = {
  id: 'korg-ms20',
  name: 'Korg MS-20 Semi-Modular',
  shortName: 'KORG MS-20',
  badgeColor: '#F59E0B',
  description:
    'Aggressive semi-modular monosynth with dual resonant HPF + LPF, EG1/EG2, MG & interactive Patchbay.',
  createDefaultParams(): Ms20Params {
    return {
      vco1Wave: 'sawtooth',
      vco1Octave: -1,
      vco1Level: 0.85,
      vco2Wave: 'square',
      vco2Pitch: 0,
      vco2Fine: 10,
      vco2Level: 0.72,
      noiseLevel: 0.05,
      hpfCutoff: 65,
      hpfPeak: 0.35,
      lpfCutoff: 1100,
      lpfPeak: 0.55,
      mgRate: 4.5,
      mgWave: 'triangle',
      mgToCutoff: 0.06,
      mgToPitch: 0,
      eg2ToCutoff: 0.62,
      eg1Attack: 0.005,
      eg1Decay: 0.25,
      eg2Attack: 0.004,
      eg2Decay: 0.38,
      eg2Sustain: 0.48,
      eg2Release: 0.18,
      portamentoMs: 20,
      patches: [],
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'MS-20 LPF', min: 60, max: 16000, defaultValue: 1100, unit: 'Hz' },
    { key: 'resonance', label: 'LPF Peak', min: 0.5, max: 18, defaultValue: 7.5, unit: 'Q' },
    { key: 'fmDirt', label: 'EG2 -> Cutoff', min: 0, max: 1, defaultValue: 0.62 },
    { key: 'ampDecay', label: 'EG2 Decay', min: 0.03, max: 2.2, defaultValue: 0.38, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Ms20Params): void {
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

    const p: Ms20Params = {
      vco1Wave: rawParams?.vco1Wave ?? 'sawtooth',
      vco1Octave: rawParams?.vco1Octave ?? -1,
      vco1Level: rawParams?.vco1Level ?? 0.85,
      vco2Wave: rawParams?.vco2Wave ?? 'square',
      vco2Pitch: rawParams?.vco2Pitch ?? 0,
      vco2Fine: rawParams?.vco2Fine ?? 10,
      vco2Level: rawParams?.vco2Level ?? 0.72,
      noiseLevel: rawParams?.noiseLevel ?? 0.05,
      hpfCutoff: rawParams?.hpfCutoff ?? 65,
      hpfPeak: rawParams?.hpfPeak ?? 0.35,
      lpfCutoff: rawParams?.lpfCutoff ?? 1100,
      lpfPeak: rawParams?.lpfPeak ?? 0.55,
      mgRate: rawParams?.mgRate ?? 4.5,
      mgWave: rawParams?.mgWave ?? 'triangle',
      mgToCutoff: rawParams?.mgToCutoff ?? 0.06,
      mgToPitch: rawParams?.mgToPitch ?? 0,
      eg2ToCutoff: rawParams?.eg2ToCutoff ?? 0.62,
      eg1Attack: rawParams?.eg1Attack ?? 0.005,
      eg1Decay: rawParams?.eg1Decay ?? 0.25,
      eg2Attack: rawParams?.eg2Attack ?? 0.004,
      eg2Decay: rawParams?.eg2Decay ?? 0.38,
      eg2Sustain: rawParams?.eg2Sustain ?? 0.48,
      eg2Release: rawParams?.eg2Release ?? 0.18,
      portamentoMs: rawParams?.portamentoMs ?? 20,
      patches: Array.isArray(rawParams?.patches) ? rawParams.patches : [],
    };

    const effLpfCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(60, overrides.cutoff))
        : p.lpfCutoff;
    const effLpfPeak =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.lpfPeak;
    const effEg2Cutoff =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.eg2ToCutoff;
    const effEg2Decay =
      overrides.ampDecay !== undefined
        ? Math.min(2.2, Math.max(0.03, overrides.ampDecay))
        : p.eg2Decay;

    const prevFreq = prevMonophonicFreq || baseFreq;
    setLastMonophonicFreq(baseFreq);
    const glideSec =
      p.portamentoMs > 2 && (noteEvent.glide || p.portamentoMs > 12)
        ? p.portamentoMs / 1000
        : 0;

    const atk2 = Math.max(0.002, p.eg2Attack);
    const dec2 = Math.max(0.03, effEg2Decay);
    const sus2 = isTied ? Math.max(0.7, p.eg2Sustain) : Math.max(0.001, p.eg2Sustain);
    const rel2 = Math.max(0.02, p.eg2Release);
    const noteOffTime = startTime + Math.max(gateDurationSec, atk2 + 0.02);
    const stopAt = noteOffTime + rel2 + 0.04;

    // Series Korg-35 Resonant HPF -> Grit -> Resonant LPF
    const mixerBus = ctx.createGain();
    mixerBus.gain.setValueAtTime(0.82, startTime);

    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(Math.max(20, p.hpfCutoff), startTime);
    hpf.Q.setValueAtTime(0.7 + p.hpfPeak * 12.0, startTime);

    const grit = ctx.createWaveShaper();
    grit.curve = makeMs20GritCurve();

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.Q.setValueAtTime(0.7 + effLpfPeak * 14.5, startTime);

    const lpfFloor = Math.min(15500, Math.max(60, effLpfCutoff));
    const lpfPeakHz = Math.min(
      17500,
      Math.max(65, lpfFloor + effEg2Cutoff * 6500 * (0.45 + 0.55 * velocity))
    );
    const lpfSusHz = Math.max(65, lpfFloor + (lpfPeakHz - lpfFloor) * sus2);

    lpf.frequency.setValueAtTime(lpfFloor, startTime);
    lpf.frequency.linearRampToValueAtTime(lpfPeakHz, startTime + atk2);
    lpf.frequency.exponentialRampToValueAtTime(
      lpfSusHz,
      Math.min(noteOffTime, startTime + atk2 + dec2)
    );
    lpf.frequency.setValueAtTime(lpfSusHz, noteOffTime);
    lpf.frequency.exponentialRampToValueAtTime(Math.max(60, lpfFloor), stopAt);

    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.25 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + atk2);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * sus2),
      Math.min(noteOffTime, startTime + atk2 + dec2)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * sus2), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + rel2);

    mixerBus.connect(hpf);
    hpf.connect(grit);
    grit.connect(lpf);
    lpf.connect(vca);
    vca.connect(destination);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [mixerBus, hpf, grit, lpf, vca];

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
    setupPitch(vco2, p.vco1Octave * 12 + p.vco2Pitch, p.vco2Fine);
    if (p.vco2Level > 0.01) {
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(p.vco2Level * 0.6, startTime);
      vco2.connect(g2);
      g2.connect(mixerBus);
      extraNodes.push(g2);
    }
    registerOsc(vco2);
    sources.push(vco2);

    // Pink Noise
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffers?.pink ?? createPinkNoiseBuffer(ctx, 1.5);
    noiseSrc.loop = true;
    if (p.noiseLevel > 0.01) {
      const gNoise = ctx.createGain();
      gNoise.gain.setValueAtTime(p.noiseLevel * 0.5, startTime);
      noiseSrc.connect(gNoise);
      gNoise.connect(mixerBus);
      extraNodes.push(gNoise);
    }
    sources.push(noiseSrc);

    // MG (LFO)
    const mgOsc = ctx.createOscillator();
    mgOsc.type = p.mgWave;
    mgOsc.frequency.setValueAtTime(Math.max(0.2, p.mgRate), startTime);
    registerOsc(mgOsc);
    sources.push(mgOsc);

    // Normalled MG -> Cutoff & Pitch
    if (p.mgToCutoff > 0.01) {
      const gMgCut = ctx.createGain();
      gMgCut.gain.setValueAtTime(p.mgToCutoff * 1800, startTime);
      mgOsc.connect(gMgCut);
      gMgCut.connect(lpf.frequency);
      extraNodes.push(gMgCut);
    }
    if (p.mgToPitch > 0.01) {
      const gMgPitch = ctx.createGain();
      gMgPitch.gain.setValueAtTime(p.mgToPitch * 180, startTime);
      mgOsc.connect(gMgPitch);
      gMgPitch.connect(vco1.detune);
      gMgPitch.connect(vco2.detune);
      extraNodes.push(gMgPitch);
    }

    // Helper for EG1 / EG2 ConstantSource envelopes when patched
    const createEgSource = (atk: number, dec: number, sus: number) => {
      const cs = ctx.createConstantSource();
      cs.offset.setValueAtTime(0, startTime);
      cs.offset.linearRampToValueAtTime(1, startTime + Math.max(0.002, atk));
      cs.offset.exponentialRampToValueAtTime(
        Math.max(0.001, sus),
        Math.min(noteOffTime, startTime + Math.max(0.002, atk) + Math.max(0.02, dec))
      );
      cs.offset.setValueAtTime(Math.max(0.001, sus), noteOffTime);
      cs.offset.exponentialRampToValueAtTime(0.001, stopAt);
      sources.push(cs);
      return cs;
    };

    const eg1Src = p.patches.some((c) => c.from === 'eg1_out')
      ? createEgSource(p.eg1Attack, p.eg1Decay, 0.001)
      : null;
    const eg2Src = p.patches.some((c) => c.from === 'eg2_out')
      ? createEgSource(atk2, dec2, sus2)
      : null;

    // Wire Dynamic Patchbay Cables!
    for (const cable of p.patches) {
      const srcNode: AudioNode | null =
        cable.from === 'mg_tri'
          ? mgOsc
          : cable.from === 'eg1_out'
            ? eg1Src
            : cable.from === 'eg2_out'
              ? eg2Src
              : cable.from === 'noise_pink'
                ? noiseSrc
                : cable.from === 'vco2_out'
                  ? vco2
                  : null;

      if (!srcNode) continue;

      const patchGain = ctx.createGain();
      extraNodes.push(patchGain);

      if (cable.to === 'vco_freq') {
        patchGain.gain.setValueAtTime(
          cable.from === 'eg1_out' || cable.from === 'eg2_out' ? 1200 : 450,
          startTime
        );
        srcNode.connect(patchGain);
        patchGain.connect(vco1.detune);
        patchGain.connect(vco2.detune);
      } else if (cable.to === 'vco2_freq') {
        patchGain.gain.setValueAtTime(
          cable.from === 'eg1_out' || cable.from === 'eg2_out' ? 1200 : 500,
          startTime
        );
        srcNode.connect(patchGain);
        patchGain.connect(vco2.detune);
      } else if (cable.to === 'hpf_cutoff') {
        patchGain.gain.setValueAtTime(1400, startTime);
        srcNode.connect(patchGain);
        patchGain.connect(hpf.frequency);
      } else if (cable.to === 'lpf_cutoff') {
        patchGain.gain.setValueAtTime(2400, startTime);
        srcNode.connect(patchGain);
        patchGain.connect(lpf.frequency);
      } else if (cable.to === 'total') {
        patchGain.gain.setValueAtTime(1600, startTime);
        srcNode.connect(patchGain);
        patchGain.connect(lpf.frequency);
        patchGain.connect(hpf.frequency);
        const pitchScale = ctx.createGain();
        pitchScale.gain.setValueAtTime(0.25, startTime);
        patchGain.connect(pitchScale);
        pitchScale.connect(vco1.detune);
        pitchScale.connect(vco2.detune);
        extraNodes.push(pitchScale);
      } else if (cable.to === 'vca_gain') {
        patchGain.gain.setValueAtTime(0.18 * velocity, startTime);
        srcNode.connect(patchGain);
        patchGain.connect(vca.gain);
      }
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
