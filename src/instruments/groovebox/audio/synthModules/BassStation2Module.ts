/**
 * src/instruments/groovebox/audio/synthModules/BassStation2Module.ts
 *
 * Web Audio synthesis clone of the Novation Bass Station II.
 * Features 2 Oscillators + Sub (-1/-2 Oct) + Noise, Classic/Acid 12dB/24dB Filter,
 * Pre-Filter Overdrive + Post-Filter Distortion, Osc->Filter FM, Dual ADSR & LFO.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type Bs2Wave = 'sine' | 'triangle' | 'sawtooth' | 'square';

export interface BassStation2Params {
  // Oscillators & Sub
  osc1Wave: Bs2Wave;
  osc1Octave: -1 | 0 | 1 | 2;
  osc1Level: number;
  osc2Wave: Bs2Wave;
  osc2Semis: number; // -12..+12
  osc2Fine: number; // -50..+50 cents
  osc2Level: number;
  subWave: 'sine' | 'square';
  subOctave: -1 | -2;
  subLevel: number;
  noiseLevel: number;
  oscFilterMod: number; // 0..1 (OSC 2 -> Filter Cutoff FM)
  // Filter & Drive
  filterMode: 'classic' | 'acid';
  filterSlope: '12dB' | '24dB';
  cutoff: number; // 40..16000 Hz
  resonance: number; // 0..1
  filterEnvDepth: number; // -1..1
  overdrive: number; // 0..1 (pre-filter)
  distortion: number; // 0..1 (post-filter)
  // LFO
  lfoRate: number; // 0.2..20 Hz
  lfoToFilter: number; // 0..1
  // Amp & Mod Envelopes
  ampAttack: number;
  ampDecay: number;
  ampSustain: number;
  ampRelease: number;
  modAttack: number;
  modDecay: number;
  modSustain: number;
  modRelease: number;
  glideMs: number;
}

function makeBs2Curve(amount: number, harshness = 12): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = 1 + amount * harshness;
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

export const BassStation2Module: SynthModule<BassStation2Params> = {
  id: 'bass-station-2',
  name: 'Novation Bass Station II',
  shortName: 'BASS STN II',
  badgeColor: '#0EA5E9',
  description:
    'Dual-oscillator + Sub analog monosynth with Classic/Acid 12dB/24dB filter, Osc->Filter FM, Overdrive & Distortion.',
  createDefaultParams(): BassStation2Params {
    return {
      osc1Wave: 'sawtooth',
      osc1Octave: -1,
      osc1Level: 0.85,
      osc2Wave: 'square',
      osc2Semis: 0,
      osc2Fine: 8,
      osc2Level: 0.68,
      subWave: 'sine',
      subOctave: -1,
      subLevel: 0.72,
      noiseLevel: 0.04,
      oscFilterMod: 0.08,
      filterMode: 'classic',
      filterSlope: '24dB',
      cutoff: 820,
      resonance: 0.42,
      filterEnvDepth: 0.65,
      overdrive: 0.22,
      distortion: 0.15,
      lfoRate: 3.5,
      lfoToFilter: 0.06,
      ampAttack: 0.003,
      ampDecay: 0.36,
      ampSustain: 0.52,
      ampRelease: 0.14,
      modAttack: 0.005,
      modDecay: 0.32,
      modSustain: 0.22,
      modRelease: 0.18,
      glideMs: 20,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'BSII Cutoff', min: 40, max: 16000, defaultValue: 820, unit: 'Hz' },
    { key: 'resonance', label: 'BSII Resonance', min: 0.5, max: 18, defaultValue: 5.5, unit: 'Q' },
    { key: 'fmDirt', label: 'Osc->Filt FM', min: 0, max: 1, defaultValue: 0.08 },
    { key: 'ampDecay', label: 'Amp Decay', min: 0.03, max: 2.2, defaultValue: 0.36, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: BassStation2Params): void {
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

    const p: BassStation2Params = {
      osc1Wave: rawParams?.osc1Wave ?? 'sawtooth',
      osc1Octave: rawParams?.osc1Octave ?? -1,
      osc1Level: rawParams?.osc1Level ?? 0.85,
      osc2Wave: rawParams?.osc2Wave ?? 'square',
      osc2Semis: rawParams?.osc2Semis ?? 0,
      osc2Fine: rawParams?.osc2Fine ?? 8,
      osc2Level: rawParams?.osc2Level ?? 0.68,
      subWave: rawParams?.subWave ?? 'sine',
      subOctave: rawParams?.subOctave ?? -1,
      subLevel: rawParams?.subLevel ?? 0.72,
      noiseLevel: rawParams?.noiseLevel ?? 0.04,
      oscFilterMod: rawParams?.oscFilterMod ?? 0.08,
      filterMode: rawParams?.filterMode ?? 'classic',
      filterSlope: rawParams?.filterSlope ?? '24dB',
      cutoff: rawParams?.cutoff ?? 820,
      resonance: rawParams?.resonance ?? 0.42,
      filterEnvDepth: rawParams?.filterEnvDepth ?? 0.65,
      overdrive: rawParams?.overdrive ?? 0.22,
      distortion: rawParams?.distortion ?? 0.15,
      lfoRate: rawParams?.lfoRate ?? 3.5,
      lfoToFilter: rawParams?.lfoToFilter ?? 0.06,
      ampAttack: rawParams?.ampAttack ?? 0.003,
      ampDecay: rawParams?.ampDecay ?? 0.36,
      ampSustain: rawParams?.ampSustain ?? 0.52,
      ampRelease: rawParams?.ampRelease ?? 0.14,
      modAttack: rawParams?.modAttack ?? 0.005,
      modDecay: rawParams?.modDecay ?? 0.32,
      modSustain: rawParams?.modSustain ?? 0.22,
      modRelease: rawParams?.modRelease ?? 0.18,
      glideMs: rawParams?.glideMs ?? 20,
    };

    const effCutoff =
      overrides.cutoff !== undefined
        ? Math.min(16000, Math.max(40, overrides.cutoff))
        : p.cutoff;
    const effRes =
      overrides.resonance !== undefined
        ? Math.min(1, Math.max(0, (overrides.resonance - 0.5) / 14))
        : p.resonance;
    const effOscFilt =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.oscFilterMod;
    const effAmpDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.2, Math.max(0.03, overrides.ampDecay))
        : p.ampDecay;

    const prevFreq = prevMonophonicFreq || baseFreq;
    setLastMonophonicFreq(baseFreq);
    const glideSec =
      p.glideMs > 2 && (noteEvent.glide || p.glideMs > 12)
        ? p.glideMs / 1000
        : 0;

    // Pre-filter Mixer & Overdrive (only allocate WaveShaper when overdrive > 0.02)
    const mixerBus = ctx.createGain();
    mixerBus.gain.setValueAtTime(0.85, startTime);

    const preDrive = p.overdrive > 0.02 ? ctx.createWaveShaper() : null;
    if (preDrive) {
      preDrive.curve = makeBs2Curve(p.overdrive, 8);
    }

    // Filter (12dB single or 24dB cascaded, Classic vs Acid Q character)
    const lp1 = ctx.createBiquadFilter();
    lp1.type = 'lowpass';
    const isAcid = p.filterMode === 'acid';
    const is24 = p.filterSlope === '24dB' || isAcid;
    const lp2 = is24 ? ctx.createBiquadFilter() : null;
    if (lp2) lp2.type = 'lowpass';

    const q1 = isAcid ? 0.8 + effRes * 14.5 : 0.7 + effRes * 11.0;
    lp1.Q.setValueAtTime(Math.min(20, q1), startTime);
    if (lp2) lp2.Q.setValueAtTime(0.6 + effRes * 3.8, startTime);

    const floorCutoff = Math.min(15500, Math.max(40, effCutoff));
    const peakCutoff = Math.min(
      17500,
      Math.max(45, floorCutoff + p.filterEnvDepth * 6500 * (0.45 + 0.55 * velocity))
    );
    const sustainCutoff = Math.max(
      45,
      floorCutoff + (peakCutoff - floorCutoff) * p.modSustain
    );

    const ampAtk = Math.max(0.002, p.ampAttack);
    const ampDec = Math.max(0.03, effAmpDecay);
    const ampSus = isTied ? Math.max(0.7, p.ampSustain) : Math.max(0.001, p.ampSustain);
    const ampRel = Math.max(0.02, p.ampRelease);
    const noteOffTime = startTime + Math.max(gateDurationSec, ampAtk + 0.02);
    const stopAt = noteOffTime + Math.max(ampRel, p.modRelease) + 0.03;

    const fAtk = Math.max(0.002, p.modAttack);
    const fDec = Math.max(0.03, p.modDecay);
    const filters = lp2 ? [lp1, lp2] : [lp1];
    for (const f of filters) {
      f.frequency.setValueAtTime(floorCutoff, startTime);
      f.frequency.linearRampToValueAtTime(peakCutoff, startTime + fAtk);
      f.frequency.exponentialRampToValueAtTime(
        sustainCutoff,
        Math.min(noteOffTime, startTime + fAtk + fDec)
      );
      f.frequency.setValueAtTime(sustainCutoff, noteOffTime);
      f.frequency.exponentialRampToValueAtTime(Math.max(40, floorCutoff), stopAt);
    }

    // Post-Filter Distortion + VCA
    const postDist = p.distortion > 0.02 ? ctx.createWaveShaper() : null;
    if (postDist) {
      postDist.curve = makeBs2Curve(p.distortion, 14);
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
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + ampRel);

    if (preDrive) {
      mixerBus.connect(preDrive);
      preDrive.connect(lp1);
    } else {
      mixerBus.connect(lp1);
    }
    const filterTail: AudioNode = lp2 ? (lp1.connect(lp2), lp2) : lp1;
    if (postDist) {
      filterTail.connect(postDist);
      postDist.connect(vca);
    } else {
      filterTail.connect(vca);
    }
    vca.connect(destination);

    const sources: AudioScheduledSourceNode[] = [];
    const extraNodes: AudioNode[] = [mixerBus, lp1, vca];
    if (preDrive) extraNodes.push(preDrive);
    if (lp2) extraNodes.push(lp2);
    if (postDist) extraNodes.push(postDist);

    // Optional LFO -> Filter
    if (p.lfoToFilter > 0.01) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(Math.max(0.2, p.lfoRate), startTime);
      lfoGain.gain.setValueAtTime(p.lfoToFilter * 1800, startTime);
      lfo.connect(lfoGain);
      lfoGain.connect(lp1.frequency);
      if (lp2) lfoGain.connect(lp2.frequency);
      registerOsc(lfo);
      sources.push(lfo);
      extraNodes.push(lfoGain);
    }

    const setupOscPitch = (osc: OscillatorNode, semis: number, fine: number) => {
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

    // OSC 1
    if (p.osc1Level > 0.01) {
      const osc1 = ctx.createOscillator();
      const g1 = ctx.createGain();
      osc1.type = p.osc1Wave;
      setupOscPitch(osc1, p.osc1Octave * 12, 0);
      g1.gain.setValueAtTime(p.osc1Level * 0.65, startTime);
      osc1.connect(g1);
      g1.connect(mixerBus);
      registerOsc(osc1);
      sources.push(osc1);
      extraNodes.push(g1);
    }

    // OSC 2 (Audio + Osc->Filter FM)
    if (p.osc2Level > 0.01 || effOscFilt > 0.01) {
      const osc2 = ctx.createOscillator();
      osc2.type = p.osc2Wave;
      setupOscPitch(osc2, p.osc1Octave * 12 + p.osc2Semis, p.osc2Fine);

      if (p.osc2Level > 0.01) {
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(p.osc2Level * 0.6, startTime);
        osc2.connect(g2);
        g2.connect(mixerBus);
        extraNodes.push(g2);
      }

      if (effOscFilt > 0.01) {
        const fmGain = ctx.createGain();
        fmGain.gain.setValueAtTime(effOscFilt * 850, startTime);
        osc2.connect(fmGain);
        fmGain.connect(lp1.frequency);
        if (lp2) fmGain.connect(lp2.frequency);
        extraNodes.push(fmGain);
      }

      registerOsc(osc2);
      sources.push(osc2);
    }

    // SUB OSCILLATOR
    if (p.subLevel > 0.01) {
      const sub = ctx.createOscillator();
      const gSub = ctx.createGain();
      sub.type = p.subWave;
      setupOscPitch(sub, (p.osc1Octave + p.subOctave) * 12, 0);
      gSub.gain.setValueAtTime(p.subLevel * 0.65, startTime);
      sub.connect(gSub);
      gSub.connect(mixerBus);
      registerOsc(sub);
      sources.push(sub);
      extraNodes.push(gSub);
    }

    // NOISE
    if (p.noiseLevel > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffers?.white ?? createNoiseBuffer(ctx, 1.5);
      noise.loop = true;
      const gNoise = ctx.createGain();
      gNoise.gain.setValueAtTime(p.noiseLevel * 0.45, startTime);
      noise.connect(gNoise);
      gNoise.connect(mixerBus);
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
