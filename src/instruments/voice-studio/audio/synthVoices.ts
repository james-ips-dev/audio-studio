import type {
  BassSynthPreset,
  ChordSynthPreset,
  LeadSynthPreset,
} from '../state/types';

export interface ActiveVoiceHandle {
  stopAt: number;
  steal: (now: number) => void;
}

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  F: 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
};

const noiseBufferCache = new WeakMap<AudioContext, AudioBuffer>();
const reverbBufferCache = new WeakMap<AudioContext, AudioBuffer>();

export function noteToFrequency(noteStr: string): number | null {
  const match = /^([A-Ga-g])([#bB]?)(-?\d)$/.exec(noteStr.trim());
  if (!match) return null;

  const letter = match[1].toUpperCase();
  const accidental = match[2].toUpperCase();
  const octave = parseInt(match[3], 10);
  const semitone = NOTE_SEMITONES[`${letter}${accidental}`];
  if (semitone === undefined || Number.isNaN(octave)) return null;

  const midi = Math.min(108, Math.max(12, (octave + 1) * 12 + semitone));
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function getSharedNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const existing = noiseBufferCache.get(ctx);
  if (existing) return existing;

  const length = Math.floor(ctx.sampleRate * 1.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache.set(ctx, buffer);
  return buffer;
}

export function getSharedReverbImpulse(ctx: AudioContext): AudioBuffer {
  const existing = reverbBufferCache.get(ctx);
  if (existing) return existing;

  const durationSec = 1.85;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const norm = i / length;
      const env = Math.pow(1 - norm, 2.8);
      // Subtle pre-delay & early reflection shimmer
      const earlyBoost = i < ctx.sampleRate * 0.04 ? 0.55 : 1.0;
      channelData[i] = (Math.random() * 2 - 1) * env * earlyBoost * 0.65;
    }
  }

  reverbBufferCache.set(ctx, buffer);
  return buffer;
}

function makeVoiceHandle(
  stopAt: number,
  envGain: GainNode,
  sources: AudioScheduledSourceNode[]
): ActiveVoiceHandle {
  let stolen = false;
  return {
    stopAt,
    steal(now: number) {
      if (stolen) return;
      stolen = true;
      try {
        envGain.gain.cancelScheduledValues(now);
        envGain.gain.setValueAtTime(Math.max(0.0001, envGain.gain.value), now);
        envGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.006);
        for (const src of sources) {
          try {
            src.stop(now + 0.008);
          } catch {
            // Already stopped
          }
        }
      } catch {
        // Context closing
      }
    },
  };
}

/* ============================================================================
   DRUM SYNTHESIS (Balanced within [-1, +1] headroom — zero harsh clipping)
   ============================================================================ */

export function triggerKick(
  ctx: AudioContext,
  dest: AudioNode,
  time: number,
  velocity: number
): ActiveVoiceHandle {
  const vel = Math.min(1, Math.max(0.05, velocity));
  const env = ctx.createGain();
  const bodyOsc = ctx.createOscillator();
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();

  bodyOsc.type = 'sine';
  bodyOsc.frequency.setValueAtTime(148, time);
  bodyOsc.frequency.exponentialRampToValueAtTime(48, time + 0.065);
  bodyOsc.frequency.exponentialRampToValueAtTime(36, time + 0.32);

  clickOsc.type = 'triangle';
  clickOsc.frequency.setValueAtTime(340, time);
  clickOsc.frequency.exponentialRampToValueAtTime(70, time + 0.02);

  clickGain.gain.setValueAtTime(0.24 * vel, time);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.024);

  const peak = 0.76 * vel;
  env.gain.setValueAtTime(0.001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.34);

  bodyOsc.connect(env);
  clickOsc.connect(clickGain);
  clickGain.connect(env);
  env.connect(dest);

  const stopAt = time + 0.36;
  bodyOsc.start(time);
  clickOsc.start(time);
  bodyOsc.stop(stopAt);
  clickOsc.stop(time + 0.03);

  return makeVoiceHandle(stopAt, env, [bodyOsc, clickOsc]);
}

