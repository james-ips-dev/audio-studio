/**
 * src/instruments/audio-arranger/presets/factoryLoops.ts
 *
 * Self-contained Studio Factory Loops & Starter Arrangement Templates for AUDIO ARRANGER.
 * Deterministically synthesizes 6 studio-grade 120 BPM loops/stems via OfflineAudioContext
 * so users immediately have drum breaks, basslines, chords, percussion, synth motifs & FX
 * ready to arrange, slice, loop, and automate out of the box—with zero external dependencies.
 */

import type { StoredSampleBlobRecord } from '../../../core/sampleStorage';
import { encodeAudioBufferToWav16Blob } from '../audio/arrangerImportPipeline';
import { computeCompactThumbnailPeaks } from '../audio/waveformPeaks';
import {
  createArrangerTrack,
  createDefaultTrackFx,
  getSecondsPerBar,
  type ArrangerClip,
  type ArrangerProject,
} from '../types';

export interface FactoryArrangerLoopSpec {
  sampleId: string;
  name: string;
  bars: number;
  bpm: number;
  tags: string[];
  color: string;
  kind: 'drum-break' | 'sub-bass' | 'velvet-chords' | 'top-perc' | 'arp-motif' | 'riser-fx';
}

export const FACTORY_ARRANGER_LOOP_SPECS: readonly FactoryArrangerLoopSpec[] = [
  {
    sampleId: 'factory-aa-drum-break-120',
    name: 'Studio Pocket Break (120 BPM)',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'Loop', 'Drums'],
    color: '#A855F7',
    kind: 'drum-break',
  },
  {
    sampleId: 'factory-aa-sub-bass-120',
    name: 'Warm Sub & Pluck Bass (120 BPM)',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'Loop', 'Bass'],
    color: '#38BDF8',
    kind: 'sub-bass',
  },
  {
    sampleId: 'factory-aa-velvet-chords-120',
    name: 'Velvet EP Progression Am9-F-C-G (120 BPM)',
    bars: 4,
    bpm: 120,
    tags: ['Factory', 'Loop', 'Chord'],
    color: '#10B981',
    kind: 'velvet-chords',
  },
  {
    sampleId: 'factory-aa-top-perc-120',
    name: 'Crisp Shaker & Rim Top Loop (120 BPM)',
    bars: 1,
    bpm: 120,
    tags: ['Factory', 'Loop', 'Drums'],
    color: '#F59E0B',
    kind: 'top-perc',
  },
  {
    sampleId: 'factory-aa-arp-motif-120',
    name: 'Neon Pluck Arp Motif (120 BPM)',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'Loop', 'Synth'],
    color: '#EC4899',
    kind: 'arp-motif',
  },
  {
    sampleId: 'factory-aa-riser-fx-120',
    name: 'Filtered Air Riser Sweep (120 BPM)',
    bars: 2,
    bpm: 120,
    tags: ['Factory', 'FX'],
    color: '#22D3EE',
    kind: 'riser-fx',
  },
];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const len = Math.max(64, Math.ceil(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 0x12345678;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function triggerKick(ctx: OfflineAudioContext, dest: AudioNode, t: number, vel: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(148, t);
  osc.frequency.exponentialRampToValueAtTime(49, t + 0.055);
  osc.frequency.exponentialRampToValueAtTime(36, t + 0.24);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.88 * vel, t + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(t);
  osc.stop(t + 0.28);
}

function triggerSnare(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  t: number,
  vel: number
): void {
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(210, t);
  body.frequency.exponentialRampToValueAtTime(118, t + 0.08);
  bodyGain.gain.setValueAtTime(0.45 * vel, t);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
  body.connect(bodyGain);
  bodyGain.connect(dest);
  body.start(t);
  body.stop(t + 0.12);

  const nSrc = ctx.createBufferSource();
  nSrc.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.value = 2600;
  hp.Q.value = 0.85;
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.55 * vel, t);
  nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
  nSrc.connect(hp);
  hp.connect(nGain);
  nGain.connect(dest);
  nSrc.start(t);
  nSrc.stop(t + 0.18);
}

function triggerHat(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  t: number,
  vel: number,
  decay: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6800;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.32 * vel, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
  src.connect(hp);
  hp.connect(g);
  g.connect(dest);
  src.start(t);
  src.stop(t + decay + 0.01);
}

export async function synthesizeFactoryLoop(
  spec: FactoryArrangerLoopSpec
): Promise<{ record: StoredSampleBlobRecord; audioBuffer: AudioBuffer }> {
  const sampleRate = 44100;
  const spBar = getSecondsPerBar(spec.bpm, 4);
  const durationSec = spec.bars * spBar;
  const stepSec = spBar / 16; // 16th note
  const totalFrames = Math.ceil(durationSec * sampleRate);

  const ctx = new OfflineAudioContext(2, totalFrames, sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(ctx.destination);

  const noiseBuf = makeNoiseBuffer(ctx, 0.5);

  if (spec.kind === 'drum-break') {
    const kickSteps = [0, 6, 10, 16, 22, 25, 28];
    const snareSteps = [4, 12, 15, 20, 28];
    for (let s = 0; s < 32; s++) {
      const t = s * stepSec;
      if (kickSteps.includes(s)) {
        triggerKick(ctx, master, t, s % 16 === 0 ? 1.0 : 0.84);
      }
      if (snareSteps.includes(s)) {
        triggerSnare(ctx, master, noiseBuf, t, s === 15 ? 0.45 : 0.92);
      }
      const isOpen = s === 14 || s === 30;
      triggerHat(
        ctx,
        master,
        noiseBuf,
        t,
        s % 2 === 0 ? 0.72 : 0.38,
        isOpen ? 0.16 : 0.042
      );
    }
  } else if (spec.kind === 'sub-bass') {
    // 2-bar A minor pocket bassline
    const notes: Array<{ step: number; durSteps: number; midi: number; vel: number }> = [
      { step: 0, durSteps: 3, midi: 33, vel: 0.95 },  // A1
      { step: 3, durSteps: 2, midi: 33, vel: 0.72 },
      { step: 6, durSteps: 4, midi: 36, vel: 0.88 },  // C2
      { step: 10, durSteps: 3, midi: 38, vel: 0.85 }, // D2
      { step: 14, durSteps: 2, midi: 40, vel: 0.78 }, // E2
      { step: 16, durSteps: 4, midi: 29, vel: 0.95 }, // F1
      { step: 22, durSteps: 4, midi: 36, vel: 0.86 }, // C2
      { step: 26, durSteps: 3, midi: 31, vel: 0.9 },  // G1
      { step: 30, durSteps: 2, midi: 38, vel: 0.8 },  // D2
    ];
    for (const n of notes) {
      const t = n.step * stepSec;
      const dur = n.durSteps * stepSec * 0.92;
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      sub.type = 'sine';
      const hz = midiToHz(n.midi);
      osc.frequency.setValueAtTime(hz, t);
      sub.frequency.setValueAtTime(hz, t);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(680, t);
      lp.frequency.exponentialRampToValueAtTime(160, t + dur);
      lp.Q.value = 2.2;

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.55 * n.vel, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.28 * n.vel, t + dur * 0.7);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);

      osc.connect(lp);
      sub.connect(lp);
      lp.connect(g);
      g.connect(master);
      osc.start(t);
      sub.start(t);
      osc.stop(t + dur + 0.01);
      sub.stop(t + dur + 0.01);
    }
  } else if (spec.kind === 'velvet-chords') {
    // 4-bar lush Rhodes chord progression: Am9 -> Fmaj7 -> Cmaj9 -> G6
    const chords = [
      [57, 60, 64, 67, 71], // Am9
      [53, 57, 60, 64, 69], // Fmaj7/9
      [48, 55, 59, 62, 64], // Cmaj9
      [55, 59, 62, 64, 69], // G6/9
    ];
    chords.forEach((voicing, barIdx) => {
      const t = barIdx * spBar;
      const dur = spBar * 0.98;
      voicing.forEach((midi, voiceIdx) => {
        const pan = ctx.createStereoPanner();
        pan.pan.value = (voiceIdx - 2) * 0.24;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc1.type = 'sine';
        osc2.type = 'triangle';
        const hz = midiToHz(midi);
        osc1.frequency.value = hz;
        osc2.frequency.value = hz * 1.003;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1850, t);
        lp.frequency.exponentialRampToValueAtTime(720, t + dur);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.065, t + dur * 0.85);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);

        osc1.connect(lp);
        osc2.connect(lp);
        lp.connect(g);
        g.connect(pan);
        pan.connect(master);
        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + dur + 0.01);
        osc2.stop(t + dur + 0.01);
      });
    });
  } else if (spec.kind === 'top-perc') {
    for (let s = 0; s < 16; s++) {
      const t = s * stepSec;
      const pan = ctx.createStereoPanner();
      pan.pan.value = s % 2 === 0 ? -0.35 : 0.35;
      pan.connect(master);
      triggerHat(ctx, pan, noiseBuf, t, s % 4 === 2 ? 0.85 : 0.42, 0.035);
      if (s === 3 || s === 11) {
        const rim = ctx.createOscillator();
        const rg = ctx.createGain();
        rim.type = 'square';
        rim.frequency.setValueAtTime(860, t);
        rg.gain.setValueAtTime(0.24, t);
        rg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
        rim.connect(rg);
        rg.connect(master);
        rim.start(t);
        rim.stop(t + 0.035);
      }
    }
  } else if (spec.kind === 'arp-motif') {
    const arpNotes = [69, 72, 76, 79, 76, 72, 71, 74, 69, 72, 76, 81, 79, 76, 72, 67];
    for (let s = 0; s < 32; s++) {
      const midi = arpNotes[s % arpNotes.length];
      const t = s * stepSec;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const pan = ctx.createStereoPanner();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = midiToHz(midi);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2900, t);
      lp.frequency.exponentialRampToValueAtTime(420, t + stepSec * 0.85);
      lp.Q.value = 3.0;
      pan.pan.value = Math.sin(s * 0.7) * 0.55;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.26, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 0.9);
      osc.connect(lp);
      lp.connect(g);
      g.connect(pan);
      pan.connect(master);
      osc.start(t);
      osc.stop(t + stepSec * 0.95);
    }
  } else if (spec.kind === 'riser-fx') {
    const longNoise = makeNoiseBuffer(ctx, durationSec);
    const src = ctx.createBufferSource();
    src.buffer = longNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 4.5;
    bp.frequency.setValueAtTime(240, 0);
    bp.frequency.exponentialRampToValueAtTime(7200, durationSec * 0.97);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, 0);
    g.gain.exponentialRampToValueAtTime(0.75, durationSec * 0.96);
    g.gain.linearRampToValueAtTime(0.0001, durationSec);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(0);
    src.stop(durationSec);
  }

  const audioBuffer = await ctx.startRendering();
  const { wavBytes, blob } = encodeAudioBufferToWav16Blob(audioBuffer);

  const record: StoredSampleBlobRecord = {
    sampleId: spec.sampleId,
    name: spec.name,
    mimeType: 'audio/wav',
    sampleRate: audioBuffer.sampleRate,
    channels: audioBuffer.numberOfChannels,
    durationSec: Number(audioBuffer.duration.toFixed(4)),
    sizeBytes: wavBytes.byteLength,
    tags: [...spec.tags],
    isFactory: true,
    peaks: computeCompactThumbnailPeaks(audioBuffer, 96),
    createdAt: 1700000000000,
    blob,
  };

  return { record, audioBuffer };
}

