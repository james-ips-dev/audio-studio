/**
 * src/instruments/groovebox/audio/synthModules/MinimoogModule.ts
 *
 * Web Audio synthesis clone of the Moog Minimoog Model D.
 * Features 3 fat analog oscillators (32'/16'/8'/4'/2' ranges + detune),
 * Noise, classic External-In Feedback Overdrive, 24dB Ladder-style VCF
 * (Cutoff, Emphasis, Contour Amount, Key Track), and dual Filter/Loudness Contours.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type MoogRange = -24 | -12 | 0 | 12 | 24; // 32', 16', 8', 4', 2'
export type MoogWave = 'triangle' | 'sawtooth' | 'square';

export interface MinimoogParams {
  // Oscillator Bank
  osc1Range: MoogRange;
  osc1Wave: MoogWave;
  osc1Level: number;
  osc2Range: MoogRange;
  osc2Wave: MoogWave;
  osc2Detune: number; // -50..+50 cents
  osc2Level: number;
  osc3Range: MoogRange;
  osc3Wave: MoogWave;
  osc3Detune: number; // -1200..+1200 cents (allows fifths/octaves/fat detune)
  osc3Level: number;
  // Mixer & Feedback Drive
  noiseLevel: number; // 0..1
  drive: number; // 0..1
  // 24dB Ladder Filter
  cutoff: number; // 40..16000 Hz
  emphasis: number; // 0..1 (resonance)
  contourAmt: number; // 0..1
  keyTrack: number; // 0..1
  // Filter Contour
  filterAttack: number; // 0.002..1.5 s
  filterDecay: number; // 0.03..2.5 s
  filterSustain: number; // 0..1
  // Loudness Contour
  ampAttack: number; // 0.002..1.5 s
  ampDecay: number; // 0.03..2.5 s
  ampSustain: number; // 0..1
  // Controllers
  glideMs: number; // 0..400 ms
}

function makeMoogWarmCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = 1.2 + drive * 12;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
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

export const MinimoogModule: SynthModule<MinimoogParams> = {
  id: 'minimoog-d',
  name: 'Minimoog Model D',
  shortName: 'MINIMOOG',
  badgeColor: '#D97706',
  description:
    'Fat 3-oscillator analog monosynth with 24dB Ladder Filter, Emphasis, Dual Contours & Feedback Overdrive.',
  createDefaultParams(): MinimoogParams {
    return {
      osc1Range: -12,
      osc1Wave: 'sawtooth',
      osc1Level: 0.85,
      osc2Range: -12,
      osc2Wave: 'sawtooth',
      osc2Detune: 9,
      osc2Level: 0.78,
      osc3Range: 0,
      osc3Wave: 'square',
      osc3Detune: -8,
      osc3Level: 0.45,
      noiseLevel: 0.04,
      drive: 0.25,
      cutoff: 720,
      emphasis: 0.38,
      contourAmt: 0.65,
      keyTrack: 0.4,
      filterAttack: 0.005,
      filterDecay: 0.42,
      filterSustain: 0.28,
      ampAttack: 0.004,
      ampDecay: 0.45,
      ampSustain: 0.65,
      glideMs: 25,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'Moog Cutoff', min: 40, max: 16000, defaultValue: 720, unit: 'Hz' },
    { key: 'resonance', label: 'Moog Emphasis', min: 0.5, max: 16, defaultValue: 5.0, unit: 'Q' },
    { key: 'fmDirt', label: 'Contour Amt', min: 0, max: 1, defaultValue: 0.65 },
    { key: 'ampDecay', label: 'Loudness Decay', min: 0.03, max: 2.5, defaultValue: 0.45, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: MinimoogParams): void {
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

    const p: MinimoogParams = {
      osc1Range: rawParams?.osc1Range ?? -12,
      osc1Wave: rawParams?.osc1Wave ?? 'sawtooth',
      osc1Level: rawParams?.osc1Level ?? 0.85,
      osc2Range: rawParams?.osc2Range ?? -12,
      osc2Wave: rawParams?.osc2Wave ?? 'sawtooth',
      osc2Detune: rawParams?.osc2Detune ?? 9,
      osc2Level: rawParams?.osc2Level ?? 0.78,
      osc3Range: rawParams?.osc3Range ?? 0,
      osc3Wave: rawParams?.osc3Wave ?? 'square',
      osc3Detune: rawParams?.osc3Detune ?? -8,
      osc3Level: rawParams?.osc3Level ?? 0.45,
      noiseLevel: rawParams?.noiseLevel ?? 0.04,
      drive: rawParams?.drive ?? 0.25,
      cutoff: rawParams?.cutoff ?? 720,
      emphasis: rawParams?.emphasis ?? 0.38,
      contourAmt: rawParams?.contourAmt ?? 0.65,
      keyTrack: rawParams?.keyTrack ?? 0.4,
      filterAttack: rawParams?.filterAttack ?? 0.005,
      filterDecay: rawParams?.filterDecay ?? 0.42,
      filterSustain: rawParams?.filterSustain ?? 0.28,
      ampAttack: rawParams?.ampAttack ?? 0.004,
      ampDecay: rawParams?.ampDecay ?? 0.45,
      ampSustain: rawParams?.ampSustain ?? 0.65,
      glideMs: rawParams?.glideMs ?? 25,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effEmphasis =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.emphasis;
    const effContour =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.contourAmt;
    const effAmpDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.5, Math.max(0.03, overrides.ampDecay))
        : p.ampDecay;

    const prevFreq = prevMonophonicFreq || baseFreq;
    setLastMonophonicFreq(baseFreq);
    const glideSec =
      p.glideMs > 2 && (noteEvent.glide || p.glideMs > 12)
        ? p.glideMs / 1000
        : 0;

    // Pre-filter Mixer Bus + Feedback Overdrive
    const mixerBus = ctx.createGain();
    mixerBus.gain.setValueAtTime(0.85, startTime);

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeMoogWarmCurve(p.drive);
    shaper.oversample = '2x';

    // 24dB/oct Cascaded Moog Ladder Filter
    const lp1 = ctx.createBiquadFilter();
    const lp2 = ctx.createBiquadFilter();
    lp1.type = 'lowpass';
    lp2.type = 'lowpass';

    const keyTrackRatio = Math.pow(Math.max(40, baseFreq) / 261.63, p.keyTrack);
    const floorCutoff = Math.min(15500, Math.max(40, effCutoff * keyTrackRatio));
    const peakCutoff = Math.min(
      17500,
      Math.max(45, floorCutoff + effContour * 6800 * (0.45 + 0.55 * velocity))
    );
    const sustainCutoff = Math.max(
      45,
      floorCutoff + (peakCutoff - floorCutoff) * p.filterSustain
    );

    lp1.Q.setValueAtTime(0.7 + effEmphasis * 11.5, startTime);
    lp2.Q.setValueAtTime(0.6 + effEmphasis * 3.8, startTime);

    const ampAtk = Math.max(0.002, p.ampAttack);
    const ampDec = Math.max(0.03, effAmpDecay);
    const ampSus = isTied ? Math.max(0.7, p.ampSustain) : Math.max(0.001, p.ampSustain);
    const relSec = Math.max(0.04, Math.min(0.45, ampDec * 0.45));
    const noteOffTime = startTime + Math.max(gateDurationSec, ampAtk + 0.02);
    const stopAt = noteOffTime + relSec + 0.03;

    const fAtk = Math.max(0.002, p.filterAttack);
    const fDec = Math.max(0.03, p.filterDecay);
    for (const f of [lp1, lp2]) {
      f.frequency.setValueAtTime(floorCutoff, startTime);
      f.frequency.linearRampToValueAtTime(peakCutoff, startTime + fAtk);
      f.frequency.exponentialRampToValueAtTime(
        sustainCutoff,
        Math.min(noteOffTime, startTime + fAtk + fDec)
      );
      f.frequency.setValueAtTime(sustainCutoff, noteOffTime);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, floorCutoff), stopAt);
    }

    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.27 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + ampAtk);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * ampSus),
      Math.min(noteOffTime, startTime + ampAtk + ampDec)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * ampSus), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + relSec);

    mixerBus.connect(shaper);
    shaper.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(vca);
    vca.connect(destination);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [mixerBus, shaper, lp1, lp2, vca];

    const addOsc = (
      rangeSemis: MoogRange,
      wave: MoogWave,
      detuneCents: number,
      level: number
    ) => {
      if (level <= 0.01) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      const mult = Math.pow(2, rangeSemis / 12);
      const targetHz = Math.max(18, baseFreq * mult);
      const startHz = Math.max(18, prevFreq * mult);

      if (glideSec > 0) {
        osc.frequency.setValueAtTime(startHz, startTime);
        osc.frequency.exponentialRampToValueAtTime(targetHz, startTime + glideSec);
      } else {
        osc.frequency.setValueAtTime(targetHz, startTime);
      }
      osc.detune.setValueAtTime(detuneCents + slopCents, startTime);
      gain.gain.setValueAtTime(level * 0.55, startTime);

      osc.connect(gain);
      gain.connect(mixerBus);
      registerOsc(osc);
      sources.push(osc);
      extraNodes.push(gain);
    };

    addOsc(p.osc1Range, p.osc1Wave, 0, p.osc1Level);
    addOsc(p.osc2Range, p.osc2Wave, p.osc2Detune, p.osc2Level);
    addOsc(p.osc3Range, p.osc3Wave, p.osc3Detune, p.osc3Level);

    if (p.noiseLevel > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffers?.pink ?? createPinkNoiseBuffer(ctx, 1.5);
      noise.loop = true;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(p.noiseLevel * 0.45, startTime);
      noise.connect(nGain);
      nGain.connect(mixerBus);
      sources.push(noise);
      extraNodes.push(nGain);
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