export function triggerSnare(
  ctx: AudioContext,
  dest: AudioNode,
  time: number,
  velocity: number
): ActiveVoiceHandle {
  const vel = Math.min(1, Math.max(0.05, velocity));
  const masterEnv = ctx.createGain();
  masterEnv.gain.setValueAtTime(1, time);

  // Tuned drum body
  const toneOsc = ctx.createOscillator();
  const toneGain = ctx.createGain();
  toneOsc.type = 'triangle';
  toneOsc.frequency.setValueAtTime(205, time);
  toneOsc.frequency.exponentialRampToValueAtTime(118, time + 0.075);

  toneGain.gain.setValueAtTime(0.32 * vel, time);
  toneGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

  // Crisp wire noise
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = getSharedNoiseBuffer(ctx);
  const noiseFilter = ctx.createBiquadFilter();
  noiseFilter.type = 'highpass';
  noiseFilter.frequency.setValueAtTime(1350, time);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.001, time);
  noiseGain.gain.linearRampToValueAtTime(0.38 * vel, time + 0.002);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

  toneOsc.connect(toneGain);
  toneGain.connect(masterEnv);

  noiseSrc.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(masterEnv);

  masterEnv.connect(dest);

  const stopAt = time + 0.2;
  toneOsc.start(time);
  noiseSrc.start(time);
  toneOsc.stop(time + 0.12);
  noiseSrc.stop(stopAt);

  return makeVoiceHandle(stopAt, masterEnv, [toneOsc, noiseSrc]);
}

export function triggerHiHat(
  ctx: AudioContext,
  dest: AudioNode,
  time: number,
  velocity: number
): ActiveVoiceHandle {
  const vel = Math.min(1, Math.max(0.05, velocity));
  const isOpenAccent = vel >= 0.82;
  const decaySec = isOpenAccent ? 0.19 : 0.058;

  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = getSharedNoiseBuffer(ctx);

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.setValueAtTime(8600, time);
  bandpass.Q.setValueAtTime(1.4, time);

  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.setValueAtTime(6400, time);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.001, time);
  env.gain.linearRampToValueAtTime(0.32 * vel, time + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0001, time + decaySec);

  noiseSrc.connect(bandpass);
  bandpass.connect(highpass);
  highpass.connect(env);
  env.connect(dest);

  const stopAt = time + decaySec + 0.02;
  noiseSrc.start(time);
  noiseSrc.stop(stopAt);

  return makeVoiceHandle(stopAt, env, [noiseSrc]);
}

export function triggerPerc(
  ctx: AudioContext,
  dest: AudioNode,
  time: number,
  velocity: number
): ActiveVoiceHandle {
  const vel = Math.min(1, Math.max(0.05, velocity));
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = getSharedNoiseBuffer(ctx);

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1450, time);
  bp.Q.setValueAtTime(2.2, time);

  // Classic 909 triple-micro-burst clap envelope
  const env = ctx.createGain();
  const peak = 0.36 * vel;
  env.gain.setValueAtTime(0.001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.002);
  env.gain.exponentialRampToValueAtTime(0.06 * vel, time + 0.010);
  env.gain.linearRampToValueAtTime(peak * 0.88, time + 0.012);
  env.gain.exponentialRampToValueAtTime(0.06 * vel, time + 0.021);
  env.gain.linearRampToValueAtTime(peak * 0.95, time + 0.024);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

  noiseSrc.connect(bp);
  bp.connect(env);
  env.connect(dest);

  const stopAt = time + 0.18;
  noiseSrc.start(time);
  noiseSrc.stop(stopAt);

  return makeVoiceHandle(stopAt, env, [noiseSrc]);
}

/* ============================================================================
   MELODIC SYNTH PRESETS (Chords, Bassline, Lead)
   ============================================================================ */