/**
 * Ready-to-play 4-Track Studio Demo Arrangement showcasing:
 * - GarageBand-style looped drum break (2-bar loop tiled across 8 bars)
 * - Arranged bass clips
 * - Velvet chords with Fade-In/Out + an active Breakpoint Volume Automation "Line"
 * - Top percussion + Riser FX sweep into Bar 5
 */
export function createDemoArrangerProject(): ArrangerProject {
  const bpm = 120;
  const beatsPerBar = 4;
  const barSec = getSecondsPerBar(bpm, beatsPerBar); // 2.0s at 120 BPM

  const trk1 = createArrangerTrack(0, {
    id: 'trk_drums',
    name: 'DRUM BREAK',
    color: '#A855F7',
    volume: 0.88,
    reverbSend: 0.08,
  });

  const trk2 = createArrangerTrack(1, {
    id: 'trk_bass',
    name: 'SUB BASS',
    color: '#38BDF8',
    volume: 0.86,
    reverbSend: 0.02,
    fx: { ...createDefaultTrackFx(), compEnabled: true, compThresholdDb: -16, compRatio: 4 },
  });

  const trk3 = createArrangerTrack(2, {
    id: 'trk_chords',
    name: 'VELVET CHORDS',
    color: '#10B981',
    volume: 0.84,
    reverbSend: 0.28,
    delaySend: 0.14,
    automationVisible: true,
    fx: { ...createDefaultTrackFx(), chorusEnabled: true, chorusMix: 0.28, chorusRate: 0.65 },
    automationPoints: [
      { id: 'ap_1', timeSec: 0, value: 0.48 },
      { id: 'ap_2', timeSec: barSec * 2, value: 0.96 },
      { id: 'ap_3', timeSec: barSec * 4, value: 0.68 },
      { id: 'ap_4', timeSec: barSec * 6, value: 1.05 },
      { id: 'ap_5', timeSec: barSec * 8, value: 0.42 },
    ],
  });

  const trk4 = createArrangerTrack(3, {
    id: 'trk_perc_fx',
    name: 'TOP PERC & FX',
    color: '#F59E0B',
    volume: 0.78,
    pan: 0.12,
    reverbSend: 0.22,
    delaySend: 0.2,
  });

  const clips: ArrangerClip[] = [
    {
      id: 'clip_demo_drums',
      trackId: trk1.id,
      sampleId: 'factory-aa-drum-break-120',
      name: 'Studio Pocket Break',
      color: trk1.color,
      startTimeSec: 0,
      durationSec: barSec * 8, // 2-bar break tiled 4x across 8 bars!
      trimStartSec: 0,
      trimEndSec: barSec * 2,
      playbackRate: 1,
      gain: 1,
      fadeInSec: 0,
      fadeOutSec: 0.08,
      loopEnabled: true,
      reversed: false,
      muted: false,
    },
    {
      id: 'clip_demo_bass_1',
      trackId: trk2.id,
      sampleId: 'factory-aa-sub-bass-120',
      name: 'Warm Sub & Pluck Bass',
      color: trk2.color,
      startTimeSec: 0,
      durationSec: barSec * 4,
      trimStartSec: 0,
      trimEndSec: barSec * 2,
      playbackRate: 1,
      gain: 1,
      fadeInSec: 0.02,
      fadeOutSec: 0.05,
      loopEnabled: true,
      reversed: false,
      muted: false,
    },
    {
      id: 'clip_demo_bass_2',
      trackId: trk2.id,
      sampleId: 'factory-aa-sub-bass-120',
      name: 'Warm Sub & Pluck Bass (Pt 2)',
      color: trk2.color,
      startTimeSec: barSec * 4,
      durationSec: barSec * 4,
      trimStartSec: 0,
      trimEndSec: barSec * 2,
      playbackRate: 1,
      gain: 1,
      fadeInSec: 0.02,
      fadeOutSec: 0.12,
      loopEnabled: true,
      reversed: false,
      muted: false,
    },
    {
      id: 'clip_demo_chords',
      trackId: trk3.id,
      sampleId: 'factory-aa-velvet-chords-120',
      name: 'Velvet EP Progression',
      color: trk3.color,
      startTimeSec: 0,
      durationSec: barSec * 8,
      trimStartSec: 0,
      trimEndSec: barSec * 4,
      playbackRate: 1,
      gain: 1,
      fadeInSec: 0.45,
      fadeOutSec: 0.85,
      loopEnabled: true,
      reversed: false,
      muted: false,
    },
    {
      id: 'clip_demo_riser',
      trackId: trk4.id,
      sampleId: 'factory-aa-riser-fx-120',
      name: 'Filtered Air Riser',
      color: '#22D3EE',
      startTimeSec: barSec * 2,
      durationSec: barSec * 2,
      trimStartSec: 0,
      trimEndSec: barSec * 2,
      playbackRate: 1,
      gain: 0.72,
      fadeInSec: 0.3,
      fadeOutSec: 0.04,
      loopEnabled: false,
      reversed: false,
      muted: false,
    },
    {
      id: 'clip_demo_top_perc',
      trackId: trk4.id,
      sampleId: 'factory-aa-top-perc-120',
      name: 'Crisp Shaker & Rim',
      color: trk4.color,
      startTimeSec: barSec * 4,
      durationSec: barSec * 4,
      trimStartSec: 0,
      trimEndSec: barSec,
      playbackRate: 1,
      gain: 0.88,
      fadeInSec: 0.02,
      fadeOutSec: 0.15,
      loopEnabled: true,
      reversed: false,
      muted: false,
    },
  ];

  return {
    id: 'aa_demo_velvet_pocket',
    name: 'Velvet Pocket Session',
    bpm,
    beatsPerBar,
    snapMode: 'beat',
    timeDisplay: 'bars',
    loopEnabled: true,
    loopStartSec: 0,
    loopEndSec: barSec * 8,
    tracks: [trk1, trk2, trk3, trk4],
    clips,
    master: {
      volume: 0.86,
      reverbDecay: 1.8,
      reverbReturn: 0.26,
      delayTimeSec: 0.375,
      delayFeedback: 0.34,
      delayReturn: 0.22,
      limiterEnabled: true,
    },
    ecoMode: false,
    safeLockEnabled: false,
    updatedAt: Date.now(),
  };
}

