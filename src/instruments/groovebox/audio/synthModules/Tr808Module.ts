/**
 * src/instruments/groovebox/audio/synthModules/Tr808Module.ts
 *
 * Authentic Web Audio synthesis clone of the Roland TR-808 Rhythm Composer.
 * Supports 11 classic analog drum & percussion voices:
 * BD (Bass Drum), SD (Snare Drum), LT/MT/HT (Toms), RS (Rimshot),
 * CP (Hand Clap), CB (Cowbell), CY (Cymbal), OH (Open Hat), CH (Closed Hat).
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type Tr808VoiceId =
  | 'bd'
  | 'sd'
  | 'lt'
  | 'mt'
  | 'ht'
  | 'rs'
  | 'cp'
  | 'cb'
  | 'cy'
  | 'oh'
  | 'ch';

export interface Tr808Params {
  voice: Tr808VoiceId;
  level: number; // 0..1.5
  tone: number; // 0..1
  decay: number; // 0..1
  snappy: number; // 0..1 (noise/click/snap/attack)
  tune: number; // -12..+12 semitones
  drive: number; // 0..1 warm analog saturation
  keyTrack: boolean; // Tune pitched voices (BD/Toms/CB) to incoming MIDI note
}

export const TR808_VOICE_META: {
  id: Tr808VoiceId;
  code: string;
  label: string;
  color: string;
  snappyLabel: string;
}[] = [
  { id: 'bd', code: 'BD', label: 'Bass Drum', color: '#EF4444', snappyLabel: 'ATTACK' },
  { id: 'sd', code: 'SD', label: 'Snare Drum', color: '#F97316', snappyLabel: 'SNAPPY' },
  { id: 'lt', code: 'LT', label: 'Low Tom', color: '#F59E0B', snappyLabel: 'PUNCH' },
  { id: 'mt', code: 'MT', label: 'Mid Tom', color: '#EAB308', snappyLabel: 'PUNCH' },
  { id: 'ht', code: 'HT', label: 'Hi Tom', color: '#FACC15', snappyLabel: 'PUNCH' },
  { id: 'rs', code: 'RS', label: 'Rim Shot', color: '#E5E7EB', snappyLabel: 'CLICK' },
  { id: 'cp', code: 'CP', label: 'Hand Clap', color: '#F3F4F6', snappyLabel: 'REVERB' },
  { id: 'cb', code: 'CB', label: 'Cowbell', color: '#D1D5DB', snappyLabel: 'BODY' },
  { id: 'cy', code: 'CY', label: 'Cymbal', color: '#FDE047', snappyLabel: 'SIZZLE' },
  { id: 'oh', code: 'OH', label: 'Open Hat', color: '#FB923C', snappyLabel: 'METAL' },
  { id: 'ch', code: 'CH', label: 'Closed Hat', color: '#F87171', snappyLabel: 'METAL' },
];

const DEFAULT_VOICE_BY_TRACK: Tr808VoiceId[] = [
  'bd',
  'sd',
  'ch',
  'oh',
  'cp',
  'cb',
  'lt',
  'cy',
];

// Classic 808 Schmitt-trigger 6-oscillator inharmonic metallic cluster (Hz)
const METAL_6_FREQS = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];

function makeSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = 1 + drive * 14;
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

function getTuneMultiplier(tuneSemis: number, voiceCtx: SynthVoiceContext, keyTrack: boolean): number {
  const semiOffset = keyTrack ? voiceCtx.noteEvent.midiNote - 36 : 0;
  return Math.pow(2, (tuneSemis + semiOffset) / 12);
}

export const Tr808Module: SynthModule<Tr808Params> = {
  id: 'tr-808',
  name: 'TR-808 Rhythm Composer',
  shortName: 'TR-808',
  badgeColor: '#F97316',
  description:
    'Classic 11-voice analog drum synthesizer (BD, SD, Toms, Clap, Cowbell, Metallic Hats/Cymbal).',
  createDefaultParams(trackIndex, track): Tr808Params {
    const voice = DEFAULT_VOICE_BY_TRACK[trackIndex % DEFAULT_VOICE_BY_TRACK.length] ?? 'bd';
    return {
      voice,
      level: 1.0,
      tone: voice === 'bd' ? 0.45 : voice === 'sd' ? 0.55 : 0.65,
      decay: voice === 'bd' ? 0.55 : voice === 'oh' ? 0.6 : voice === 'ch' ? 0.25 : 0.45,
      snappy: voice === 'sd' || voice === 'cp' ? 0.72 : 0.45,
      tune: 0,
      drive: voice === 'bd' ? 0.22 : 0.12,
      keyTrack: !track.isDrum,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: '808 Tone', min: 80, max: 16000, defaultValue: 3200, unit: 'Hz' },
    { key: 'ampDecay', label: '808 Decay', min: 0.04, max: 1.8, defaultValue: 0.45, unit: 's' },
    { key: 'fmDirt', label: '808 Snappy', min: 0, max: 1, defaultValue: 0.6 },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Tr808Params): void {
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

    const params: Tr808Params = {
      voice: rawParams?.voice ?? 'bd',
      level: rawParams?.level ?? 1.0,
      tone: rawParams?.tone ?? 0.5,
      decay: rawParams?.decay ?? 0.5,
      snappy: rawParams?.snappy ?? 0.6,
      tune: rawParams?.tune ?? 0,
      drive: rawParams?.drive ?? 0.15,
      keyTrack: rawParams?.keyTrack ?? false,
    };

    // Map optional P-lock / Kaoss overrides cleanly onto 808 controls
    const effTone =
      overrides.cutoff !== undefined
        ? Math.min(1, Math.max(0, Math.log(Math.max(80, overrides.cutoff) / 80) / Math.log(16000 / 80)))
        : params.tone;
    const effDecay =
      overrides.ampDecay !== undefined
        ? Math.min(1, Math.max(0.02, (overrides.ampDecay - 0.04) / 1.4))
        : params.decay;
    const effSnappy =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : params.snappy;

    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(Math.max(0, params.level) * velocity * 0.78, startTime);
    registerGain(outGain);

    // Optional warm analog saturation stage
    let stageInput: AudioNode = outGain;
    let shaper: WaveShaperNode | null = null;
    if (params.drive > 0.02) {
      shaper = ctx.createWaveShaper();
      shaper.curve = makeSaturationCurve(params.drive);
      shaper.oversample = '2x';
      shaper.connect(outGain);
      stageInput = shaper;
    }
    outGain.connect(destination);

    const tuneMult = getTuneMultiplier(params.tune, voiceCtx, params.keyTrack);
    const whiteNoise = noiseBuffers?.white ?? createNoiseBuffer(ctx, 1.5);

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
    // 1. BASS DRUM (BD) — Bridged-T resonant sine + punchy pitch drop + click
    // ------------------------------------------------------------------------
    if (voice === 'bd') {
      const bodyOsc = ctx.createOscillator();
      const clickOsc = ctx.createOscillator();
      const clickGain = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const baseHz = 50 * tuneMult;
      const decaySec = 0.14 + effDecay * 1.45;
      const stopAt = startTime + decaySec + 0.05;

      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(baseHz * (2.6 + effSnappy * 2.2), startTime);
      bodyOsc.frequency.exponentialRampToValueAtTime(baseHz * 1.15, startTime + 0.032);
      bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(24, baseHz * 0.88), startTime + decaySec);

      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(220 * tuneMult, startTime);
      clickOsc.frequency.exponentialRampToValueAtTime(55, startTime + 0.015);
      clickGain.gain.setValueAtTime(0.08 + effSnappy * 0.55, startTime);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.018);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(160 + effTone * 2400, startTime);
      lp.Q.setValueAtTime(0.9 + effTone * 1.8, startTime);

      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(1.55, startTime + 0.002);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

      bodyOsc.connect(lp);
      clickOsc.connect(clickGain);
      clickGain.connect(lp);
      lp.connect(vca);
      vca.connect(stageInput);

      registerOsc(bodyOsc);
      registerOsc(clickOsc);
      scheduleCleanup(bodyOsc, [bodyOsc, clickOsc], [clickGain, lp, vca], stopAt);
      return;
    }

    // ------------------------------------------------------------------------
    // 2. SNARE DRUM (SD) — Dual bridged-T drum bodies + highpassed snappy noise
    // ------------------------------------------------------------------------
    if (voice === 'sd') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      const noiseSrc = ctx.createBufferSource();
      const noiseHp = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();

      const bodyDecay = 0.08 + effDecay * 0.22;
      const noiseDecay = 0.09 + effDecay * 0.34;
      const stopAt = startTime + Math.max(bodyDecay, noiseDecay) + 0.04;

      osc1.type = 'triangle';
      osc2.type = 'sine';
      const f1 = (175 + effTone * 55) * tuneMult;
      const f2 = (325 + effTone * 95) * tuneMult;
      osc1.frequency.setValueAtTime(f1 * 1.35, startTime);
      osc1.frequency.exponentialRampToValueAtTime(f1, startTime + 0.025);
      osc2.frequency.setValueAtTime(f2 * 1.2, startTime);
      osc2.frequency.exponentialRampToValueAtTime(f2, startTime + 0.025);

      bodyGain.gain.setValueAtTime(0.95, startTime);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + bodyDecay);

      noiseSrc.buffer = whiteNoise;
      noiseSrc.loop = true;
      noiseHp.type = 'highpass';
      noiseHp.frequency.setValueAtTime(900 + effTone * 2200, startTime);
      noiseHp.Q.setValueAtTime(0.8, startTime);

      noiseGain.gain.setValueAtTime(0.05 + effSnappy * 1.25, startTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + noiseDecay);

      osc1.connect(bodyGain);
      osc2.connect(bodyGain);
      bodyGain.connect(stageInput);

      noiseSrc.connect(noiseHp);
      noiseHp.connect(noiseGain);
      noiseGain.connect(stageInput);

      registerOsc(osc1);
      registerOsc(osc2);
      scheduleCleanup(
        osc1,
        [osc1, osc2, noiseSrc],
        [bodyGain, noiseHp, noiseGain],
        stopAt
      );
      return;
    }

    // ------------------------------------------------------------------------
    // 3. LOW / MID / HIGH TOMS (LT, MT, HT)
    // ------------------------------------------------------------------------
    if (voice === 'lt' || voice === 'mt' || voice === 'ht') {
      const baseMap = { lt: 84, mt: 124, ht: 178 };
      const bodyOsc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const f0 = baseMap[voice] * tuneMult;
      const decaySec = 0.14 + effDecay * 0.55;
      const stopAt = startTime + decaySec + 0.04;

      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(f0 * (1.45 + effSnappy * 0.8), startTime);
      bodyOsc.frequency.exponentialRampToValueAtTime(f0, startTime + 0.045);
      bodyOsc.frequency.exponentialRampToValueAtTime(f0 * 0.86, startTime + decaySec);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(380 + effTone * 3200, startTime);

      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(1.25, startTime + 0.002);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

      bodyOsc.connect(lp);
      lp.connect(vca);
      vca.connect(stageInput);

      registerOsc(bodyOsc);
      scheduleCleanup(bodyOsc, [bodyOsc], [lp, vca], stopAt);
      return;
    }

    // ------------------------------------------------------------------------
    // 4. RIM SHOT (RS) — Woody bridged-T ping
    // ------------------------------------------------------------------------
    if (voice === 'rs') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const decaySec = 0.018 + effDecay * 0.055;
      const stopAt = startTime + decaySec + 0.02;

      osc1.type = 'triangle';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(465 * tuneMult, startTime);
      osc2.frequency.setValueAtTime(1660 * tuneMult, startTime);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((900 + effTone * 1600) * tuneMult, startTime);
      bp.Q.setValueAtTime(2.4 + effSnappy * 2.5, startTime);

      vca.gain.setValueAtTime(1.3, startTime);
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
    // 5. HAND CLAP (CP) — 4-burst 808 clap envelope + reverb noise tail
    // ------------------------------------------------------------------------
    if (voice === 'cp') {
      const noiseSrc = ctx.createBufferSource();
      const bp = ctx.createBiquadFilter();
      const hp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const tailSec = 0.14 + effDecay * 0.45 + effSnappy * 0.25;
      const stopAt = startTime + tailSec + 0.06;

      noiseSrc.buffer = whiteNoise;
      noiseSrc.loop = true;

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950 + effTone * 1400, startTime);
      bp.Q.setValueAtTime(2.1, startTime);

      hp.type = 'highpass';
      hp.frequency.setValueAtTime(420, startTime);

      // Authentic 4-hit TR-808 clap sawtooth bursts (0, 10ms, 20ms, 30ms)
      vca.gain.setValueAtTime(0.0001, startTime);
      const burstOffsets = [0, 0.011, 0.022, 0.033];
      for (const off of burstOffsets) {
        vca.gain.setValueAtTime(1.25, startTime + off);
        vca.gain.exponentialRampToValueAtTime(0.18, startTime + off + 0.009);
      }
      vca.gain.setValueAtTime(0.75 + effSnappy * 0.45, startTime + 0.034);
      vca.gain.exponentialRampToValueAtTime(0.0001, startTime + tailSec);

      noiseSrc.connect(bp);
      bp.connect(hp);
      hp.connect(vca);
      vca.connect(stageInput);

      scheduleCleanup(noiseSrc, [noiseSrc], [bp, hp, vca], stopAt);
      return;
    }

    // ------------------------------------------------------------------------
    // 6. COWBELL (CB) — Dual square waves (540Hz & 800Hz) through bandpass
    // ------------------------------------------------------------------------
    if (voice === 'cb') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const vca = ctx.createGain();

      const decaySec = 0.09 + effDecay * 0.48;
      const stopAt = startTime + decaySec + 0.03;

      osc1.type = 'square';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(540 * tuneMult, startTime);
      osc2.frequency.setValueAtTime(800 * tuneMult, startTime);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((650 + effTone * 950) * tuneMult, startTime);
      bp.Q.setValueAtTime(2.8 + effSnappy * 2.5, startTime);

      vca.gain.setValueAtTime(0.95, startTime);
      vca.gain.exponentialRampToValueAtTime(0.28, startTime + 0.035);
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
    // 7. METALLIC CYMBAL / OPEN HAT / CLOSED HAT (CY, OH, CH)
    //    Classic 6-oscillator inharmonic square bank + crisp highpass/bandpass
    // ------------------------------------------------------------------------
    const bankGain = ctx.createGain();
    const bp = ctx.createBiquadFilter();
    const hp = ctx.createBiquadFilter();
    const vca = ctx.createGain();
    const oscs: OscillatorNode[] = [];

    const decaySec =
      voice === 'ch'
        ? 0.035 + effDecay * 0.11
        : voice === 'oh'
          ? 0.16 + effDecay * 0.72
          : 0.35 + effDecay * 1.25;
    const stopAt = startTime + decaySec + 0.05;

    for (const f of METAL_6_FREQS) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f * tuneMult, startTime);
      osc.connect(bankGain);
      registerOsc(osc);
      oscs.push(osc);
    }

    bankGain.gain.setValueAtTime(0.22 + effSnappy * 0.12, startTime);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(
      voice === 'cy' ? 4200 + effTone * 5000 : 6200 + effTone * 5200,
      startTime
    );
    bp.Q.setValueAtTime(voice === 'cy' ? 0.9 : 1.35, startTime);

    hp.type = 'highpass';
    hp.frequency.setValueAtTime(voice === 'cy' ? 2800 + effTone * 2400 : 5200 + effTone * 3000, startTime);

    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(voice === 'cy' ? 0.85 : 1.05, startTime + 0.002);
    vca.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    bankGain.connect(bp);
    bp.connect(hp);
    hp.connect(vca);
    vca.connect(stageInput);

    // Subtle sizzle noise layer for Cymbal/OH air
    const airSrc = ctx.createBufferSource();
    const airHp = ctx.createBiquadFilter();
    const airGain = ctx.createGain();
    airSrc.buffer = whiteNoise;
    airSrc.loop = true;
    airHp.type = 'highpass';
    airHp.frequency.setValueAtTime(7500, startTime);
    airGain.gain.setValueAtTime(0.08 + effSnappy * 0.25, startTime);
    airGain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec * 0.85);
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