export function triggerChordVoice(
  ctx: AudioContext,
  dest: AudioNode,
  preset: ChordSynthPreset,
  freq: number,
  time: number,
  durationSec: number,
  velocity: number
): ActiveVoiceHandle {
  const vel = Math.min(1, Math.max(0.05, velocity));
  const dur = Math.max(0.06, durationSec);
  const env = ctx.createGain();
  const sources: AudioScheduledSourceNode[] = [];

  if (preset === 'electricPiano') {
    // Classic FM Rhodes tine + warm sine body
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 7, time);

    modGain.gain.setValueAtTime(freq * 1.45 * vel, time);
    modGain.gain.exponentialRampToValueAtTime(freq * 0.06, time + 0.16);

    const release = 0.18;
    const stopAt = time + dur + release;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.20 * vel, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.11 * vel, time + Math.min(dur, 0.28));
    env.gain.setValueAtTime(0.11 * vel, time + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.01);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(dest);

    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt);
    mod.stop(stopAt);
    sources.push(carrier, mod);
    return makeVoiceHandle(stopAt, env, sources);
  }

  if (preset === 'glassPluck') {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();

    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(freq, time);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 3, time);

    modGain.gain.setValueAtTime(freq * 2.1 * vel, time);
    modGain.gain.exponentialRampToValueAtTime(1, time + 0.14);

    const release = 0.22;
    const stopAt = time + dur + release;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.19 * vel, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.05 * vel, time + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.01);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(dest);

    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt);
    mod.stop(stopAt);
    sources.push(carrier, mod);
    return makeVoiceHandle(stopAt, env, sources);
  }

  // warmPad or analogBrass (dual detuned oscillators + voice filter)
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const vcf = ctx.createBiquadFilter();

  osc1.type = 'sawtooth';
  osc2.type = preset === 'warmPad' ? 'triangle' : 'sawtooth';

  const detuneCents = preset === 'warmPad' ? 8 : 12;
  osc1.frequency.setValueAtTime(freq, time);
  osc2.frequency.setValueAtTime(freq, time);
  osc1.detune.setValueAtTime(-detuneCents, time);
  osc2.detune.setValueAtTime(detuneCents, time);

  vcf.type = 'lowpass';
  if (preset === 'analogBrass') {
    vcf.Q.setValueAtTime(2.0, time);
    vcf.frequency.setValueAtTime(420, time);
    vcf.frequency.exponentialRampToValueAtTime(3800 * vel + 600, time + 0.065);
    vcf.frequency.exponentialRampToValueAtTime(1700, time + dur);
  } else {
    vcf.Q.setValueAtTime(0.9, time);
    vcf.frequency.setValueAtTime(2300, time);
  }

  const attack = preset === 'warmPad' ? 0.045 : 0.018;
  const release = preset === 'warmPad' ? 0.26 : 0.14;
  const stopAt = time + dur + release;
  const peak = preset === 'warmPad' ? 0.15 * vel : 0.16 * vel;

  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + attack);
  env.gain.setValueAtTime(peak * 0.86, time + Math.max(attack + 0.01, dur));
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.01);

  osc1.connect(vcf);
  osc2.connect(vcf);
  vcf.connect(env);
  env.connect(dest);

  osc1.start(time);
  osc2.start(time);
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  sources.push(osc1, osc2);

  return makeVoiceHandle(stopAt, env, sources);
}

export function triggerBassVoice(
  ctx: AudioContext,
  dest: AudioNode,
  preset: BassSynthPreset,
  freq: number,
  time: number,
  durationSec: number,
  velocity: number
): ActiveVoiceHandle {
  const vel = Math.min(1, Math.max(0.05, velocity));
  const dur = Math.max(0.05, durationSec);
  const env = ctx.createGain();
  const sources: AudioScheduledSourceNode[] = [];

  if (preset === 'acidBass') {
    const osc = ctx.createOscillator();
    const vcf = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    vcf.type = 'lowpass';
    vcf.Q.setValueAtTime(8.2, time);
    const peakCutoff = 420 + vel * 3400;
    vcf.frequency.setValueAtTime(peakCutoff, time);
    vcf.frequency.exponentialRampToValueAtTime(210, time + Math.min(0.16, dur + 0.04));

    const stopAt = time + dur + 0.05;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.42 * vel, time + 0.004);
    env.gain.setValueAtTime(0.34 * vel, time + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.005);

    osc.connect(vcf);
    vcf.connect(env);
    env.connect(dest);

    osc.start(time);
    osc.stop(stopAt);
    sources.push(osc);
    return makeVoiceHandle(stopAt, env, sources);
  }

  if (preset === 'fmDonk') {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 2, time);

    modGain.gain.setValueAtTime(freq * 3.1 * vel, time);
    modGain.gain.exponentialRampToValueAtTime(freq * 0.15, time + 0.095);

    const stopAt = time + dur + 0.06;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.48 * vel, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.22 * vel, time + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.005);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(dest);

    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt);
    mod.stop(stopAt);
    sources.push(carrier, mod);
    return makeVoiceHandle(stopAt, env, sources);
  }

  if (preset === 'reeseBass') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const vcf = ctx.createBiquadFilter();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    sub.type = 'sine';

    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-16, time);
    osc2.detune.setValueAtTime(16, time);

    vcf.type = 'lowpass';
    vcf.frequency.setValueAtTime(920, time);
    vcf.Q.setValueAtTime(1.6, time);

    const stopAt = time + dur + 0.08;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.32 * vel, time + 0.012);
    env.gain.setValueAtTime(0.28 * vel, time + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.006);

    osc1.connect(vcf);
    osc2.connect(vcf);
    sub.connect(vcf);
    vcf.connect(env);
    env.connect(dest);

    osc1.start(time);
    osc2.start(time);
    sub.start(time);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    sub.stop(stopAt);
    sources.push(osc1, osc2, sub);
    return makeVoiceHandle(stopAt, env, sources);
  }

  // subBass default: weighty sine fundamental + subtle octave harmonic punch
  const subOsc = ctx.createOscillator();
  const warmOsc = ctx.createOscillator();
  const warmGain = ctx.createGain();

  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(freq * 1.35, time);
  subOsc.frequency.exponentialRampToValueAtTime(freq, time + 0.022);

  warmOsc.type = 'triangle';
  warmOsc.frequency.setValueAtTime(freq * 2, time);
  warmGain.gain.setValueAtTime(0.16, time);

  const stopAt = time + dur + 0.06;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(0.50 * vel, time + 0.006);
  env.gain.setValueAtTime(0.42 * vel, time + dur);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.006);

  subOsc.connect(env);
  warmOsc.connect(warmGain);
  warmGain.connect(env);
  env.connect(dest);

  subOsc.start(time);
  warmOsc.start(time);
  subOsc.stop(stopAt);
  warmOsc.stop(stopAt);
  sources.push(subOsc, warmOsc);

  return makeVoiceHandle(stopAt, env, sources);
}