export function createEmptyMultiTrackProject(bpm: number = 120): ArrangerProject {
  const barSec = getSecondsPerBar(bpm, 4);
  return {
    id: `aa_proj_${Date.now()}`,
    name: 'Untitled Arrangement',
    bpm,
    beatsPerBar: 4,
    snapMode: 'beat',
    timeDisplay: 'bars',
    loopEnabled: true,
    loopStartSec: 0,
    loopEndSec: barSec * 8,
    tracks: [
      createArrangerTrack(0, { name: 'DRUMS / LOOP' }),
      createArrangerTrack(1, { name: 'BASS' }),
      createArrangerTrack(2, { name: 'MUSIC / CHORDS', automationVisible: true }),
      createArrangerTrack(3, { name: 'VOCAL / FX' }),
    ],
    clips: [],
    master: {
      volume: 0.86,
      reverbDecay: 1.8,
      reverbReturn: 0.24,
      delayTimeSec: 0.375,
      delayFeedback: 0.32,
      delayReturn: 0.2,
      limiterEnabled: true,
    },
    ecoMode: false,
    safeLockEnabled: false,
    updatedAt: Date.now(),
  };
}

/**
 * Audacity-style Single-Clip Editor template: 1 wide stereo track with visible
 * volume automation line, ready to drop any WAV/MP3/OGG file, trim/split/fade, and export WAV.
 */
export function createSingleClipEditorProject(bpm: number = 120): ArrangerProject {
  const barSec = getSecondsPerBar(bpm, 4);
  return {
    id: `aa_single_${Date.now()}`,
    name: 'Single Clip Editor',
    bpm,
    beatsPerBar: 4,
    snapMode: '0.1s',
    timeDisplay: 'seconds',
    loopEnabled: false,
    loopStartSec: 0,
    loopEndSec: barSec * 4,
    tracks: [
      createArrangerTrack(0, {
        name: 'STEREO CLIP 1',
        color: '#A855F7',
        volume: 0.9,
        reverbSend: 0,
        delaySend: 0,
        automationVisible: true,
      }),
    ],
    clips: [],
    master: {
      volume: 0.9,
      reverbDecay: 1.5,
      reverbReturn: 0.2,
      delayTimeSec: 0.3,
      delayFeedback: 0.3,
      delayReturn: 0.18,
      limiterEnabled: true,
    },
    ecoMode: false,
    safeLockEnabled: false,
    updatedAt: Date.now(),
  };
}
