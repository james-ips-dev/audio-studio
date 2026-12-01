/**
 * src/instruments/audio-arranger/presets/starterProjects.ts
 *
 * 13 Genre-Diverse Starter Projects for AUDIO ARRANGER (1 original demo + 12 new styles),
 * each with up to 8 tracks, custom BPM, mixer/FX routing, and arranged clips using the
 * categorized Factory Audio Library.
 */

import {
  createArrangerTrack,
  createDefaultTrackFx,
  getSecondsPerBar,
  type ArrangerClip,
  type ArrangerProject,
  type ArrangerTrack,
} from '../types';
import { createDemoArrangerProject } from './factoryLoops';

export type StarterStyle =
  | 'All'
  | 'Funk / Pocket'
  | 'Lo-Fi'
  | 'House'
  | 'Synthwave'
  | 'Trap'
  | 'Techno'
  | 'DnB'
  | 'Ambient'
  | 'Nu-Disco'
  | 'Neo-Soul'
  | 'Dub'
  | 'Latin'
  | 'Cinematic';

export const STARTER_PROJECT_STYLES: readonly StarterStyle[] = [
  'All',
  'Funk / Pocket',
  'Lo-Fi',
  'House',
  'Synthwave',
  'Trap',
  'Techno',
  'DnB',
  'Ambient',
  'Nu-Disco',
  'Neo-Soul',
  'Dub',
  'Latin',
  'Cinematic',
] as const;

export interface StarterProjectMeta {
  id: string;
  name: string;
  style: Exclude<StarterStyle, 'All'>;
  bpm: number;
  trackCount: number;
  description: string;
  accentColor: string;
  build: () => ArrangerProject;
}

interface ClipDef {
  sampleId: string;
  name: string;
  startBar: number;
  durationBars: number;
  sourceBars: number;
  gain?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  loopEnabled?: boolean;
  color?: string;
}

interface TrackDef {
  name: string;
  color: string;
  volume?: number;
  pan?: number;
  reverbSend?: number;
  delaySend?: number;
  automationVisible?: boolean;
  clips: ClipDef[];
}

interface ProjectSpec {
  id: string;
  name: string;
  bpm: number;
  totalBars: number;
  reverbDecay?: number;
  reverbReturn?: number;
  delayTimeSec?: number;
  delayFeedback?: number;
  delayReturn?: number;
  tracks: TrackDef[];
}

function buildStarterProject(spec: ProjectSpec): ArrangerProject {
  const beatsPerBar = 4;
  const barSec = getSecondsPerBar(spec.bpm, beatsPerBar);
  const tracks: ArrangerTrack[] = [];
  const clips: ArrangerClip[] = [];

  spec.tracks.forEach((tDef, tIdx) => {
    const trk = createArrangerTrack(tIdx, {
      name: tDef.name,
      color: tDef.color,
      volume: tDef.volume ?? 0.85,
      pan: tDef.pan ?? 0,
      reverbSend: tDef.reverbSend ?? 0.18,
      delaySend: tDef.delaySend ?? 0.12,
      automationVisible: tDef.automationVisible ?? false,
      fx: createDefaultTrackFx(),
    });
    tracks.push(trk);

    tDef.clips.forEach((cDef, cIdx) => {
      clips.push({
        id: `clip_${spec.id}_${tIdx}_${cIdx}`,
        trackId: trk.id,
        sampleId: cDef.sampleId,
        name: cDef.name,
        color: cDef.color ?? tDef.color,
        startTimeSec: cDef.startBar * barSec,
        durationSec: cDef.durationBars * barSec,
        trimStartSec: 0,
        trimEndSec: cDef.sourceBars * barSec,
        playbackRate: 1,
        gain: cDef.gain ?? 0.9,
        fadeInSec: cDef.fadeInSec ?? 0.01,
        fadeOutSec: cDef.fadeOutSec ?? 0.03,
        loopEnabled: cDef.loopEnabled ?? true,
        reversed: false,
        muted: false,
      });
    });
  });

  return {
    id: spec.id,
    name: spec.name,
    bpm: spec.bpm,
    beatsPerBar,
    snapMode: 'beat',
    timeDisplay: 'bars',
    loopEnabled: true,
    loopStartSec: 0,
    loopEndSec: barSec * spec.totalBars,
    tracks,
    clips,
    master: {
      volume: 0.86,
      reverbDecay: spec.reverbDecay ?? 1.8,
      reverbReturn: spec.reverbReturn ?? 0.25,
      delayTimeSec: spec.delayTimeSec ?? (60 / spec.bpm) * 0.75,
      delayFeedback: spec.delayFeedback ?? 0.32,
      delayReturn: spec.delayReturn ?? 0.2,
      limiterEnabled: true,
    },
    ecoMode: false,
    safeLockEnabled: false,
    updatedAt: Date.now(),
  };
}

