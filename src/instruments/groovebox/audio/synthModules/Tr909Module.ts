/**
 * src/instruments/groovebox/audio/synthModules/Tr909Module.ts
 *
 * Web Audio synthesis clone of the Roland TR-909 Rhythm Composer.
 * Features the punchy 909 analog Kick, Snare, Toms, Rimshot, Hand Clap,
 * plus crisp 6-bit-style metallic Hi-Hats, Crash, and Ride Cymbals.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type Tr909VoiceId =
  | 'bd'
  | 'sd'
  | 'lt'
  | 'mt'
  | 'ht'
  | 'rs'
  | 'cp'
  | 'ch'
  | 'oh'
  | 'cr'
  | 'rd';

export interface Tr909Params {
  voice: Tr909VoiceId;
  level: number; // 0..1.5
  tune: number; // -12..+12 semitones
  attack: number; // 0..1 (click/snap/punch)
  tone: number; // 0..1 (brightness / snappy / filter)
  decay: number; // 0..1
  drive: number; // 0..1 (909 saturation / crunch)
  keyTrack: boolean;
}

export const TR909_VOICE_META: {
  id: Tr909VoiceId;
  code: string;
  label: string;
  accent: string;
  attackLabel: string;
  toneLabel: string;
}[] = [
  { id: 'bd', code: 'BD', label: 'Bass Drum', accent: '#EA580C', attackLabel: 'ATTACK', toneLabel: 'PUNCH' },
  { id: 'sd', code: 'SD', label: 'Snare Drum', accent: '#EA580C', attackLabel: 'SNAPPY', toneLabel: 'TONE' },
  { id: 'lt', code: 'LT', label: 'Low Tom', accent: '#64748B', attackLabel: 'ATTACK', toneLabel: 'TONE' },
  { id: 'mt', code: 'MT', label: 'Mid Tom', accent: '#64748B', attackLabel: 'ATTACK', toneLabel: 'TONE' },
  { id: 'ht', code: 'HT', label: 'Hi Tom', accent: '#64748B', attackLabel: 'ATTACK', toneLabel: 'TONE' },
  { id: 'rs', code: 'RS', label: 'Rim Shot', accent: '#94A3B8', attackLabel: 'CLICK', toneLabel: 'TONE' },
  { id: 'cp', code: 'CP', label: 'Hand Clap', accent: '#94A3B8', attackLabel: 'SNAP', toneLabel: 'TONE' },
  { id: 'ch', code: 'CH', label: 'Closed Hat', accent: '#38BDF8', attackLabel: 'CRISP', toneLabel: 'TONE' },
  { id: 'oh', code: 'OH', label: 'Open Hat', accent: '#38BDF8', attackLabel: 'CRISP', toneLabel: 'TONE' },
  { id: 'cr', code: 'CR', label: 'Crash', accent: '#F59E0B', attackLabel: 'WASH', toneLabel: 'TONE' },
  { id: 'rd', code: 'RD', label: 'Ride', accent: '#F59E0B', attackLabel: 'BELL', toneLabel: 'TONE' },
];

const DEFAULT_909_VOICE_BY_TRACK: Tr909VoiceId[] = [
  'bd',
  'sd',
  'ch',
  'oh',
  'cp',
  'rs',
  'lt',
  'rd',
];

// Crisp 909 metallic partials (brighter & more glassy than 808)
const METAL_909_FREQS = [296, 412, 587, 845, 1180, 1690];

function make909SaturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = 1 + drive * 16;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

function createNoiseBuffer(ctx: AudioContext, durationSec = 1.6): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function getTuneMultiplier(tuneSemis: number, voiceCtx: SynthVoiceContext, keyTrack: boolean): number {
  const semiOffset = keyTrack ? voiceCtx.noteEvent.midiNote - 36 : 0;
  return Math.pow(2, (tuneSemis + semiOffset) / 12);
}

export const Tr909Module: SynthModule<Tr909Params> = {
  id: 'tr-909',
  name: 'TR-909 Rhythm Composer',
  shortName: 'TR-909',
  badgeColor: '#EA580C',
  description:
    'Punchy house/techno hybrid drum machine (909 Kick, Snare, Toms, Rim, Clap, Crisp Hats, Crash & Ride).',
  createDefaultParams(trackIndex, track): Tr909Params {
    const voice = DEFAULT_909_VOICE_BY_TRACK[trackIndex % DEFAULT_909_VOICE_BY_TRACK.length] ?? 'bd';
    return {
      voice,
      level: 1.0,
      tune: 0,
      attack: voice === 'bd' ? 0.65 : voice === 'sd' ? 0.72 : 0.55,
      tone: voice === 'bd' ? 0.58 : 0.65,
      decay: voice === 'bd' ? 0.48 : voice === 'oh' ? 0.55 : voice === 'ch' ? 0.22 : 0.45,
      drive: voice === 'bd' ? 0.25 : 0.14,
      keyTrack: !track.isDrum,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: '909 Tone', min: 80, max: 16000, defaultValue: 4000, unit: 'Hz' },
    { key: 'ampDecay', label: '909 Decay', min: 0.04, max: 1.8, defaultValue: 0.45, unit: 's' },
    { key: 'fmDirt', label: '909 Attack/Snap', min: 0, max: 1, defaultValue: 0.65 },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Tr909Params): void {
    const {
      ctx,
      destination,
      startTime,
      velocity,
      overrides,
      noiseBuffers,
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    const params: Tr909Params = {
      voice: rawParams?.voice ?? 'bd',
      level: rawParams?.level ?? 1.0,
      tune: rawParams?.tune ?? 0,
      attack: rawParams?.attack ?? 0.6,
      tone: rawParams?.tone ?? 0.6,
      decay: rawParams?.decay ?? 0.45,
      drive: rawParams?.drive ?? 0.18,
      keyTrack: rawParams?.keyTrack ?? false,
    };

    const effTone =
      overrides.cutoff !== undefined
        ? Math.min(1, Math.max(0, Math.log(Math.max(80, overrides.cutoff) / 80) / Math.log(16000 / 80)))
        : params.tone;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(1, Math.max(0.02, (overrides.ampDecay - 0.04) / 1.4))
        : params.decay;
    const effAttack =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : params.attack;

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(Math.max(0, params.level) * velocity * 0.78, startTime);
    registerGain(outGain);

    let stageInput: AudioNode = outGain;
    let shaper: WaveShaperNode | null = null;
    if (params.drive > 0.02) {
      shaper = ctx.createWaveShaper();
      shaper.curve = make909SaturationCurve(params.drive);
      shaper.oversample = '2x';
      shaper.connect(outGain);
      stageInput = shaper;
    }
    outGain.connect(destination);

    const tuneMult = getTuneMultiplier(params.tune, voiceCtx, params.keyTrack);
    const whiteNoise = noiseBuffers?.white ?? createNoiseBuffer(ctx, 1.6);

    const scheduleCleanup = (
      primary: AudioScheduledSourceNode,
      allSources: AudioScheduledSourceNode[],
      allNodes: AudioNode[],
      stopAt: number
    ) => {
      primary.onended = () => {
        unregisterGain(outGain);
        for (const s of allSources) {
          if (s instanceof OscillatorNode) {
            unregisterOsc(s);
          }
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
        outGain.disconnect();
      };
      for (const s of allSources) {
        s.start(startTime);
        s.stop(stopAt);
      }
    };

    const voice = params.voice;

    // ------------------------------------------------------------------------
    // 1. 909 BASS DRUM (BD) — Fast punchy pitch-envelope + crisp click transient
    // ------------------------------------------------------------------------
    if (voice === 'bd') {
      const bodyOsc = ctx.createOscillator();
      const clickOsc = ctx.createOscillator();
      const clickNoise = ctx.createBufferSource();
      const clickBp = ctx.createBiquadFilter();
      const clickGain = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const baseHz = 54 * tuneMult;
      const decaySec = 0.14 + effDecay * 0.72;
      const stopAt = startTime + decaySec + 0.04;

      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(baseHz * (3.2 + effTone * 2.4), startTime);
      bodyOsc.frequency.exponentialRampToValueAtTime(baseHz * 1.35, startTime + 0.022);
      bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(28, baseHz * 0.92), startTime + decaySec);

      // Iconic 909 beater click (short triangle + filtered noise snap)
      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(1100 * tuneMult, startTime);
      clickOsc.frequency.exponentialRampToValueAtTime(140, startTime + 0.012);

      clickNoise.buffer = whiteNoise;
      clickNoise.loop = true;
      clickBp.type = 'bandpass';
      clickBp.frequency.setValueAtTime(2400, startTime);
      clickBp.Q.setValueAtTime(1.4, startTime);

      clickGain.gain.setValueAtTime(0.15 + effAttack * 0.85, startTime);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.014);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(280 + effTone * 3200, startTime);
      lp.Q.setValueAtTime(1.1, startTime);

      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(1.6, startTime + 0.0015);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

      bodyOsc.connect(lp);
      clickOsc.connect(clickGain);
      clickNoise.connect(clickBp);
      clickBp.connect(clickGain);
      clickGain.connect(lp);
      lp.connect(vca);
      vca.connect(stageInput);

      registerOsc(bodyOsc);
      registerOsc(clickOsc);
      scheduleCleanup(
        bodyOsc,
        [bodyOsc, clickOsc, clickNoise],
        [clickBp, clickGain, lp, vca],
        stopAt
      );
      return;
    }

    // ------------------------------------------------------------------------
    // 2. 909 SNARE DRUM (SD) — Punchy dual-osc body + bright crisp snare wires
    // ------------------------------------------------------------------------
    if (voice === 'sd') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      const noiseSrc = ctx.createBufferSource();
      const noiseBp = ctx.createBiquadFilter();
      const noiseHp = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();

      const bodyDecay = 0.07 + effDecay * 0.16;
      const noiseDecay = 0.1 + effDecay * 0.35;
      const stopAt = startTime + Math.max(bodyDecay, noiseDecay) + 0.04;

      osc1.type = 'triangle';
      osc2.type = 'sine';
      const f1 = (188 + effTone * 50) * tuneMult;
      const f2 = (340 + effTone * 85) * tuneMult;
      osc1.frequency.setValueAtTime(f1 * 1.45, startTime);
      osc1.frequency.exponentialRampToValueAtTime(f1, startTime + 0.02);
      osc2.frequency.setValueAtTime(f2 * 1.25, startTime);
      osc2.frequency.exponentialRampToValueAtTime(f2, startTime + 0.02);

      bodyGain.gain.setValueAtTime(0.9, startTime);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + bodyDecay);

      noiseSrc.buffer = whiteNoise;
      noiseSrc.loop = true;
      noiseHp.type = 'highpass';
      noiseHp.frequency.setValueAtTime(1100 + effTone * 1600, startTime);
      noiseBp.type = 'peaking';
      noiseBp.frequency.setValueAtTime(3600, startTime);
      noiseBp.gain.setValueAtTime(4.5, startTime);

      noiseGain.gain.setValueAtTime(0.12 + effAttack * 1.25, startTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + noiseDecay);

      osc1.connect(bodyGain);
      osc2.connect(bodyGain);
      bodyGain.connect(stageInput);

      noiseSrc.connect(noiseHp);
      noiseHp.connect(noiseBp);
      noiseBp.connect(noiseGain);
      noiseGain.connect(stageInput);

      registerOsc(osc1);
      registerOsc(osc2);
      scheduleCleanup(
        osc1,
        [osc1, osc2, noiseSrc],
        [bodyGain, noiseHp, noiseBp, noiseGain],
        stopAt
      );
      return;
    }

    // ------------------------------------------------------------------------
    // 3. 909 LOW / MID / HIGH TOMS (LT, MT, HT)
    // ------------------------------------------------------------------------
    if (voice === 'lt' || voice === 'mt' || voice === 'ht') {
      const baseMap = { lt: 96, mt: 142, ht: 205 };
      const bodyOsc = ctx.createOscillator();
      const clickNoise = ctx.createBufferSource();
      const clickGain = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const f0 = baseMap[voice] * tuneMult;
      const decaySec = 0.14 + effDecay * 0.45;
      const stopAt = startTime + decaySec + 0.04;

      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(f0 * (1.75 + effAttack * 0.9), startTime);
      bodyOsc.frequency.exponentialRampToValueAtTime(f0, startTime + 0.032);
      bodyOsc.frequency.exponentialRampToValueAtTime(f0 * 0.88, startTime + decaySec);

      clickNoise.buffer = whiteNoise;
      clickNoise.loop = true;
      clickGain.gain.setValueAtTime(0.18 * effAttack, startTime);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.012);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520 + effTone * 3800, startTime);

      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(1.25, startTime + 0.0015);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

      bodyOsc.connect(lp);
      clickNoise.connect(clickGain);
      clickGain.connect(lp);
      lp.connect(vca);
      vca.connect(stageInput);

      registerOsc(bodyOsc);
      scheduleCleanup(bodyOsc, [bodyOsc, clickNoise], [clickGain, lp, vca], stopAt);
      return;
    }

    // ------------------------------------------------------------------------
    // 4. 909 RIM SHOT (RS) — Sharp woody click
    // ------------------------------------------------------------------------
    if (voice === 'rs') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const decaySec = 0.016 + effDecay * 0.045;
      const stopAt = startTime + decaySec + 0.02;

      osc1.type = 'triangle';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(510 * tuneMult, startTime);
      osc2.frequency.setValueAtTime(1820 * tuneMult, startTime);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((1200 + effTone * 1600) * tuneMult, startTime);
      bp.Q.setValueAtTime(2.6 + effAttack * 2.2, startTime);

      vca.gain.setValueAtTime(1.35, startTime);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

      osc1.connect(bp);
      osc2.connect(bp);
      bp.connect(vca);
      vca.connect(stageInput);

      registerOsc(osc1);
      registerOsc(osc2);
      scheduleCleanup(osc1, [osc1, osc2], [bp, vca], stopAt);
      return;
    }

    // ------------------------------------------------------------------------
    // 5. 909 HAND CLAP (CP) — Tighter 3-burst clap + bright tail
    // ------------------------------------------------------------------------
    if (voice === 'cp') {
      const noiseSrc = ctx.createBufferSource();
      const bp = ctx.createBiquadFilter();
      const hp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const tailSec = 0.11 + effDecay * 0.38;
      const stopAt = startTime + tailSec + 0.05;

      noiseSrc.buffer = whiteNoise;
      noiseSrc.loop = true;

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250 + effTone * 1600, startTime);
      bp.Q.setValueAtTime(1.9, startTime);

      hp.type = 'highpass';
      hp.frequency.setValueAtTime(600, startTime);

      vca.gain.setValueAtTime(0.0001, startTime);
      const bursts = [0, 0.009, 0.018];
      for (const off of bursts) {
        vca.gain.setValueAtTime(1.3, startTime + off);
        vca.gain.exponentialRampToValueAtTime(0.22, startTime + off + 0.007);
      }
      vca.gain.setValueAtTime(0.85 + effAttack * 0.4, startTime + 0.025);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + tailSec);

      noiseSrc.connect(bp);
      bp.connect(hp);
      hp.connect(vca);
      vca.connect(stageInput);

      scheduleCleanup(noiseSrc, [noiseSrc], [bp, hp, vca], stopAt);
      return;
    }

    // ------------------------------------------------------------------------
    // 6. 909 HATS, CRASH & RIDE (CH, OH, CR, RD) — Crisp 6-bit metallic air
    // ------------------------------------------------------------------------
    const bankGain = ctx.createGain();
    const bp = ctx.createBiquadFilter();
    const hp = ctx.createBiquadFilter();
    const vca = ctx.createGain();
    const oscs: OscillatorNode[] = [];

    const decaySec =
      voice === 'ch'
        ? 0.032 + effDecay * 0.1
        : voice === 'oh'
          ? 0.16 + effDecay * 0.65
          : voice === 'rd'
            ? 0.35 + effDecay * 1.15
            : 0.45 + effDecay * 1.45;
    const stopAt = startTime + decaySec + 0.05;

    for (const f of METAL_909_FREQS) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f * tuneMult, startTime);
      osc.connect(bankGain);
      registerOsc(osc);
      oscs.push(osc);
    }

    bankGain.gain.setValueAtTime(voice === 'rd' ? 0.28 : 0.2, startTime);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(
      voice === 'cr'
        ? 5200 + effTone * 5000
        : voice === 'rd'
          ? 3800 + effTone * 4200
          : 7400 + effTone * 5400,
      startTime
    );
    bp.Q.setValueAtTime(voice === 'rd' ? 1.8 : 1.0, startTime);

    hp.type = 'highpass';
    hp.frequency.setValueAtTime(
      voice === 'cr' ? 3200 : voice === 'rd' ? 2400 : 6200 + effTone * 2800,
      startTime
    );

    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(voice === 'cr' || voice === 'rd' ? 0.85 : 1.05, startTime + 0.0015);
    vca.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    bankGain.connect(bp);
    bp.connect(hp);
    hp.connect(vca);
    vca.connect(stageInput);

    // Crisp PCM-style high-frequency air noise layer
    const airSrc = ctx.createBufferSource();
    const airHp = ctx.createBiquadFilter();
    const airGain = ctx.createGain();
    airSrc.buffer = whiteNoise;
    airSrc.loop = true;
    airHp.type = 'highpass';
    airHp.frequency.setValueAtTime(6800 + effTone * 2200, startTime);
    airGain.gain.setValueAtTime(0.22 + effAttack * 0.45, startTime);
    airGain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec * 0.9);
    airSrc.connect(airHp);
    airHp.connect(airGain);
    airGain.connect(vca);

    scheduleCleanup(
      oscs[0],
      [...oscs, airSrc],
      [bankGain, bp, hp, airHp, airGain, vca],
      stopAt
    );
  },
};
