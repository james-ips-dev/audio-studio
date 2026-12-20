import type { Language } from '../../../core/useTranslation';

export function vsT(lang: Language, en: string, ja: string): string {
  return lang === 'ja' ? ja : en;
}

export const GEOMETRY_LABELS: Record<
  'neonGrid' | 'cyberSphere' | 'crystalRings' | 'starTunnel',
  { en: string; ja: string }
> = {
  neonGrid: { en: 'Neon Horizon', ja: 'ネオン・グリッド' },
  cyberSphere: { en: 'Cyber Sphere', ja: 'サイバー球体' },
  crystalRings: { en: 'Crystal Rings', ja: 'クリスタル・リング' },
  starTunnel: { en: 'Star Tunnel', ja: 'スタートンネル' },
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

export const CHORD_PRESET_LABELS: Record<
  'warmPad' | 'electricPiano' | 'analogBrass' | 'glassPluck',
  { en: string; ja: string }
> = {
  warmPad: { en: 'Warm Pad', ja: 'ウォームパッド' },
  electricPiano: { en: 'Rhodes EP', ja: 'ローズEP' },
  analogBrass: { en: 'Analog Brass', ja: 'アナログブラス' },
  glassPluck: { en: 'Glass Pluck', ja: 'グラスプラック' },
};

export const BASS_PRESET_LABELS: Record<
  'acidBass' | 'subBass' | 'fmDonk' | 'reeseBass',
  { en: string; ja: string }
> = {
  acidBass: { en: '303 Acid', ja: '303アシッド' },
  subBass: { en: 'Deep Sub', ja: 'ディープサブ' },
  fmDonk: { en: 'FM Punch', ja: 'FMパンチ' },
  reeseBass: { en: 'Reese Detune', ja: 'リースベース' },
};

export const LEAD_PRESET_LABELS: Record<
  'pluck' | 'syncLead' | 'bellFm' | 'softFlute',
  { en: string; ja: string }
> = {
  pluck: { en: 'Neon Pluck', ja: 'ネオンプラック' },
  syncLead: { en: 'Sync Lead', ja: 'シンクリード' },
  bellFm: { en: 'Crystal Bell', ja: 'クリスタルベル' },
  softFlute: { en: 'Air Flute', ja: 'エアフルート' },
};
