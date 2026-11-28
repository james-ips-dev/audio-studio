/**
 * src/instruments/groovebox/audio/synthModules/Dx7Module.ts
 *
 * Web Audio FM synthesis clone inspired by the Yamaha DX7.
 * Features 4 FM Operators with 4 classic algorithms (Stack, Dual-Pair E.Piano,
 * 3->1 Bass/Perc, 4-Parallel Organ/Pad), Operator Ratios, Mod Indices, Feedback,
 * Mod Envelope (harmonic decay), Amp ADSR, and Detune/Vibrato.
 */

import type { SynthModule, SynthVoiceContext } from './types';

export type Dx7Algorithm = 'stack' | 'epiano' | 'bass3to1' | 'parallel';

export interface Dx7Params {
  algorithm: Dx7Algorithm;
  op1Ratio: number; // 0.5..14
  op2Ratio: number;
  op2Mod: number; // 0..1
  op3Ratio: number;
  op3Mod: number; // 0..1
  op4Ratio: number;
  op4Mod: number; // 0..1
  feedback: number; // 0..1 (OP4 self-feedback)
  brilliance: number; // 0..1 (global FM index scale)
  modAttack: number;
  modDecay: number;
  modSustain: number;
  ampAttack: number;
  ampDecay: number;
  ampSustain: number;
  ampRelease: number;
  detuneSpread: number; // 0..1
}