export function triggerLeadVoice(
  ctx: AudioContext,
  dest: AudioNode,
  preset: LeadSynthPreset,
  freq: number,
  time: number,
  durationSec: number,
  velocity: number
): ActiveVoiceHandle {
  const vel = Math.min(1, Math.max(0.05, velocity));
  const dur = Math.max(0.05, durationSec);
  const env = ctx.createGain();
  const sources: AudioScheduledSourceNode[] = [];

  if (preset === 'bellFm') {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 3.5, time);

    modGain.gain.setValueAtTime(freq * 2.4 * vel, time);
    modGain.gain.exponentialRampToValueAtTime(1, time + 0.24);

    const stopAt = time + dur + 0.28;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.26 * vel, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.08 * vel, time + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.01);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(dest);

    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt);
    mod.stop(stopAt);
    sources.push(carrier, mod);
    return makeVoiceHandle(stopAt, env, sources);
  }

  if (preset === 'softFlute') {
    const osc = ctx.createOscillator();
    const airSrc = ctx.createBufferSource();
    const airBp = ctx.createBiquadFilter();
    const airGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    airSrc.buffer = getSharedNoiseBuffer(ctx);
    airBp.type = 'bandpass';
    airBp.frequency.setValueAtTime(freq * 2, time);
    airBp.Q.setValueAtTime(4.0, time);
    airGain.gain.setValueAtTime(0.035 * vel, time);

    const stopAt = time + dur + 0.16;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.28 * vel, time + 0.035);
    env.gain.setValueAtTime(0.24 * vel, time + Math.max(0.04, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.01);

    osc.connect(env);
    airSrc.connect(airBp);
    airBp.connect(airGain);
    airGain.connect(env);
    env.connect(dest);

    osc.start(time);
    airSrc.start(time);
    osc.stop(stopAt);
    airSrc.stop(stopAt);
    sources.push(osc, airSrc);
    return makeVoiceHandle(stopAt, env, sources);
  }

  if (preset === 'syncLead') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const vcf = ctx.createBiquadFilter();

    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);
    osc2.detune.setValueAtTime(9, time);

    vcf.type = 'lowpass';
    vcf.Q.setValueAtTime(3.2, time);
    vcf.frequency.setValueAtTime(5200, time);

    const stopAt = time + dur + 0.1;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.22 * vel, time + 0.006);
    env.gain.setValueAtTime(0.18 * vel, time + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.008);

    osc1.connect(vcf);
    osc2.connect(vcf);
    vcf.connect(env);
    env.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    sources.push(osc1, osc2);
    return makeVoiceHandle(stopAt, env, sources);
  }

  // pluck default
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const vcf = ctx.createBiquadFilter();

  osc1.type = 'sawtooth';
  osc2.type = 'triangle';
  osc1.frequency.setValueAtTime(freq, time);
  osc2.frequency.setValueAtTime(freq * 2, time);
  osc1.detune.setValueAtTime(-5, time);
  osc2.detune.setValueAtTime(5, time);

  vcf.type = 'lowpass';
  vcf.Q.setValueAtTime(2.4, time);
  vcf.frequency.setValueAtTime(5800 * vel + 900, time);
  vcf.frequency.exponentialRampToValueAtTime(750, time + Math.min(0.22, dur + 0.06));

  const stopAt = time + dur + 0.12;
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(0.27 * vel, time + 0.004);
  env.gain.exponentialRampToValueAtTime(0.07 * vel, time + dur);
  env.gain.exponentialRampToValueAtTime(0.0001, stopAt - 0.008);

  osc1.connect(vcf);
  osc2.connect(vcf);
  vcf.connect(env);
  env.connect(dest);

  osc1.start(time);
  osc2.start(time);
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  sources.push(osc1, osc2);

  return makeVoiceHandle(stopAt, env, sources);
}
