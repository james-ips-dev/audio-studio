import { createInsertFxUnit } from '../audio/insertFx';
import { createDefaultModulizerProject } from './defaultProject';
import type { ModulizerPattern, ModulizerProject, PatternSlotId } from '../types';

export interface SampleSongMeta {
  id: string;
  name: string;
  genre: string;
  bpm: number;
  keyLabel: string;
  description: string;
  build: () => ModulizerProject;
}

function setStep(
  pat: ModulizerPattern,
  track: number,
  step: number,
  pitch: number,
  velocity = 0.85,
  gate = 0.8,
  chord?: 'none' | 'triad' | '7th' | '5th' | 'oct'
): void {
  const cell = pat.tracks[track]?.steps[step];
  if (!cell) return;
  cell.active = true;
  cell.pitch = pitch;
  cell.velocity = velocity;
  cell.gate = gate;
  if (chord) cell.chord = chord;
}

function clonePattern(src: ModulizerPattern, id: PatternSlotId): ModulizerPattern {
  return {
    id,
    name: `Pattern ${id}`,
    bars: src.bars,
    tracks: src.tracks.map((seq) => ({
      trackIndex: seq.trackIndex,
      steps: seq.steps.map((s) => ({ ...s })),
    })),
  };
}

function clearPattern(pat: ModulizerPattern, bars: 1 | 2 | 3 | 4 = 2): void {
  pat.bars = bars;
  for (const seq of pat.tracks) {
    for (const step of seq.steps) {
      step.active = false;
      step.chord = 'none';
    }
  }
}

