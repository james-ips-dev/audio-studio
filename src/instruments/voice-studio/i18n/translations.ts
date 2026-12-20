import type { Language } from '../../../core/useTranslation';
import type {
  DrumEngineId,
  MelodicEngineId,
  TtsVoiceName,
} from '../state/types';

export function vsT(lang: Language, en: string, ja: string): string {
  return lang === 'ja' ? ja : en;
}

export const GEOMETRY_LABELS: Record<
  'neonGrid' | 'cyberSphere' | 'crystalRings' | 'starTunnel' | 'gradientTunnel',
  { en: string; ja: string }
> = {
  neonGrid: { en: 'Neon Horizon', ja: 'ネオン・グリッド' },
  cyberSphere: { en: 'Cyber Sphere', ja: 'サイバー球体' },
  crystalRings: { en: 'Crystal Rings', ja: 'クリスタル・リング' },
  starTunnel: { en: 'Star Tunnel', ja: 'スタートンネル' },
  gradientTunnel: { en: 'Gradient Tunnel', ja: 'グラデーション・トンネル' },
};

export const CAMERA_LABELS: Record<
  'orbit' | 'pulse' | 'flythrough' | 'kaleidoscope',
  { en: string; ja: string }
> = {
  orbit: { en: 'Orbit', ja: 'オービット' },
  pulse: { en: 'Bass Pulse', ja: 'ベースパルス' },
  flythrough: { en: 'Flythrough', ja: 'フライスルー' },
  kaleidoscope: { en: 'Kaleido Spin', ja: 'カレイド回転' },
};

export const DRUM_ENGINE_LABELS: Record<DrumEngineId, string> = {
  'tr-909': 'Roland TR-909',
  'tr-808': 'Roland TR-808',
  linndrum: 'LinnDrum LM-2',
  'pro-synth': 'ProSynth Drum',
};

export const MELODIC_ENGINE_LABELS: Record<MelodicEngineId, string> = {
  'pro-synth': 'ProSynth Dual/FM',
  'tb-303': 'Roland TB-303 Acid',
  'sh-101': 'Roland SH-101',
  'minimoog-d': 'Minimoog Model D',
  'bass-station-2': 'Bass Station II',
  'juno-106': 'Roland Juno-106',
  'jupiter-8': 'Roland Jupiter-8',
  'prophet-5': 'Sequential Prophet-5',
  'oberheim-obxa': 'Oberheim OB-Xa',
  'korg-ms20': 'Korg MS-20',
  'korg-ms2000': 'Korg MS2000',
  'arp-odyssey': 'ARP Odyssey',
  'yamaha-dx7': 'Yamaha DX7 FM',
};

export const TTS_VOICE_LABELS: Record<TtsVoiceName, string> = {
  Kore: 'Kore (Crisp Vocal)',
  Puck: 'Puck (Energetic MC)',
  Charon: 'Charon (Deep Voice)',
  Fenrir: 'Fenrir (Dark Cyber)',
  Aoede: 'Aoede (Airy Dream)',
  Zephyr: 'Zephyr (Bright Pop)',
};
