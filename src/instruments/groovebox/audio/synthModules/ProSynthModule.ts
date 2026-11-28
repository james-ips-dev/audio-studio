/**
 * src/instruments/groovebox/audio/synthModules/ProSynthModule.ts
 *
 * Standard built-in Groovebox synth engine wrapped as a pluggable SynthModule.
 * Preserves 100% of the existing ProSynth synthesis behavior (Kick synthesis on
 * Track 0 + Multi-Oscillator/FM/Sub/Noise synthesis on Tracks 1..7).
 */

import { createTrackDefaultSynth } from '../../presets/factoryPresets';
import type { ProSynthConfig } from '../../types';
import type { SynthModule, SynthVoiceContext } from './types';

export const ProSynthModule: SynthModule<ProSynthConfig> = {
  id: 'pro-synth',
  name: 'ProSynth Studio',
  shortName: 'PRO SYNTH',
  badgeColor: '#38BDF8',
  description:
    'Dual-oscillator + FM + dual sub + noise subtractive synthesizer with 3 envelopes and mod matrix.',
  createDefaultParams: (trackIndex) => createTrackDefaultSynth(trackIndex),
  automatableParams: [
    { key: 'cutoff', label: 'Filter Cutoff', min: 20, max: 18000, defaultValue: 2200, unit: 'Hz' },
    { key: 'resonance', label: 'Resonance', min: 0.5, max: 18, defaultValue: 2.0, unit: 'Q' },
    { key: 'fmDirt', label: 'FM Depth', min: 0, max: 1, defaultValue: 0 },
    { key: 'ampDecay', label: 'Amp Decay', min: 0.03, max: 2.5, defaultValue: 0.35, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, synth: ProSynthConfig): void {
    const {
      ctx,
      destination,
      track: trk,
      trackIndex,
      noteEvent,
      startTime,
      gateDurationSec,
      velocity: vel,
      cutoff,
      resonance,
      fmDepth,
      ampDecay,
      baseFreq,
      slopCents,
      transAtk,
      transSus,
      isTied,
      noiseBuffers,
      prevMonophonicFreq,
      setLastMonophonicFreq,
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    // Specialized Kick synthesis (Track 0)
    if (trackIndex === 0) {
      const kickOsc = ctx.createOscillator();
      const clickOsc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const vca = ctx.createGain();
      registerGain(vca);
      registerOsc(kickOsc);

      kickOsc.type = 'sine';
      const punchMult = 1 + Math.max(0.2, synth.beginnerMacros.pitchEnv) * 3.2;
      kickOsc.frequency.setValueAtTime(baseFreq * punchMult, startTime);
      kickOsc.frequency.exponentialRampToValueAtTime(
        Math.max(32, baseFreq),
        startTime + 0.055
      );
      kickOsc.frequency.exponentialRampToValueAtTime(
        Math.max(28, baseFreq * 0.78),
        startTime + Math.max(0.12, ampDecay)
      );

      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(baseFreq * 5, startTime);
      clickOsc.frequency.exponentialRampToValueAtTime(60, startTime + 0.02);
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.35 * fmDepth, startTime);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.025);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(120, cutoff * 4), startTime);

      const totalDur = isTied
        ? Math.max(gateDurationSec, ampDecay)
        : Math.max(0.1, ampDecay);
      vca.gain.setValueAtTime(0.0001, startTime);
      vca.gain.linearRampToValueAtTime(3.27 * vel, startTime + 0.003);
      if (isTied) {
        const holdEnd = startTime + Math.max(0.04, gateDurationSec * 0.88);
        vca.gain.exponentialRampToValueAtTime(
          2.48 * vel,
          startTime + Math.min(0.08, gateDurationSec * 0.3)
        );
        vca.gain.setValueAtTime(2.48 * vel, holdEnd);
        vca.gain.exponentialRampToValueAtTime(0.0001, startTime + totalDur + 0.04);
      } else {
        vca.gain.exponentialRampToValueAtTime(0.0001, startTime + totalDur);
      }

      kickOsc.connect(filter);
      clickOsc.connect(clickGain);
      clickGain.connect(filter);
      filter.connect(vca);
      vca.connect(destination);

      kickOsc.start(startTime);
      clickOsc.start(startTime);
      kickOsc.stop(startTime + totalDur + 0.06);
      clickOsc.stop(startTime + 0.03);
      kickOsc.onended = () => {
        unregisterGain(vca);
        unregisterOsc(kickOsc);
        kickOsc.disconnect();
        clickOsc.disconnect();
        clickGain.disconnect();
        filter.disconnect();
        vca.disconnect();
      };
      return;
    }

    // Full Multi-Oscillator + Sub + Noise Voice Graph for Tracks 1..7
    const filter = ctx.createBiquadFilter();
    filter.type =
      synth.filter.type === 'hp12'
        ? 'highpass'
        : synth.filter.type === 'bp12'
          ? 'bandpass'
          : synth.filter.type === 'notch'
            ? 'notch'
            : 'lowpass';

    const velCutoffBoost =
      vel * (synth.filter.velocityTimbre || 0.4) * 2600;
    const envTargetCutoff = Math.min(
      18000,
      Math.max(
        40,
        cutoff + velCutoffBoost + synth.filter.envDepth * 4200
      )
    );

    const vca = ctx.createGain();
    registerGain(vca);
    const attackSec = Math.max(
      0.002,
      synth.ampEnv.attack * Math.max(0.25, 1 - transAtk * 0.65)
    );
    const decaySec = Math.max(
      0.03,
      ampDecay * Math.max(0.4, 1 + transSus * 0.65)
    );
    const sustainLvl = isTied
      ? Math.max(0.72, synth.ampEnv.sustain)
      : trk.isDrum
        ? 0.0001
        : Math.max(0.001, synth.ampEnv.sustain);
    const releaseSec = Math.max(0.03, synth.ampEnv.release);

    const isHatTrack = trackIndex === 2 || trackIndex === 3;
    const baseTrackGain = isHatTrack
      ? 2.45
      : trk.isDrum
        ? 2.48
        : trackIndex === 6
          ? 0.15
          : 0.21;
    const peakGain =
      baseTrackGain *
      vel *
      (1 + Math.max(0, transAtk) * 0.35);
    const noteOffTime =
      trk.isDrum && !isTied
        ? startTime + attackSec + decaySec
        : startTime + Math.max(gateDurationSec, attackSec + 0.02);
    const stopTime = noteOffTime + releaseSec + 0.03;

    filter.frequency.setValueAtTime(
      Math.min(18000, Math.max(40, cutoff)),
      startTime
    );
    filter.frequency.linearRampToValueAtTime(
      envTargetCutoff,
      startTime + Math.max(0.003, synth.filterEnv.attack)
    );
    if (isTied) {
      const heldCutoff = Math.min(
        18000,
        Math.max(cutoff, cutoff + (envTargetCutoff - cutoff) * 0.65)
      );
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(45, heldCutoff),
        startTime +
          Math.max(0.02, synth.filterEnv.attack + synth.filterEnv.decay)
      );
      filter.frequency.setValueAtTime(Math.max(45, heldCutoff), noteOffTime);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(45, cutoff),
        stopTime
      );
    } else {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(45, cutoff),
        startTime +
          Math.max(0.02, synth.filterEnv.attack + synth.filterEnv.decay)
      );
    }
    filter.Q.setValueAtTime(
      Math.min(18, Math.max(0.5, resonance)),
      startTime
    );

    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    if (trk.isDrum && !isTied) {
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime);
    } else {
      const decEnd = Math.min(noteOffTime, startTime + attackSec + decaySec);
      vca.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, peakGain * sustainLvl),
        decEnd
      );
      vca.gain.setValueAtTime(
        Math.max(0.0001, peakGain * sustainLvl),
        noteOffTime
      );
      vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec);
    }

    filter.connect(vca);
    vca.connect(destination);

    const activeSourceNodes: AudioScheduledSourceNode[] = [];

    // Portamento / Glide calculation
    const prevFreq = prevMonophonicFreq || baseFreq;
    setLastMonophonicFreq(baseFreq);
    const glideSec =
      synth.voice.glideTime > 0 &&
      (noteEvent.glide || synth.voice.glideTrigger === 'always')
        ? synth.voice.glideTime / 1000
        : 0;

    // OSC 1 (with optional Unison / SuperSaw stack)
    if (synth.osc1.level > 0.01) {
      const unisonCount =
        synth.osc1.wave === 'supersaw' || synth.voice.mode === 'unison'
          ? Math.min(3, Math.max(2, synth.voice.unisonVoices))
          : 1;

      for (let u = 0; u < unisonCount; u++) {
        const osc1 = ctx.createOscillator();
        const osc1Gain = ctx.createGain();
        osc1.type =
          synth.osc1.wave === 'supersaw'
            ? 'sawtooth'
            : synth.osc1.wave === 'pwm'
              ? 'square'
              : synth.osc1.wave;

        const osc1Freq = baseFreq * Math.pow(2, synth.osc1.coarse / 12);
        if (glideSec > 0) {
          osc1.frequency.setValueAtTime(prevFreq, startTime);
          osc1.frequency.exponentialRampToValueAtTime(
            osc1Freq,
            startTime + glideSec
          );
        } else {
          osc1.frequency.setValueAtTime(osc1Freq, startTime);
        }

        const spreadDetune =
          unisonCount > 1
            ? (u - (unisonCount - 1) / 2) * synth.voice.unisonDetune
            : 0;
        osc1.detune.setValueAtTime(
          synth.osc1.fine + spreadDetune + slopCents,
          startTime
        );

        osc1Gain.gain.value = synth.osc1.level / Math.sqrt(unisonCount);
        osc1.connect(osc1Gain);
        osc1Gain.connect(filter);
        osc1.start(startTime);
        osc1.stop(stopTime);
        registerOsc(osc1);
        activeSourceNodes.push(osc1);

        // OSC 2 (Secondary + FM Modulator onto OSC 1 when u === 0)
        if (u === 0 && (synth.osc2.level > 0.01 || fmDepth > 0.01)) {
          const osc2 = ctx.createOscillator();
          osc2.type =
            synth.osc2.wave === 'supersaw' || synth.osc2.wave === 'pwm'
              ? 'sawtooth'
              : synth.osc2.wave;
          const osc2Freq = baseFreq * Math.pow(2, synth.osc2.coarse / 12);
          osc2.frequency.setValueAtTime(osc2Freq, startTime);
          osc2.detune.setValueAtTime(synth.osc2.fine, startTime);

          if (fmDepth > 0.01) {
            const fmGain = ctx.createGain();
            fmGain.gain.setValueAtTime(fmDepth * baseFreq * 2.5, startTime);
            osc2.connect(fmGain);
            fmGain.connect(osc1.frequency);
          }

          if (synth.osc2.level > 0.01) {
            const osc2Gain = ctx.createGain();
            osc2Gain.gain.value = synth.osc2.level * 0.7;
            osc2.connect(osc2Gain);
            osc2Gain.connect(filter);
          }

          osc2.start(startTime);
          osc2.stop(stopTime);
          registerOsc(osc2);
          activeSourceNodes.push(osc2);
        }
      }
    }

    // SUB 1 (-12 semitones)
    if (synth.sub1.level > 0.01) {
      const sub1 = ctx.createOscillator();
      const sub1Gain = ctx.createGain();
      sub1.type = synth.sub1.wave;
      sub1.frequency.setValueAtTime(baseFreq * 0.5, startTime);
      sub1Gain.gain.value = synth.sub1.level * 0.65;
      sub1.connect(sub1Gain);
      sub1Gain.connect(filter);
      sub1.start(startTime);
      sub1.stop(stopTime);
      registerOsc(sub1);
      activeSourceNodes.push(sub1);
    }

    // SUB 2 (-24, -12, or +7 semitones)
    if (synth.sub2.level > 0.01) {
      const sub2 = ctx.createOscillator();
      const sub2Gain = ctx.createGain();
      sub2.type = synth.sub2.wave;
      const ratio = Math.pow(2, synth.sub2.semitoneOffset / 12);
      sub2.frequency.setValueAtTime(baseFreq * ratio, startTime);
      sub2Gain.gain.value = synth.sub2.level * 0.5;
      sub2.connect(sub2Gain);
      sub2Gain.connect(filter);
      sub2.start(startTime);
      sub2.stop(stopTime);
      registerOsc(sub2);
      activeSourceNodes.push(sub2);
    }

    // NOISE GENERATOR (White / Pink / Metallic)
    if (synth.noise.level > 0.01 && noiseBuffers) {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffers[synth.noise.type];
      noiseSrc.loop = true;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value =
        synth.noise.level * (isHatTrack ? 2.4 : trk.isDrum ? 2.48 : 0.75);
      noiseSrc.connect(noiseGain);
      noiseGain.connect(filter);
      noiseSrc.start(startTime);
      noiseSrc.stop(stopTime);
      activeSourceNodes.push(noiseSrc);
    }

    if (activeSourceNodes.length > 0) {
      activeSourceNodes[0].onended = () => {
        unregisterGain(vca);
        for (const node of activeSourceNodes) {
          if (node instanceof OscillatorNode) {
            unregisterOsc(node);
          }
        }
        filter.disconnect();
        vca.disconnect();
      };
    } else {
      unregisterGain(vca);
    }
  },
};