export const STARTER_PROJECTS: readonly StarterProjectMeta[] = [
  {
    id: 'aa_demo_velvet_pocket',
    name: 'Velvet Pocket Session',
    style: 'Funk / Pocket',
    bpm: 120,
    trackCount: 4,
    description: '4-track 120 BPM pocket groove with drums, sub bass, velvet EP chords & riser FX',
    accentColor: '#A855F7',
    build: createDemoArrangerProject,
  },
  {
    id: 'aa_starter_lofi_tape',
    name: 'Lo-Fi Dusty Tape',
    style: 'Lo-Fi',
    bpm: 84,
    trackCount: 6,
    description: 'Swung lo-fi drums, jazzy Rhodes, warm sub, vinyl crackle & soul vox',
    accentColor: '#F59E0B',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_lofi_tape',
        name: 'Lo-Fi Dusty Tape',
        bpm: 84,
        totalBars: 8,
        reverbDecay: 2.1,
        reverbReturn: 0.3,
        tracks: [
          {
            name: 'DUSTY DRUMS',
            color: '#F59E0B',
            volume: 0.88,
            reverbSend: 0.08,
            clips: [{ sampleId: 'factory-aa-lofi-drums-84', name: 'Lo-Fi Dusty Beat', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'JAZZ RHODES',
            color: '#FBBF24',
            volume: 0.78,
            reverbSend: 0.28,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-lofi-rhodes-84', name: 'Lo-Fi Rhodes', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'WARM SUB',
            color: '#38BDF8',
            volume: 0.82,
            reverbSend: 0.02,
            clips: [{ sampleId: 'factory-aa-sub-bass-120', name: 'Warm Sub', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'VINYL & TAPE',
            color: '#D97706',
            volume: 0.55,
            clips: [{ sampleId: 'factory-aa-vinyl-crackle-84', name: 'Vinyl Crackle', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'SOUL VOX',
            color: '#FB7185',
            volume: 0.65,
            reverbSend: 0.35,
            delaySend: 0.25,
            clips: [{ sampleId: 'factory-aa-soul-vox-92', name: 'Soul Vox Chop', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'SHAKER TOP',
            color: '#A855F7',
            volume: 0.6,
            clips: [{ sampleId: 'factory-aa-top-perc-120', name: 'Shaker & Rim', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_deep_house',
    name: 'Midnight Deep House',
    style: 'House',
    bpm: 122,
    trackCount: 7,
    description: 'Four-on-the-floor house groove, minor7 stabs, airy vox & noise sweeps',
    accentColor: '#8B5CF6',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_deep_house',
        name: 'Midnight Deep House',
        bpm: 122,
        totalBars: 8,
        tracks: [
          {
            name: 'HOUSE KICK & HAT',
            color: '#8B5CF6',
            volume: 0.9,
            reverbSend: 0.06,
            clips: [{ sampleId: 'factory-aa-house-drums-122', name: 'House Groove', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'SUB BASS',
            color: '#38BDF8',
            volume: 0.85,
            reverbSend: 0.0,
            clips: [{ sampleId: 'factory-aa-sub-bass-120', name: 'Sub & Pluck', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'MINOR7 STABS',
            color: '#A78BFA',
            volume: 0.78,
            reverbSend: 0.3,
            delaySend: 0.26,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-house-stab-122', name: 'House Stabs', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'SHAKER TOP',
            color: '#F59E0B',
            volume: 0.7,
            clips: [{ sampleId: 'factory-aa-top-perc-120', name: 'Crisp Shaker', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
          {
            name: 'AIRY VOX',
            color: '#C4B5FD',
            volume: 0.68,
            reverbSend: 0.4,
            clips: [{ sampleId: 'factory-aa-airy-vox-122', name: 'Airy Vox', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'RISER FX',
            color: '#22D3EE',
            volume: 0.65,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Air Riser', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
          {
            name: 'DOWNSWEEP',
            color: '#06B6D4',
            volume: 0.68,
            clips: [{ sampleId: 'factory-aa-downsweep-fx-122', name: 'Downsweep', startBar: 4, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_synthwave',
    name: 'Neon Outrun 1984',
    style: 'Synthwave',
    bpm: 110,
    trackCount: 8,
    description: '8-track retro synthwave with octave bass, saw lead, arp, vocoder & risers',
    accentColor: '#E879F9',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_synthwave',
        name: 'Neon Outrun 1984',
        bpm: 110,
        totalBars: 8,
        reverbDecay: 2.4,
        reverbReturn: 0.32,
        tracks: [
          {
            name: 'PUNCH DRUMS',
            color: '#A855F7',
            volume: 0.9,
            clips: [{ sampleId: 'factory-aa-drum-break-120', name: 'Pocket Break', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'OCTAVE BASS',
            color: '#E879F9',
            volume: 0.86,
            reverbSend: 0.04,
            clips: [{ sampleId: 'factory-aa-synthwave-bass-110', name: 'Outrun Bass', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'OUTRUN LEAD',
            color: '#F472B6',
            volume: 0.78,
            reverbSend: 0.32,
            delaySend: 0.28,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-outrun-lead-110', name: 'Saw Lead', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'NEON ARP',
            color: '#EC4899',
            volume: 0.72,
            reverbSend: 0.25,
            clips: [{ sampleId: 'factory-aa-arp-motif-120', name: 'Neon Arp', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'VOCODER HARM',
            color: '#38BDF8',
            volume: 0.7,
            reverbSend: 0.35,
            clips: [{ sampleId: 'factory-aa-vocoder-harm-110', name: 'Vocoder Chord', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'LUSH PAD',
            color: '#6366F1',
            volume: 0.62,
            reverbSend: 0.4,
            clips: [{ sampleId: 'factory-aa-ambient-pad-80', name: 'Lush Pad', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'CLAP & TAMB',
            color: '#FBBF24',
            volume: 0.68,
            clips: [{ sampleId: 'factory-aa-disco-perc-118', name: 'Disco Perc', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
          {
            name: 'RISER FX',
            color: '#22D3EE',
            volume: 0.65,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Air Riser', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_trap_808',
    name: '808 Trap Vault',
    style: 'Trap',
    bpm: 140,
    trackCount: 7,
    description: 'Hard 808 glide bass, crisp trap hats, dark bell melody & sub drops',
    accentColor: '#EC4899',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_trap_808',
        name: '808 Trap Vault',
        bpm: 140,
        totalBars: 8,
        tracks: [
          {
            name: 'TRAP KIT',
            color: '#EC4899',
            volume: 0.92,
            clips: [{ sampleId: 'factory-aa-trap-drums-140', name: 'Trap Crisp Kit', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: '808 GLIDE',
            color: '#F43F5E',
            volume: 0.9,
            reverbSend: 0.0,
            clips: [{ sampleId: 'factory-aa-808-glide-140', name: '808 Glide', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'DARK BELLS',
            color: '#C084FC',
            volume: 0.78,
            reverbSend: 0.32,
            delaySend: 0.25,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-trap-bell-140', name: 'Dark Bell', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'CHOIR PAD',
            color: '#F472B6',
            volume: 0.65,
            reverbSend: 0.4,
            clips: [{ sampleId: 'factory-aa-choir-pad-100', name: 'Formant Choir', startBar: 4, durationBars: 4, sourceBars: 4 }],
          },
          {
            name: 'SHAKER TOP',
            color: '#F59E0B',
            volume: 0.64,
            clips: [{ sampleId: 'factory-aa-top-perc-120', name: 'Shaker Top', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
          {
            name: 'SUB IMPACT',
            color: '#F97316',
            volume: 0.85,
            clips: [{ sampleId: 'factory-aa-sub-impact-100', name: 'Sub Impact', startBar: 0, durationBars: 1, sourceBars: 1, loopEnabled: false }],
          },
          {
            name: 'RISER FX',
            color: '#22D3EE',
            volume: 0.7,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Riser Sweep', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_techno_909',
    name: 'Warehouse 909',
    style: 'Techno',
    bpm: 132,
    trackCount: 7,
    description: 'Driving 909 kick, 303 acid squelch, modular sequence & industrial tops',
    accentColor: '#EF4444',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_techno_909',
        name: 'Warehouse 909',
        bpm: 132,
        totalBars: 8,
        reverbDecay: 2.2,
        reverbReturn: 0.28,
        tracks: [
          {
            name: '909 KICK & HAT',
            color: '#EF4444',
            volume: 0.92,
            reverbSend: 0.05,
            clips: [{ sampleId: 'factory-aa-909-techno-132', name: '909 Warehouse', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'ACID 303',
            color: '#84CC16',
            volume: 0.82,
            delaySend: 0.24,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-acid-303-132', name: 'Acid 303', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'MODULAR SEQ',
            color: '#22D3EE',
            volume: 0.76,
            reverbSend: 0.22,
            delaySend: 0.28,
            clips: [{ sampleId: 'factory-aa-techno-seq-132', name: 'Modular Seq', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'INDUSTRIAL TOP',
            color: '#94A3B8',
            volume: 0.74,
            clips: [{ sampleId: 'factory-aa-industrial-top-132', name: 'Industrial Top', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
          {
            name: 'SUB RUMBLE',
            color: '#38BDF8',
            volume: 0.76,
            clips: [{ sampleId: 'factory-aa-sub-bass-120', name: 'Sub Bass', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'RISER FX',
            color: '#22D3EE',
            volume: 0.65,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Air Riser', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
          {
            name: 'DOWNSWEEP',
            color: '#06B6D4',
            volume: 0.68,
            clips: [{ sampleId: 'factory-aa-downsweep-fx-122', name: 'Downsweep', startBar: 4, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_dnb_liquid',
    name: 'Liquid Amen Rush',
    style: 'DnB',
    bpm: 172,
    trackCount: 8,
    description: 'Fast 172 BPM DnB break, Reese sub bass, lush pad, airy vox & risers',
    accentColor: '#06B6D4',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_dnb_liquid',
        name: 'Liquid Amen Rush',
        bpm: 172,
        totalBars: 8,
        tracks: [
          {
            name: 'DNB BREAK',
            color: '#06B6D4',
            volume: 0.92,
            clips: [{ sampleId: 'factory-aa-dnb-break-172', name: 'Liquid DnB Break', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'REESE SUB',
            color: '#0EA5E9',
            volume: 0.88,
            reverbSend: 0.02,
            clips: [{ sampleId: 'factory-aa-reese-bass-172', name: 'Reese Sub', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'LUSH PAD',
            color: '#6366F1',
            volume: 0.74,
            reverbSend: 0.36,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-ambient-pad-80', name: 'Orbital Pad', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'NEON ARP',
            color: '#EC4899',
            volume: 0.68,
            delaySend: 0.25,
            clips: [{ sampleId: 'factory-aa-arp-motif-120', name: 'Neon Arp', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'AIRY VOX',
            color: '#C4B5FD',
            volume: 0.65,
            reverbSend: 0.4,
            clips: [{ sampleId: 'factory-aa-airy-vox-122', name: 'Airy Vox', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'TOP PERC',
            color: '#F59E0B',
            volume: 0.66,
            clips: [{ sampleId: 'factory-aa-top-perc-120', name: 'Shaker Top', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
          {
            name: 'SUB IMPACT',
            color: '#F97316',
            volume: 0.8,
            clips: [{ sampleId: 'factory-aa-sub-impact-100', name: 'Sub Impact', startBar: 0, durationBars: 1, sourceBars: 1, loopEnabled: false }],
          },
          {
            name: 'RISER FX',
            color: '#22D3EE',
            volume: 0.68,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Air Riser', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_ambient',
    name: 'Orbital Drift',
    style: 'Ambient',
    bpm: 80,
    trackCount: 6,
    description: 'Slow 80 BPM atmospheric drone, choir pad, vinyl texture & space echo',
    accentColor: '#6366F1',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_ambient',
        name: 'Orbital Drift',
        bpm: 80,
        totalBars: 8,
        reverbDecay: 3.2,
        reverbReturn: 0.42,
        delayFeedback: 0.45,
        delayReturn: 0.3,
        tracks: [
          {
            name: 'ORBITAL PAD',
            color: '#6366F1',
            volume: 0.82,
            reverbSend: 0.45,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-ambient-pad-80', name: 'Orbital Pad', startBar: 0, durationBars: 8, sourceBars: 4, fadeInSec: 0.6, fadeOutSec: 0.8 }],
          },
          {
            name: 'CHOIR PAD',
            color: '#F472B6',
            volume: 0.7,
            reverbSend: 0.5,
            clips: [{ sampleId: 'factory-aa-choir-pad-100', name: 'Formant Choir', startBar: 2, durationBars: 6, sourceBars: 4, fadeInSec: 0.5 }],
          },
          {
            name: 'AIRY VOX',
            color: '#C4B5FD',
            volume: 0.65,
            reverbSend: 0.48,
            delaySend: 0.35,
            clips: [{ sampleId: 'factory-aa-airy-vox-122', name: 'Breath Texture', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'DEEP REESE',
            color: '#0EA5E9',
            volume: 0.68,
            reverbSend: 0.2,
            clips: [{ sampleId: 'factory-aa-reese-bass-172', name: 'Deep Drone Bass', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'VINYL TEXTURE',
            color: '#D97706',
            volume: 0.48,
            clips: [{ sampleId: 'factory-aa-vinyl-crackle-84', name: 'Vinyl Crackle', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'DUB ECHO RIM',
            color: '#2DD4BF',
            volume: 0.52,
            reverbSend: 0.4,
            delaySend: 0.45,
            clips: [{ sampleId: 'factory-aa-dub-rim-124', name: 'Dub Rimshot', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_nudisco',
    name: 'Disco Fever Boogie',
    style: 'Nu-Disco',
    bpm: 118,
    trackCount: 8,
    description: 'Slap funk bass, tambourine & clap groove, FM bell riff & velvet chords',
    accentColor: '#FBBF24',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_nudisco',
        name: 'Disco Fever Boogie',
        bpm: 118,
        totalBars: 8,
        tracks: [
          {
            name: 'HOUSE / DISCO KICK',
            color: '#8B5CF6',
            volume: 0.9,
            clips: [{ sampleId: 'factory-aa-house-drums-122', name: 'Four-on-Floor', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'FUNK SLAP BASS',
            color: '#34D399',
            volume: 0.86,
            clips: [{ sampleId: 'factory-aa-funk-bass-118', name: 'Funk Bass', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'VELVET CHORDS',
            color: '#10B981',
            volume: 0.78,
            reverbSend: 0.22,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-velvet-chords-120', name: 'Velvet EP', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'BOOGIE BELLS',
            color: '#FCD34D',
            volume: 0.76,
            delaySend: 0.2,
            clips: [{ sampleId: 'factory-aa-disco-bell-118', name: 'FM Bell Riff', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'TAMB & CLAP',
            color: '#FBBF24',
            volume: 0.74,
            clips: [{ sampleId: 'factory-aa-disco-perc-118', name: 'Tambourine & Clap', startBar: 0, durationBars: 8, sourceBars: 1 }],
          },
          {
            name: 'SOUL VOX',
            color: '#FB7185',
            volume: 0.7,
            reverbSend: 0.28,
            clips: [{ sampleId: 'factory-aa-soul-vox-92', name: 'Soul Vox', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'SHAKER TOP',
            color: '#F59E0B',
            volume: 0.62,
            clips: [{ sampleId: 'factory-aa-top-perc-120', name: 'Shaker Top', startBar: 2, durationBars: 6, sourceBars: 1 }],
          },
          {
            name: 'RISER FX',
            color: '#22D3EE',
            volume: 0.65,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Air Riser', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_neosoul',
    name: 'Velvet Neo-Soul',
    style: 'Neo-Soul',
    bpm: 92,
    trackCount: 7,
    description: 'Laid-back 92 BPM pocket, Rhodes chords, neo-soul keys lead & chopped vox',
    accentColor: '#34D399',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_neosoul',
        name: 'Velvet Neo-Soul',
        bpm: 92,
        totalBars: 8,
        tracks: [
          {
            name: 'POCKET DRUMS',
            color: '#A855F7',
            volume: 0.88,
            clips: [{ sampleId: 'factory-aa-drum-break-120', name: 'Pocket Break', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'WARM SUB BASS',
            color: '#38BDF8',
            volume: 0.84,
            clips: [{ sampleId: 'factory-aa-sub-bass-120', name: 'Warm Sub', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'JAZZ RHODES',
            color: '#FBBF24',
            volume: 0.8,
            reverbSend: 0.26,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-lofi-rhodes-84', name: 'Jazzy Rhodes', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'NEO-SOUL LEAD',
            color: '#34D399',
            volume: 0.76,
            reverbSend: 0.28,
            delaySend: 0.2,
            clips: [{ sampleId: 'factory-aa-neosoul-lead-92', name: 'Keys Lead', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'SOUL VOX',
            color: '#FB7185',
            volume: 0.72,
            reverbSend: 0.34,
            clips: [{ sampleId: 'factory-aa-soul-vox-92', name: 'Soul Vox', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'SHAKER & RIM',
            color: '#F59E0B',
            volume: 0.65,
            clips: [{ sampleId: 'factory-aa-top-perc-120', name: 'Shaker & Rim', startBar: 0, durationBars: 8, sourceBars: 1 }],
          },
          {
            name: 'VINYL TAPE',
            color: '#D97706',
            volume: 0.45,
            clips: [{ sampleId: 'factory-aa-vinyl-crackle-84', name: 'Vinyl Crackle', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_dub_techno',
    name: 'Berlin Dub Echo',
    style: 'Dub',
    bpm: 124,
    trackCount: 6,
    description: 'Hypnotic dub chords, delayed rimshots, 909 pulse & space echo siren',
    accentColor: '#14B8A6',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_dub_techno',
        name: 'Berlin Dub Echo',
        bpm: 124,
        totalBars: 8,
        reverbDecay: 2.8,
        reverbReturn: 0.38,
        delayFeedback: 0.48,
        delayReturn: 0.32,
        tracks: [
          {
            name: 'DEEP 909 KICK',
            color: '#EF4444',
            volume: 0.9,
            clips: [{ sampleId: 'factory-aa-house-drums-122', name: 'Deep Kick & Hat', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'DUB ECHO CHORD',
            color: '#14B8A6',
            volume: 0.8,
            reverbSend: 0.42,
            delaySend: 0.46,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-dub-chord-124', name: 'Dub Echo Chord', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'SUB PULSE',
            color: '#38BDF8',
            volume: 0.82,
            clips: [{ sampleId: 'factory-aa-sub-bass-120', name: 'Warm Sub', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'DUB RIMSHOT',
            color: '#2DD4BF',
            volume: 0.72,
            reverbSend: 0.35,
            delaySend: 0.4,
            clips: [{ sampleId: 'factory-aa-dub-rim-124', name: 'Dub Rimshot', startBar: 2, durationBars: 6, sourceBars: 2 }],
          },
          {
            name: 'INDUSTRIAL TOP',
            color: '#94A3B8',
            volume: 0.64,
            clips: [{ sampleId: 'factory-aa-industrial-top-132', name: 'Industrial Top', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
          {
            name: 'DUB SIREN',
            color: '#10B981',
            volume: 0.6,
            reverbSend: 0.45,
            delaySend: 0.5,
            clips: [{ sampleId: 'factory-aa-dub-siren-124', name: 'Space Siren', startBar: 4, durationBars: 1, sourceBars: 1, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_latin_reggaeton',
    name: 'Sunset Perreo',
    style: 'Latin',
    bpm: 96,
    trackCount: 7,
    description: '96 BPM conga & dem-bow percussion, 808 sub, plucked chords & FM bells',
    accentColor: '#FB923C',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_latin_reggaeton',
        name: 'Sunset Perreo',
        bpm: 96,
        totalBars: 8,
        tracks: [
          {
            name: 'CONGA & DEMBOW',
            color: '#FB923C',
            volume: 0.9,
            clips: [{ sampleId: 'factory-aa-latin-conga-96', name: 'Sunset Conga', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'TRAP / 808 KIT',
            color: '#EC4899',
            volume: 0.85,
            clips: [{ sampleId: 'factory-aa-trap-drums-140', name: 'Crisp Kit', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: '808 SUB',
            color: '#F43F5E',
            volume: 0.88,
            clips: [{ sampleId: 'factory-aa-808-glide-140', name: '808 Glide', startBar: 0, durationBars: 8, sourceBars: 2 }],
          },
          {
            name: 'VELVET CHORDS',
            color: '#10B981',
            volume: 0.76,
            reverbSend: 0.24,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-velvet-chords-120', name: 'Velvet Chords', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'BELL RIFF',
            color: '#FCD34D',
            volume: 0.72,
            delaySend: 0.22,
            clips: [{ sampleId: 'factory-aa-disco-bell-118', name: 'Bell Riff', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'SHAKER TOP',
            color: '#F59E0B',
            volume: 0.65,
            clips: [{ sampleId: 'factory-aa-top-perc-120', name: 'Shaker Top', startBar: 2, durationBars: 6, sourceBars: 1 }],
          },
          {
            name: 'RISER FX',
            color: '#22D3EE',
            volume: 0.65,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Air Riser', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
  {
    id: 'aa_starter_cinematic',
    name: 'Horizon Trailer',
    style: 'Cinematic',
    bpm: 100,
    trackCount: 8,
    description: '8-track epic strings & brass, formant choir, sub drop impacts & risers',
    accentColor: '#F97316',
    build: () =>
      buildStarterProject({
        id: 'aa_starter_cinematic',
        name: 'Horizon Trailer',
        bpm: 100,
        totalBars: 8,
        reverbDecay: 3.0,
        reverbReturn: 0.38,
        tracks: [
          {
            name: 'STRINGS & BRASS',
            color: '#F97316',
            volume: 0.85,
            reverbSend: 0.36,
            automationVisible: true,
            clips: [{ sampleId: 'factory-aa-cinematic-brass-100', name: 'Cinematic Brass', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'FORMANT CHOIR',
            color: '#F472B6',
            volume: 0.76,
            reverbSend: 0.42,
            clips: [{ sampleId: 'factory-aa-choir-pad-100', name: 'Formant Choir', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'SUB IMPACT',
            color: '#EF4444',
            volume: 0.9,
            clips: [
              { sampleId: 'factory-aa-sub-impact-100', name: 'Impact 1', startBar: 0, durationBars: 1, sourceBars: 1, loopEnabled: false },
              { sampleId: 'factory-aa-sub-impact-100', name: 'Impact 2', startBar: 4, durationBars: 1, sourceBars: 1, loopEnabled: false },
            ],
          },
          {
            name: 'ORBITAL PAD',
            color: '#6366F1',
            volume: 0.7,
            reverbSend: 0.4,
            clips: [{ sampleId: 'factory-aa-ambient-pad-80', name: 'Orbital Pad', startBar: 0, durationBars: 8, sourceBars: 4 }],
          },
          {
            name: 'REESE LOW END',
            color: '#0EA5E9',
            volume: 0.75,
            clips: [{ sampleId: 'factory-aa-reese-bass-172', name: 'Reese Bass', startBar: 4, durationBars: 4, sourceBars: 2 }],
          },
          {
            name: 'INDUSTRIAL PERC',
            color: '#94A3B8',
            volume: 0.72,
            reverbSend: 0.28,
            clips: [{ sampleId: 'factory-aa-industrial-top-132', name: 'Industrial Perc', startBar: 4, durationBars: 4, sourceBars: 1 }],
          },
          {
            name: 'AIR RISER',
            color: '#22D3EE',
            volume: 0.75,
            clips: [{ sampleId: 'factory-aa-riser-fx-120', name: 'Air Riser', startBar: 2, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
          {
            name: 'DOWNSWEEP',
            color: '#06B6D4',
            volume: 0.7,
            clips: [{ sampleId: 'factory-aa-downsweep-fx-122', name: 'Downsweep', startBar: 4, durationBars: 2, sourceBars: 2, loopEnabled: false }],
          },
        ],
      }),
  },
];

export function getStarterProjectById(id: string): ArrangerProject {
  const found = STARTER_PROJECTS.find((p) => p.id === id);
  return (found ?? STARTER_PROJECTS[0]).build();
}