export const SAMPLE_SONGS: SampleSongMeta[] = [
  {
    id: 'acid-electro',
    name: 'Acid Electro 01',
    genre: 'Electro / Acid',
    bpm: 124,
    keyLabel: 'C MIN',
    description: 'Classic 808/909 groove with squelchy TB-303 bassline, Juno pads, and LFO filter sweep.',
    build: () => {
      const p = createDefaultModulizerProject();
      p.id = 'sample-acid-electro';
      p.name = 'Acid Electro 01';
      p.rootNote = 0;
      p.scaleId = 'minor';
      return p;
    },
  },
  {
    id: 'dub-techno',
    name: 'Subterranean Dub',
    genre: 'Dub Techno',
    bpm: 118,
    keyLabel: 'F MIN',
    description: 'Deep 808 kick, echoing minor 7th Juno stabs, cavernous reverb & delay sends, slow LFO wash.',
    build: () => {
      const p = createDefaultModulizerProject();
      p.id = 'sample-dub-techno';
      p.name = 'Subterranean Dub';
      p.bpm = 118;
      p.swing = 14;
      p.rootNote = 5; // F
      p.scaleId = 'minor';

      // Heavy dub FX returns
      p.globalFx.reverbReturn = 0.52;
      p.globalFx.delayTimeSec = 0.38;
      p.globalFx.delayFeedback = 0.62;
      p.globalFx.delayReturn = 0.46;

      // Boost sends on Juno & MS-20
      p.tracks[6].mixer.reverbSend = 0.72;
      p.tracks[6].mixer.delaySend = 0.68;
      p.tracks[6].insertFx = [createInsertFxUnit('chorusTape')];
      p.tracks[7].mixer.delaySend = 0.75;
      p.tracks[4].mixer.delaySend = 0.45;

      clearPattern(p.patterns.A1, 2);
      for (const s of [0, 4, 8, 12, 16, 20, 24, 28]) setStep(p.patterns.A1, 0, s, 41, 0.96, 0.9);
      for (const s of [2, 6, 10, 14, 18, 22, 26, 30]) setStep(p.patterns.A1, 2, s, 42, 0.48, 0.3);
      for (const s of [6, 14, 22, 30]) setStep(p.patterns.A1, 3, s, 46, 0.4, 0.5);
      // Deep sub bass
      setStep(p.patterns.A1, 4, 0, 41, 0.78, 2.0);
      setStep(p.patterns.A1, 4, 11, 41, 0.65, 1.0);
      setStep(p.patterns.A1, 4, 16, 41, 0.78, 2.0);
      setStep(p.patterns.A1, 4, 27, 44, 0.72, 1.2);
      // Iconic dub minor 7th chord stabs
      setStep(p.patterns.A1, 6, 2, 53, 0.72, 0.65, '7th');
      setStep(p.patterns.A1, 6, 14, 53, 0.55, 0.45, '7th');
      setStep(p.patterns.A1, 6, 18, 56, 0.7, 0.65, '7th');

      p.patterns.A2 = clonePattern(p.patterns.A1, 'A2');
      // Drop kick on A2 for dub breakdown
      for (const s of [0, 4, 8, 12, 16, 20, 24, 28]) p.patterns.A2.tracks[0].steps[s].active = false;

      p.patterns.A3 = clonePattern(p.patterns.A1, 'A3');
      for (const s of [4, 12, 20, 28]) setStep(p.patterns.A3, 1, s, 41, 0.65, 0.5);
      setStep(p.patterns.A3, 7, 10, 65, 0.55, 1.5);
      setStep(p.patterns.A3, 7, 26, 60, 0.5, 1.5);

      p.lfos.lfo1 = { wave: 'sine', rateHz: 0.18, sync: false };
      p.lfos.lfo2 = { wave: 'triangle', rateHz: 0.35, sync: false };
      p.patchCables = [
        {
          id: 'dub-c1',
          enabled: true,
          source: 'lfo1',
          sourceTrack: 0,
          destination: 'channelFilterCutoff',
          targetTrack: 6,
          depth: 0.52,
          curve: 's-curve',
          color: '#38BDF8',
        },
        {
          id: 'dub-c2',
          enabled: true,
          source: 'lfo2',
          sourceTrack: 0,
          destination: 'delaySend',
          targetTrack: 6,
          depth: 0.45,
          curve: 'linear',
          color: '#A855F7',
        },
      ];
      p.songTimeline = [
        { id: 'dub-b1', patternId: 'A2', repeats: 1, mutedTracks: [] },
        { id: 'dub-b2', patternId: 'A1', repeats: 2, mutedTracks: [] },
        { id: 'dub-b3', patternId: 'A3', repeats: 2, mutedTracks: [] },
      ];
      return p;
    },
  },
  {
    id: 'berlin-synthwave',
    name: 'Neon Autobahn',
    genre: 'Synthwave',
    bpm: 112,
    keyLabel: 'A MIN',
    description: 'Driving 80s pulse bass, lush diatonic triad pads, crisp backbeat, and S&H stereo movement.',
    build: () => {
      const p = createDefaultModulizerProject();
      p.id = 'sample-berlin-synthwave';
      p.name = 'Neon Autobahn';
      p.bpm = 112;
      p.swing = 0;
      p.rootNote = 9; // A
      p.scaleId = 'minor';

      p.tracks[6].mixer.reverbSend = 0.55;
      p.tracks[5].mixer.delaySend = 0.35;
      p.globalFx.reverbReturn = 0.42;

      clearPattern(p.patterns.A1, 2);
      for (const s of [0, 4, 8, 12, 16, 20, 24, 28]) setStep(p.patterns.A1, 0, s, 45, 0.94, 0.85);
      for (const s of [4, 12, 20, 28]) setStep(p.patterns.A1, 1, s, 45, 0.9, 0.7);
      for (let s = 0; s < 32; s += 2) setStep(p.patterns.A1, 2, s, 42, s % 4 === 2 ? 0.72 : 0.45, 0.35);

      // Driving 8th-note synthwave bassline (A -> F -> C -> G)
      for (let i = 0; i < 8; i++) setStep(p.patterns.A1, 4, i, 45, i % 2 === 0 ? 0.9 : 0.72, 0.75);
      for (let i = 8; i < 16; i++) setStep(p.patterns.A1, 4, i, 41, i % 2 === 0 ? 0.9 : 0.72, 0.75);
      for (let i = 16; i < 24; i++) setStep(p.patterns.A1, 4, i, 36, i % 2 === 0 ? 0.9 : 0.72, 0.75);
      for (let i = 24; i < 32; i++) setStep(p.patterns.A1, 4, i, 43, i % 2 === 0 ? 0.9 : 0.72, 0.75);

      // Lush triad pads
      setStep(p.patterns.A1, 6, 0, 57, 0.72, 4.0, 'triad');
      setStep(p.patterns.A1, 6, 8, 53, 0.72, 4.0, 'triad');
      setStep(p.patterns.A1, 6, 16, 48, 0.72, 4.0, 'triad');
      setStep(p.patterns.A1, 6, 24, 55, 0.72, 4.0, 'triad');

      p.patterns.A2 = clonePattern(p.patterns.A1, 'A2');
      // Add arpeggiated Moog lead on A2
      const arp = [57, 60, 64, 69, 64, 60, 57, 64];
      for (let s = 0; s < 32; s += 2) {
        setStep(p.patterns.A2, 5, s, arp[(s / 2) % arp.length], 0.78, 0.65);
      }

      p.patterns.A3 = clonePattern(p.patterns.A2, 'A3');
      for (const s of [2, 10, 18, 26]) setStep(p.patterns.A3, 3, s, 46, 0.52, 0.6);

      p.patchCables = [
        {
          id: 'sw-c1',
          enabled: true,
          source: 'randomSH',
          sourceTrack: 0,
          destination: 'pan',
          targetTrack: 5,
          depth: 0.45,
          curve: 'stepped',
          color: '#10B981',
        },
        {
          id: 'sw-c2',
          enabled: true,
          source: 'lfo1',
          sourceTrack: 0,
          destination: 'cutoff',
          targetTrack: 4,
          depth: 0.35,
          curve: 'linear',
          color: '#F59E0B',
        },
      ];
      p.songTimeline = [
        { id: 'sw-b1', patternId: 'A1', repeats: 2, mutedTracks: [1] },
        { id: 'sw-b2', patternId: 'A1', repeats: 2, mutedTracks: [] },
        { id: 'sw-b3', patternId: 'A2', repeats: 2, mutedTracks: [] },
        { id: 'sw-b4', patternId: 'A3', repeats: 2, mutedTracks: [] },
      ];
      return p;
    },
  },
  {
    id: 'minimal-909',
    name: 'Warehouse 909',
    genre: 'Minimal Techno',
    bpm: 130,
    keyLabel: 'D MIN',
    description: 'Pounding 130 BPM 909 rhythm with sidechain ducking on the pad and hypnotic acid hits.',
    build: () => {
      const p = createDefaultModulizerProject();
      p.id = 'sample-minimal-909';
      p.name = 'Warehouse 909';
      p.bpm = 130;
      p.swing = 12;
      p.rootNote = 2; // D
      p.scaleId = 'minor';

      // Sidechain duck on pad from T1 kick
      p.tracks[6].insertFx = [createInsertFxUnit('sidechainComp')];
      p.tracks[4].insertFx = [createInsertFxUnit('drive')];

      clearPattern(p.patterns.A1, 2);
      for (const s of [0, 4, 8, 12, 16, 20, 24, 28]) setStep(p.patterns.A1, 0, s, 38, 1.0, 0.75);
      for (const s of [2, 6, 10, 14, 18, 22, 26, 30]) setStep(p.patterns.A1, 3, s, 46, 0.76, 0.55);
      for (const s of [3, 7, 11, 15, 19, 23, 27, 31]) setStep(p.patterns.A1, 2, s, 42, 0.62, 0.3);
      for (const s of [4, 12, 20, 28]) setStep(p.patterns.A1, 1, s, 38, 0.88, 0.5);

      const acidSteps: [number, number, number][] = [
        [0, 38, 0.92], [3, 38, 0.75], [6, 41, 0.95], [10, 45, 0.85],
        [14, 43, 0.78], [16, 38, 0.92], [19, 38, 0.72], [22, 45, 0.95],
        [26, 48, 0.88], [30, 50, 0.98],
      ];
      for (const [s, n, v] of acidSteps) setStep(p.patterns.A1, 4, s, n, v, 0.55);

      setStep(p.patterns.A1, 6, 0, 50, 0.75, 4.0, '5th');
      setStep(p.patterns.A1, 6, 16, 53, 0.75, 4.0, '5th');

      p.patterns.A2 = clonePattern(p.patterns.A1, 'A2');
      // Strip pad on A2 for raw percussive groove
      p.patterns.A2.tracks[6].steps[0].active = false;
      p.patterns.A2.tracks[6].steps[16].active = false;

      p.patterns.A3 = clonePattern(p.patterns.A1, 'A3');
      for (const s of [1, 5, 9, 13, 17, 21, 25, 29]) setStep(p.patterns.A3, 7, s, 62, 0.42, 0.25);

      p.patchCables = [
        {
          id: 'wh-c1',
          enabled: true,
          source: 'lfo2',
          sourceTrack: 0,
          destination: 'cutoff',
          targetTrack: 4,
          depth: 0.62,
          curve: 'exponential',
          color: '#F43F5E',
        },
        {
          id: 'wh-c2',
          enabled: true,
          source: 'clockDiv',
          sourceTrack: 0,
          destination: 'resonance',
          targetTrack: 4,
          depth: 0.42,
          curve: 'linear',
          color: '#06B6D4',
        },
      ];
      p.songTimeline = [
        { id: 'wh-b1', patternId: 'A2', repeats: 2, mutedTracks: [] },
        { id: 'wh-b2', patternId: 'A1', repeats: 2, mutedTracks: [] },
        { id: 'wh-b3', patternId: 'A3', repeats: 2, mutedTracks: [] },
      ];
      return p;
    },
  },
];