export const Dx7Module: SynthModule<Dx7Params> = {
  id: 'yamaha-dx7',
  name: 'Yamaha DX7 FM',
  shortName: 'DX7 FM',
  badgeColor: '#10B981',
  description:
    'Classic 80s Digital FM Synthesizer with 4 Operators, 4 Algorithms, Mod Envelope & Operator Ratios.',
  createDefaultParams(): Dx7Params {
    return {
      algorithm: 'epiano',
      op1Ratio: 1,
      op2Ratio: 14,
      op2Mod: 0.42,
      op3Ratio: 1,
      op3Mod: 0.35,
      op4Ratio: 2,
      op4Mod: 0.25,
      feedback: 0.12,
      brilliance: 0.72,
      modAttack: 0.002,
      modDecay: 0.38,
      modSustain: 0.12,
      ampAttack: 0.004,
      ampDecay: 0.85,
      ampSustain: 0.32,
      ampRelease: 0.45,
      detuneSpread: 0.28,
    };
  },
  automatableParams: [
    { key: 'cutoff', label: 'FM Brilliance', min: 40, max: 16000, defaultValue: 4800, unit: 'Hz' },
    { key: 'fmDirt', label: 'OP2 Mod Index', min: 0, max: 1, defaultValue: 0.42 },
    { key: 'ampDecay', label: 'Amp Decay', min: 0.04, max: 2.5, defaultValue: 0.85, unit: 's' },
  ],
  triggerVoice(voiceCtx: SynthVoiceContext, rawParams: Dx7Params): void {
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
      registerOsc,
      unregisterOsc,
      registerGain,
      unregisterGain,
    } = voiceCtx;

    const p: Dx7Params = {
      algorithm: rawParams?.algorithm ?? 'epiano',
      op1Ratio: rawParams?.op1Ratio ?? 1,
      op2Ratio: rawParams?.op2Ratio ?? 14,
      op2Mod: rawParams?.op2Mod ?? 0.42,
      op3Ratio: rawParams?.op3Ratio ?? 1,
      op3Mod: rawParams?.op3Mod ?? 0.35,
      op4Ratio: rawParams?.op4Ratio ?? 2,
      op4Mod: rawParams?.op4Mod ?? 0.25,
      feedback: rawParams?.feedback ?? 0.12,
      brilliance: rawParams?.brilliance ?? 0.72,
      modAttack: rawParams?.modAttack ?? 0.002,
      modDecay: rawParams?.modDecay ?? 0.38,
      modSustain: rawParams?.modSustain ?? 0.12,
      ampAttack: rawParams?.ampAttack ?? 0.004,
      ampDecay: rawParams?.ampDecay ?? 0.85,
      ampSustain: rawParams?.ampSustain ?? 0.32,
      ampRelease: rawParams?.ampRelease ?? 0.45,
      detuneSpread: rawParams?.detuneSpread ?? 0.28,
    };

    const effBrilliance =
      overrides.cutoff !== undefined
        ? Math.min(1.4, Math.max(0.05, Math.log(Math.max(80, overrides.cutoff) / 80) / Math.log(16000 / 80)))
        : p.brilliance;
    const effOp2Mod =
      overrides.fmDepth !== undefined
        ? Math.min(1, Math.max(0, overrides.fmDepth))
        : p.op2Mod;
    const effAmpDecay =
      overrides.ampDecay !== undefined
        ? Math.min(2.5, Math.max(0.04, overrides.ampDecay))
        : p.ampDecay;

    const atk = Math.max(0.002, p.ampAttack);
    const dec = Math.max(0.04, effAmpDecay);
    const sus = isTied ? Math.max(0.65, p.ampSustain) : Math.max(0.001, p.ampSustain);
    const rel = Math.max(0.03, p.ampRelease);

    const noteOffTime = startTime + Math.max(gateDurationSec, atk + 0.02);
    const stopAt = noteOffTime + rel + 0.04;

    const vca = ctx.createGain();
    registerGain(vca);
    const peakGain = 0.95 * velocity;
    vca.gain.setValueAtTime(0.0001, startTime);
    vca.gain.linearRampToValueAtTime(peakGain, startTime + atk);
    vca.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peakGain * sus),
      Math.min(noteOffTime, startTime + atk + dec)
    );
    vca.gain.setValueAtTime(Math.max(0.0001, peakGain * sus), noteOffTime);
    vca.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + rel);
    vca.connect(destination);

    // Create 4 Sine FM Operators
    const op1 = ctx.createOscillator();
    const op2 = ctx.createOscillator();
    const op3 = ctx.createOscillator();
    const op4 = ctx.createOscillator();
    const ops = [op1, op2, op3, op4];
    const ratios = [p.op1Ratio, p.op2Ratio, p.op3Ratio, p.op4Ratio];

    for (let i = 0; i < 4; i++) {
      ops[i].type = 'sine';
      ops[i].frequency.setValueAtTime(Math.max(18, baseFreq * ratios[i]), startTime);
      const spread = (i - 1.5) * p.detuneSpread * 4.5;
      ops[i].detune.setValueAtTime(spread + slopCents, startTime);
      registerOsc(ops[i]);
    }

    const extraNodes: AudioNode[] = [vca];

    const mAtk = Math.max(0.002, p.modAttack);
    const mDec = Math.max(0.03, p.modDecay);
    const mSus = Math.max(0.02, p.modSustain);

    const makeModGain = (amount: number, targetFreq: number) => {
      const g = ctx.createGain();
      const peakHz = amount * effBrilliance * targetFreq * (1.2 + 1.8 * velocity);
      const susHz = Math.max(0.01, peakHz * mSus);
      g.gain.setValueAtTime(0.01, startTime);
      g.gain.linearRampToValueAtTime(Math.max(0.01, peakHz), startTime + mAtk);
      g.gain.exponentialRampToValueAtTime(
        susHz,
        Math.min(noteOffTime, startTime + mAtk + mDec)
      );
      g.gain.setValueAtTime(susHz, noteOffTime);
      g.gain.exponentialRampToValueAtTime(0.01, stopAt);
      extraNodes.push(g);
      return g;
    };

    const connectCarrier = (op: OscillatorNode, gainVal: number) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, startTime);
      op.connect(g);
      g.connect(vca);
      extraNodes.push(g);
    };

    // Optional OP4 Self-Feedback
    if (p.feedback > 0.02) {
      const fb = makeModGain(p.feedback * 0.65, baseFreq * p.op4Ratio);
      op4.connect(fb);
      fb.connect(op4.frequency);
    }

    // Wire FM Algorithm
    if (p.algorithm === 'stack') {
      // 4 -> 3 -> 2 -> 1 (Carrier)
      const g43 = makeModGain(p.op4Mod, baseFreq * p.op3Ratio);
      const g32 = makeModGain(p.op3Mod, baseFreq * p.op2Ratio);
      const g21 = makeModGain(effOp2Mod, baseFreq * p.op1Ratio);
      op4.connect(g43);
      g43.connect(op3.frequency);
      op3.connect(g32);
      g32.connect(op2.frequency);
      op2.connect(g21);
      g21.connect(op1.frequency);
      connectCarrier(op1, 0.9);
    } else if (p.algorithm === 'epiano') {
      // [4 -> 3] (Carrier) + [2 -> 1] (Carrier)
      const g43 = makeModGain(p.op4Mod, baseFreq * p.op3Ratio);
      const g21 = makeModGain(effOp2Mod, baseFreq * p.op1Ratio);
      op4.connect(g43);
      g43.connect(op3.frequency);
      op2.connect(g21);
      g21.connect(op1.frequency);
      connectCarrier(op1, 0.85);
      connectCarrier(op3, 0.8);
    } else if (p.algorithm === 'bass3to1') {
      // (2 + 3 + 4) -> 1 (Carrier)
      const g21 = makeModGain(effOp2Mod, baseFreq * p.op1Ratio);
      const g31 = makeModGain(p.op3Mod, baseFreq * p.op1Ratio);
      const g41 = makeModGain(p.op4Mod, baseFreq * p.op1Ratio);
      op2.connect(g21);
      g21.connect(op1.frequency);
      op3.connect(g31);
      g31.connect(op1.frequency);
      op4.connect(g41);
      g41.connect(op1.frequency);
      connectCarrier(op1, 1.0);
    } else {
      // parallel: 1 + 2 + 3 + 4 (4 Carriers)
      connectCarrier(op1, 0.48);
      connectCarrier(op2, 0.36);
      connectCarrier(op3, 0.42);
      connectCarrier(op4, 0.34);
    }

    op1.onended = () => {
      unregisterGain(vca);
      for (const o of ops) {
        unregisterOsc(o);
        try {
          o.disconnect();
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
    for (const o of ops) {
      o.start(startTime);
      o.stop(stopAt);
    }
  },
};
