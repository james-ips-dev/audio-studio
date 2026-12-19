/**
 * src/instruments/groovebox/audio/synthModules/LinnDrumModule.ts
 *
 * Web Audio synthesis clone of the Linn Electronics LinnDrum (LM-2).
 * Features 12 classic 80s drum & percussion voices with 8-bit EPROM crunch,
 * analog tuning, tone, decay, and 80s studio room/gated tail.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type LinnVoiceId =
  | 'bd'
  | 'sd'
  | 'sidestick'
  | 'cp'
  | 'lt'
  | 'mt'
  | 'ht'
  | 'tamb'
  | 'cabasa'
  | 'cb'
  | 'ch'
  | 'oh';

export interface LinnDrumParams {
  voice: LinnVoiceId;
  level: number; // 0..1.5
  tune: number; // -12..+12 semitones
  tone: number; // 0..1
  decay: number; // 0..1
  grit: number; // 0..1 (8-bit EPROM quantization crunch)
  room: number; // 0..1 (80s studio room / gated snap)
  keyTrack: boolean;
}

export const LINN_VOICE_META: {
  id: LinnVoiceId;
  code: string;
  label: string;
  color: string;
}[] = [
  { id: 'bd', code: 'BD', label: 'Bass Drum', color: '#F59E0B' },
  { id: 'sd', code: 'SD', label: 'Snare', color: '#EF4444' },
  { id: 'sidestick', code: 'SS', label: 'Side Stick', color: '#D97706' },
  { id: 'cp', code: 'CP', label: 'Clap', color: '#F97316' },
  { id: 'lt', code: 'LT', label: 'Low Tom', color: '#38BDF8' },
  { id: 'mt', code: 'MT', label: 'Mid Tom', color: '#38BDF8' },
  { id: 'ht', code: 'HT', label: 'Hi Tom', color: '#38BDF8' },
  { id: 'tamb', code: 'TB', label: 'Tambourine', color: '#FACC15' },
  { id: 'cabasa', code: 'CA', label: 'Cabasa', color: '#FACC15' },
  { id: 'cb', code: 'CB', label: 'Cowbell', color: '#E2E8F0' },
  { id: 'ch', code: 'CH', label: 'Closed Hat', color: '#34D399' },
  { id: 'oh', code: 'OH', label: 'Open Hat', color: '#34D399' },
];

const DEFAULT_LINN_BY_TRACK: LinnVoiceId[] = [
  'bd',
  'sd',
  'ch',
  'oh',
  'cp',
  'tamb',
  'lt',
  'cb',
];

const LINN_METAL_FREQS = [340, 512, 748, 1090, 1520, 2180];

function make8BitGritCurve(grit: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const steps = Math.max(8, Math.round(64 - grit * 52));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const q = Math.round(x * steps) / steps;
    curve[i] = x * (1 - grit * 0.75) + q * (grit * 0.75);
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

export const LinnDrumModule: SynthModule<LinnDrumParams> = {
  id: 'linndrum',
  name: 'LinnDrum LM-2',
  shortName: 'LINNDRUM',
  badgeColor: '#D97706',
  description:
    'Iconic 80s 8-bit EPROM drum machine (LM-2) with punchy Bass, Snare, Toms, Tambourine, Cabasa & Room.',
  createDefaultParams(trackIndex, track): LinnDrumParams {
    const voice = DEFAULT_LINN_BY_TRACK[trackIndex % DEFAULT_LINN_BY_TRACK.length] ?? 'bd';
    return {
      voice,
      level: 1.0,
      tune: 0,
      tone: 0.62,
      decay: voice === 'oh' ? 0.55 : voice === 'ch' ? 0.22 : 0.45,
      grit: 0.35,
      room: voice === 'sd' || voice === 'cp' ? 0.35 : 0.12,
      keyTrack: !track.isDrum,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'Linn Tone', min: 80, max: 16000, defaultValue: 4500, unit: 'Hz' },
    { key: 'ampDecay', label: 'Linn Decay', min: 0.04, max: 1.5, defaultValue: 0.45, unit: 's' },
    { key: 'fmDirt', label: '8-Bit Grit', min: 0, max: 1, defaultValue: 0.35 },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: LinnDrumParams): void {
    const {
      ctx,
      destination,
      noteEvent,
      startTime,
      velocity,
      overrides,
      noiseBuffers,
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    const p: LinnDrumParams = {
      voice: rawParams?.voice ?? 'bd',
      level: rawParams?.level ?? 1.0,
      tune: rawParams?.tune ?? 0,
      tone: rawParams?.tone ?? 0.62,
      decay: rawParams?.decay ?? 0.45,
      grit: rawParams?.grit ?? 0.35,
      room: rawParams?.room ?? 0.15,
      keyTrack: rawParams?.keyTrack ?? false,
    };

    const effTone =
      overrides.cutoff !== undefined
        ? Math.min(1, Math.max(0, Math.log(Math.max(80, overrides.cutoff) / 80) / Math.log(16000 / 80)))
        : p.tone;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(1, Math.max(0.02, (overrides.ampDecay - 0.04) / 1.4))
        : p.decay;
    const effGrit =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.grit;

    const semiOffset = p.keyTrack ? noteEvent.midiNote - 36 : 0;
    const tuneMult = Math.pow(2, (p.tune + semiOffset) / 12);
    const whiteNoise = noiseBuffers?.white ?? createNoiseBuffer(ctx, 1.5);

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(Math.max(0, p.level) * velocity * 0.76, startTime);
    registerGain(outGain);

    // Master warmth LP + optional 8-bit EPROM grit stage
    const warmthLp = ctx.createBiquadFilter();
    warmthLp.type = 'lowpass';
    warmthLp.frequency.setValueAtTime(1400 + effTone * 11500, startTime);
    warmthLp.connect(outGain);
    outGain.connect(destination);

    let stageInput: AudioNode = warmthLp;
    let shaper: WaveShaperNode | null = null;
    if (effGrit > 0.03) {
      shaper = ctx.createWaveShaper();
      shaper.curve = make8BitGritCurve(effGrit);
      shaper.connect(warmthLp);
      stageInput = shaper;
    }

    const scheduleCleanup = (
      primary: AudioScheduledSourceNode,
      allSources: AudioScheduledSourceNode[],
      allNodes: AudioNode[],
      stopAt: number
    ) => {
      primary.onended = () => {
        unregisterGain(outGain);
        for (const s of allSources) {
          if (s instanceof OscillatorNode) unregisterOsc(s);
          try {
            s.disconnect();
          } catch {
            // Ignore
          }
        }
        for (const n of allNodes) {
          try {
            n.disconnect();
          } catch {
            // Ignore
          }
        }
        if (shaper) shaper.disconnect();
        warmthLp.disconnect();
        outGain.disconnect();
      };
      for (const s of allSources) {
        s.start(startTime);
        s.stop(stopAt);
      }
    };

    const voice = p.voice;

    // 1. BASS DRUM (BD) — Tight, punchy 80s LM-2 thump
    if (voice === 'bd') {
      const osc = ctx.createOscillator();
      const click = ctx.createBufferSource();
      const clickBp = ctx.createBiquadFilter();
      const clickGain = ctx.createGain();
      const vca = ctx.createGain();

      const f0 = 62 * tuneMult;
      const dec = 0.12 + effDecay * 0.42;
      const stopAt = startTime + dec + 0.04;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0 * 2.8, startTime);
      osc.frequency.exponentialRampToValueAtTime(f0, startTime + 0.028);
      osc.frequency.exponentialRampToValueAtTime(Math.max(32, f0 * 0.85), startTime + dec);

      click.buffer = whiteNoise;
      click.loop = true;
      clickBp.type = 'bandpass';
      clickBp.frequency.setValueAtTime(1900, startTime);
      clickBp.Q.setValueAtTime(1.5, startTime);
      clickGain.gain.setValueAtTime(0.65, startTime);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.015);

      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(1.45, startTime + 0.002);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + dec);

      osc.connect(vca);
      click.connect(clickBp);
      clickBp.connect(clickGain);
      clickGain.connect(vca);
      vca.connect(stageInput);

      registerOsc(osc);
      scheduleCleanup(osc, [osc, click], [clickBp, clickGain, vca], stopAt);
      return;
    }

    // 2. SNARE DRUM (SD) — Fat 80s woody punch + crunchy noise + optional gated room
    if (voice === 'sd') {
      const osc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      const noise = ctx.createBufferSource();
      const bp = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();

      const bodyDec = 0.08 + effDecay * 0.14;
      const noiseDec = 0.12 + effDecay * 0.25 + p.room * 0.28;
      const stopAt = startTime + Math.max(bodyDec, noiseDec) + 0.05;

      osc.type = 'triangle';
      const f0 = 195 * tuneMult;
      osc.frequency.setValueAtTime(f0 * 1.4, startTime);
      osc.frequency.exponentialRampToValueAtTime(f0, startTime + 0.022);
      bodyGain.gain.setValueAtTime(1.05, startTime);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + bodyDec);

      noise.buffer = whiteNoise;
      noise.loop = true;
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600 + effTone * 1600, startTime);
      bp.Q.setValueAtTime(0.85, startTime);

      noiseGain.gain.setValueAtTime(1.15, startTime);
      if (p.room > 0.1) {
        // 80s gated-reverb plateau then sharp drop
        noiseGain.gain.setValueAtTime(0.75 + p.room * 0.35, startTime + 0.05);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + noiseDec);
      } else {
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + noiseDec);
      }

      osc.connect(bodyGain);
      bodyGain.connect(stageInput);
      noise.connect(bp);
      bp.connect(noiseGain);
      noiseGain.connect(stageInput);

      registerOsc(osc);
      scheduleCleanup(osc, [osc, noise], [bodyGain, bp, noiseGain], stopAt);
      return;
    }

    // 3. SIDE STICK (SS)
    if (voice === 'sidestick') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const vca = ctx.createGain();
      const dec = 0.02 + effDecay * 0.04;
      osc1.type = 'triangle';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(560 * tuneMult, startTime);
      osc2.frequency.setValueAtTime(1320 * tuneMult, startTime);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100 * tuneMult, startTime);
      bp.Q.setValueAtTime(2.5, startTime);
      vca.gain.setValueAtTime(1.25, startTime);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + dec);
      osc1.connect(bp);
      osc2.connect(bp);
      bp.connect(vca);
      vca.connect(stageInput);
      registerOsc(osc1);
      registerOsc(osc2);
      scheduleCleanup(osc1, [osc1, osc2], [bp, vca], startTime + dec + 0.02);
      return;
    }

    // 4. HAND CLAP (CP)
    if (voice === 'cp') {
      const noise = ctx.createBufferSource();
      const bp = ctx.createBiquadFilter();
      const vca = ctx.createGain();
      const tail = 0.14 + effDecay * 0.3 + p.room * 0.25;
      noise.buffer = whiteNoise;
      noise.loop = true;
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1350 + effTone * 1000, startTime);
      bp.Q.setValueAtTime(1.6, startTime);
      vca.gain.setValueAtTime(0.0001, startTime);
      for (const off of [0, 0.01, 0.02]) {
        vca.gain.setValueAtTime(1.2, startTime + off);
        vca.gain.exponentialRampToValueAtTime(0.25, startTime + off + 0.008);
      }
      vca.gain.setValueAtTime(0.9, startTime + 0.028);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + tail);
      noise.connect(bp);
      bp.connect(vca);
      vca.connect(stageInput);
      scheduleCleanup(noise, [noise], [bp, vca], startTime + tail + 0.04);
      return;
    }

    // 5. TOMS (LT, MT, HT)
    if (voice === 'lt' || voice === 'mt' || voice === 'ht') {
      const baseMap = { lt: 92, mt: 138, ht: 198 };
      const osc = ctx.createOscillator();
      const vca = ctx.createGain();
      const f0 = baseMap[voice] * tuneMult;
      const dec = 0.16 + effDecay * 0.45;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0 * 1.55, startTime);
      osc.frequency.exponentialRampToValueAtTime(f0, startTime + 0.035);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.85, startTime + dec);
      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(1.3, startTime + 0.002);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + dec);
      osc.connect(vca);
      vca.connect(stageInput);
      registerOsc(osc);
      scheduleCleanup(osc, [osc], [vca], startTime + dec + 0.03);
      return;
    }

    // 6. TAMBOURINE / CABASA (TB, CA)
    if (voice === 'tamb' || voice === 'cabasa') {
      const noise = ctx.createBufferSource();
      const hp = ctx.createBiquadFilter();
      const bp = ctx.createBiquadFilter();
      const vca = ctx.createGain();
      const dec = voice === 'cabasa' ? 0.06 + effDecay * 0.12 : 0.12 + effDecay * 0.25;
      noise.buffer = whiteNoise;
      noise.loop = true;
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(voice === 'tamb' ? 5400 : 4200, startTime);
      bp.type = 'peaking';
      bp.frequency.setValueAtTime(voice === 'tamb' ? 8800 : 6200, startTime);
      bp.gain.setValueAtTime(5, startTime);
      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(1.05, startTime + (voice === 'cabasa' ? 0.012 : 0.002));
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + dec);
      noise.connect(hp);
      hp.connect(bp);
      bp.connect(vca);
      vca.connect(stageInput);
      scheduleCleanup(noise, [noise], [hp, bp, vca], startTime + dec + 0.03);
      return;
    }

    // 7. COWBELL / HATS (CB, CH, OH)
    const bankGain = ctx.createGain();
    const hp = ctx.createBiquadFilter();
    const vca = ctx.createGain();
    const oscs: OscillatorNode[] = [];
    const dec =
      voice === 'ch'
        ? 0.04 + effDecay * 0.1
        : voice === 'oh'
          ? 0.18 + effDecay * 0.65
          : 0.1 + effDecay * 0.35;

    const freqs = voice === 'cb' ? [560, 845] : LINN_METAL_FREQS;
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f * tuneMult, startTime);
      osc.connect(bankGain);
      registerOsc(osc);
      oscs.push(osc);
    }
    bankGain.gain.setValueAtTime(voice === 'cb' ? 0.48 : 0.22, startTime);
    hp.type = voice === 'cb' ? 'bandpass' : 'highpass';
    hp.frequency.setValueAtTime(voice === 'cb' ? 760 * tuneMult : 5200, startTime);
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(1.0, startTime + 0.002);
    vca.gain.exponentialRampToValueAtTime(0.0001, startTime + dec);

    bankGain.connect(hp);
    hp.connect(vca);
    vca.connect(stageInput);

    scheduleCleanup(oscs[0], oscs, [bankGain, hp, vca], startTime + dec + 0.03);
  },
};
