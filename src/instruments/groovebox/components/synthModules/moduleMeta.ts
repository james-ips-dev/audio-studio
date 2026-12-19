/**
 * src/instruments/groovebox/components/synthModules/moduleMeta.ts
 *
 * Centralized preset banks and safe parameter mutator for all 15 non-ProSynth
 * hardware module engines, used by the unified SynthEngineTab header bar.
 */

import type { SynthEngineId } from '../../types';

export interface ModulePresetItem {
  name: string;
  patch: Record<string, unknown>;
}

export const MODULE_PRESETS: Partial<Record<SynthEngineId, ModulePresetItem[]>> = {
  'tr-808': [
    { name: 'Classic 808', patch: { tone: 0.5, decay: 0.45, snappy: 0.65, drive: 0.12, tune: 0 } },
    { name: 'Sub Boom', patch: { tone: 0.25, decay: 0.92, snappy: 0.35, drive: 0.38, tune: -3 } },
    { name: 'Crispy Electro', patch: { tone: 0.88, decay: 0.24, snappy: 0.95, drive: 0.25, tune: 3 } },
    { name: 'Overdriven Tape', patch: { tone: 0.38, decay: 0.62, snappy: 0.55, drive: 0.82, tune: -1 } },
  ],
  'tr-909': [
    { name: 'Classic 909', patch: { tune: 0, attack: 0.65, tone: 0.6, decay: 0.45, drive: 0.16 } },
    { name: 'Warehouse Techno', patch: { tune: -2, attack: 0.9, tone: 0.48, decay: 0.65, drive: 0.55 } },
    { name: '90s House Punch', patch: { tune: 1, attack: 0.78, tone: 0.76, decay: 0.36, drive: 0.28 } },
    { name: 'Lo-Fi Grit 909', patch: { tune: -1, attack: 0.55, tone: 0.35, decay: 0.52, drive: 0.85 } },
  ],
  linndrum: [
    { name: 'Purple Rain 80s', patch: { tune: -1, tone: 0.58, decay: 0.52, grit: 0.35, room: 0.55 } },
    { name: 'Tight Studio Pop', patch: { tune: 0, tone: 0.72, decay: 0.35, grit: 0.25, room: 0.15 } },
    { name: 'Gated Arena', patch: { tune: -2, tone: 0.65, decay: 0.65, grit: 0.42, room: 0.88 } },
    { name: '8-Bit EPROM', patch: { tune: 1, tone: 0.45, decay: 0.4, grit: 0.92, room: 0.1 } },
  ],
  'tb-303': [
    { name: 'Classic Acid', patch: { waveform: 'sawtooth', cutoff: 360, resonance: 0.72, envMod: 0.75, decay: 0.42, accent: 0.7, overdrive: 0.25 } },
    { name: 'Squelch 303', patch: { waveform: 'sawtooth', cutoff: 220, resonance: 0.92, envMod: 0.92, decay: 0.34, accent: 0.88, overdrive: 0.45 } },
    { name: 'Square Rubber', patch: { waveform: 'square', cutoff: 420, resonance: 0.62, envMod: 0.65, decay: 0.38, accent: 0.55, overdrive: 0.18 } },
    { name: 'Rave Distortion', patch: { waveform: 'sawtooth', cutoff: 520, resonance: 0.84, envMod: 0.85, decay: 0.52, accent: 0.95, overdrive: 0.88 } },
  ],
  'sh-101': [
    { name: 'Electro Bass', patch: { pulseLevel: 0.55, sawLevel: 0.75, subLevel: 0.7, subOctave: -1, cutoff: 680, resonance: 0.42, envMod: 0.72, attack: 0.003, decay: 0.28, sustain: 0.32, release: 0.12 } },
    { name: 'Liquid Lead', patch: { pulseLevel: 0.75, sawLevel: 0.45, subLevel: 0.2, cutoff: 1200, resonance: 0.62, envMod: 0.65, filterMod: 0.18, lfoRate: 5.2, attack: 0.01, decay: 0.45, sustain: 0.65, release: 0.25, portamentoMs: 65 } },
    { name: 'Sub -2 Oct', patch: { pulseLevel: 0.15, sawLevel: 0.4, subLevel: 0.95, subOctave: -2, cutoff: 420, resonance: 0.25, envMod: 0.45, attack: 0.004, decay: 0.35, sustain: 0.55, release: 0.15 } },
    { name: 'Acid Pluck', patch: { pulseLevel: 0.25, sawLevel: 0.9, subLevel: 0.45, cutoff: 320, resonance: 0.78, envMod: 0.88, attack: 0.002, decay: 0.22, sustain: 0.1, release: 0.1 } },
  ],
  'minimoog-d': [
    { name: 'Fat Moog Bass', patch: { osc1Range: -12, osc1Wave: 'sawtooth', osc1Level: 0.9, osc2Range: -12, osc2Wave: 'sawtooth', osc2Detune: 10, osc2Level: 0.8, osc3Range: -24, osc3Wave: 'square', osc3Detune: 0, osc3Level: 0.5, cutoff: 580, emphasis: 0.35, contourAmt: 0.7, drive: 0.35, filterDecay: 0.32, ampDecay: 0.38, ampSustain: 0.45, glideMs: 15 } },
    { name: 'Lucky Man Lead', patch: { osc1Range: 0, osc1Wave: 'sawtooth', osc1Level: 0.85, osc2Range: 0, osc2Wave: 'sawtooth', osc2Detune: -12, osc2Level: 0.85, osc3Range: 12, osc3Wave: 'sawtooth', osc3Detune: 12, osc3Level: 0.75, cutoff: 2400, emphasis: 0.25, contourAmt: 0.45, drive: 0.22, filterDecay: 0.6, ampDecay: 0.7, ampSustain: 0.85, glideMs: 85 } },
    { name: 'G-Funk Worm', patch: { osc1Range: 12, osc1Wave: 'triangle', osc1Level: 0.9, osc2Range: 12, osc2Wave: 'sawtooth', osc2Detune: 6, osc2Level: 0.35, osc3Level: 0, cutoff: 1600, emphasis: 0.45, contourAmt: 0.2, drive: 0.15, glideMs: 130 } },
    { name: 'Fifths Power', patch: { osc1Range: -12, osc1Wave: 'sawtooth', osc1Level: 0.85, osc2Range: 0, osc2Wave: 'square', osc2Detune: 5, osc2Level: 0.7, osc3Range: 0, osc3Wave: 'sawtooth', osc3Detune: 700, osc3Level: 0.65, cutoff: 1400, emphasis: 0.4, contourAmt: 0.65, drive: 0.45 } },
  ],
  'bass-station-2': [
    { name: 'BSII Sub Bass', patch: { osc1Wave: 'sawtooth', osc1Octave: -1, osc1Level: 0.85, osc2Wave: 'square', osc2Semis: 0, osc2Fine: 8, osc2Level: 0.65, subWave: 'sine', subOctave: -1, subLevel: 0.85, oscFilterMod: 0.05, filterMode: 'classic', filterSlope: '24dB', cutoff: 640, resonance: 0.35, filterEnvDepth: 0.65, overdrive: 0.25, distortion: 0.1, lfoToFilter: 0.04, glideMs: 20 } },
    { name: 'Acid Station', patch: { osc1Wave: 'sawtooth', osc1Octave: -1, osc1Level: 0.9, osc2Level: 0.1, subLevel: 0.35, oscFilterMod: 0.0, filterMode: 'acid', filterSlope: '24dB', cutoff: 320, resonance: 0.82, filterEnvDepth: 0.88, overdrive: 0.45, distortion: 0.38, lfoToFilter: 0.0, modDecay: 0.26, modSustain: 0.08, glideMs: 25 } },
    { name: 'Filthy Growl', patch: { osc1Wave: 'sawtooth', osc1Octave: -1, osc1Level: 0.9, osc2Wave: 'square', osc2Semis: -12, osc2Fine: 15, osc2Level: 0.8, subLevel: 0.6, oscFilterMod: 0.42, filterMode: 'classic', filterSlope: '24dB', cutoff: 920, resonance: 0.68, filterEnvDepth: 0.55, overdrive: 0.65, distortion: 0.65, lfoRate: 6.5, lfoToFilter: 0.32, glideMs: 15 } },
    { name: 'Sync Lead', patch: { osc1Wave: 'sawtooth', osc1Octave: 0, osc1Level: 0.85, osc2Wave: 'sawtooth', osc2Semis: 7, osc2Fine: 6, osc2Level: 0.75, subLevel: 0.25, oscFilterMod: 0.0, filterMode: 'classic', filterSlope: '12dB', cutoff: 2200, resonance: 0.35, filterEnvDepth: 0.45, overdrive: 0.2, distortion: 0.12, lfoToFilter: 0.04, glideMs: 45 } },
  ],
  'juno-106': [
    { name: 'Lush Juno Pad', patch: { range: 0, pulseOn: true, sawOn: true, subLevel: 0.45, hpfMode: 1, cutoff: 2200, resonance: 0.25, envDepth: 0.4, lfoToFilter: 0.12, attack: 0.14, decay: 0.85, sustain: 0.78, release: 0.65, chorusMode: 'II' } },
    { name: '80s Brass Stab', patch: { range: 0, pulseOn: false, sawOn: true, subLevel: 0.35, hpfMode: 1, cutoff: 950, resonance: 0.38, envDepth: 0.78, lfoToFilter: 0.04, attack: 0.015, decay: 0.35, sustain: 0.45, release: 0.22, chorusMode: 'I' } },
    { name: 'Juno Deep Bass', patch: { range: -12, pulseOn: true, sawOn: true, subLevel: 0.85, hpfMode: 0, cutoff: 520, resonance: 0.32, envDepth: 0.65, lfoToFilter: 0, attack: 0.003, decay: 0.32, sustain: 0.42, release: 0.14, chorusMode: 'off' } },
    { name: 'Dreamy Arp Pluck', patch: { range: 12, pulseOn: true, sawOn: false, subLevel: 0.25, hpfMode: 2, cutoff: 1600, resonance: 0.52, envDepth: 0.72, lfoToFilter: 0.1, attack: 0.003, decay: 0.26, sustain: 0.18, release: 0.38, chorusMode: 'I+II' } },
  ],
  'jupiter-8': [
    { name: 'JP-8 Warm Brass', patch: { vco1Wave: 'sawtooth', vco1Range: 0, vco2Wave: 'sawtooth', vco2Semis: 0, vco2Detune: 14, vcoMix: 0.5, crossMod: 0, unisonSpread: 0.5, filterSlope: '24dB', cutoff: 1100, resonance: 0.28, env1Amt: 0.72, env1Attack: 0.035, env1Decay: 0.45, env1Sustain: 0.4, env2Attack: 0.025, env2Decay: 0.45, env2Sustain: 0.72, env2Release: 0.28 } },
    { name: '80s Lush Pad', patch: { vco1Wave: 'sawtooth', vco1Range: 0, vco2Wave: 'square', vco2Semis: 0, vco2Detune: 18, vcoMix: 0.45, crossMod: 0, unisonSpread: 0.75, filterSlope: '12dB', cutoff: 2400, resonance: 0.2, env1Amt: 0.35, lfoToFilter: 0.14, env2Attack: 0.22, env2Decay: 0.9, env2Sustain: 0.82, env2Release: 0.75 } },
    { name: 'Cross-Mod Bell', patch: { vco1Wave: 'triangle', vco1Range: 12, vco2Wave: 'sawtooth', vco2Semis: 7, vco2Detune: 5, vcoMix: 0.25, crossMod: 0.65, unisonSpread: 0.25, filterSlope: '12dB', cutoff: 4800, resonance: 0.22, env2Attack: 0.003, env2Decay: 0.75, env2Sustain: 0.15, env2Release: 0.55 } },
    { name: 'Unison JP Bass', patch: { vco1Wave: 'sawtooth', vco1Range: -12, vco2Wave: 'square', vco2Semis: 0, vco2Detune: 10, vcoMix: 0.5, crossMod: 0, unisonSpread: 0.65, filterSlope: '24dB', cutoff: 620, resonance: 0.35, env1Amt: 0.78, env1Attack: 0.004, env1Decay: 0.32, env1Sustain: 0.18, env2Attack: 0.003, env2Decay: 0.36, env2Sustain: 0.45, env2Release: 0.14 } },
  ],
  'prophet-5': [
    { name: 'Prophet Warm Pad', patch: { oscAWave: 'sawtooth', oscAOctave: 0, oscALevel: 0.85, oscBWave: 'sawtooth', oscBSemis: 0, oscBFine: 14, oscBLevel: 0.82, unisonSpread: 0.65, polyModOscBToFreqA: 0, polyModOscBToFilter: 0, vintageSlop: 0.45, cutoff: 2100, resonance: 0.24, filterEnvAmt: 0.45, ampAttack: 0.16, ampDecay: 0.85, ampSustain: 0.82, ampRelease: 0.72 } },
    { name: '80s Analog Brass', patch: { oscAWave: 'sawtooth', oscAOctave: 0, oscALevel: 0.9, oscBWave: 'square', oscBSemis: 0, oscBFine: 9, oscBLevel: 0.75, unisonSpread: 0.45, polyModOscBToFreqA: 0, polyModOscBToFilter: 0, cutoff: 950, resonance: 0.3, filterEnvAmt: 0.78, filterAttack: 0.035, filterDecay: 0.45, ampAttack: 0.025, ampDecay: 0.45, ampSustain: 0.72, ampRelease: 0.25 } },
    { name: 'Poly-Mod Grit', patch: { oscAWave: 'sawtooth', oscAOctave: 0, oscALevel: 0.88, oscBWave: 'triangle', oscBSemis: 7, oscBFine: 5, oscBLevel: 0.45, polyModOscBToFreqA: 0.42, polyModOscBToFilter: 0.25, cutoff: 2600, resonance: 0.42, filterEnvAmt: 0.65, ampAttack: 0.005, ampDecay: 0.52, ampSustain: 0.45, ampRelease: 0.28 } },
    { name: 'Prophet Sub Bass', patch: { oscAWave: 'sawtooth', oscAOctave: -1, oscALevel: 0.9, oscBWave: 'square', oscBSemis: -12, oscBFine: 6, oscBLevel: 0.78, unisonSpread: 0.35, polyModOscBToFreqA: 0, polyModOscBToFilter: 0, cutoff: 540, resonance: 0.32, filterEnvAmt: 0.75, filterAttack: 0.004, filterDecay: 0.32, ampAttack: 0.003, ampDecay: 0.36, ampSustain: 0.42, ampRelease: 0.14 } },
  ],
  'oberheim-obxa': [
    { name: 'Jump 80s Brass', patch: { osc1Wave: 'sawtooth', osc1Octave: 0, osc1Level: 0.9, osc2Wave: 'sawtooth', osc2Semis: 0, osc2Detune: 16, osc2Level: 0.88, xMod: 0, voiceSpread: 0.8, filterMode: '12dB', cutoff: 2200, resonance: 0.22, filterEnvAmt: 0.65, ampAttack: 0.008, ampDecay: 0.45, ampSustain: 0.78, ampRelease: 0.28 } },
    { name: 'OB-Xa Lush Pad', patch: { osc1Wave: 'sawtooth', osc1Octave: 0, osc1Level: 0.85, osc2Wave: 'square', osc2Semis: 0, osc2Detune: 20, osc2Level: 0.75, xMod: 0, voiceSpread: 0.92, filterMode: '24dB', cutoff: 1600, resonance: 0.26, filterEnvAmt: 0.42, lfoToFilter: 0.14, ampAttack: 0.22, ampDecay: 0.95, ampSustain: 0.84, ampRelease: 0.75 } },
    { name: 'X-Mod Power', patch: { osc1Wave: 'sawtooth', osc1Octave: 0, osc1Level: 0.88, osc2Wave: 'square', osc2Semis: 7, osc2Detune: 8, osc2Level: 0.65, xMod: 0.48, voiceSpread: 0.55, filterMode: '24dB', cutoff: 1900, resonance: 0.4, filterEnvAmt: 0.68 } },
    { name: 'Oberheim Fat Bass', patch: { osc1Wave: 'sawtooth', osc1Octave: -1, osc1Level: 0.9, osc2Wave: 'square', osc2Semis: -12, osc2Detune: 8, osc2Level: 0.78, xMod: 0, voiceSpread: 0.45, filterMode: '24dB', cutoff: 580, resonance: 0.34, filterEnvAmt: 0.76, ampAttack: 0.003, ampDecay: 0.36, ampSustain: 0.45, ampRelease: 0.14 } },
  ],
  'korg-ms20': [
    { name: 'Screaming Acid', patch: { vco1Wave: 'sawtooth', vco1Octave: -1, vco2Wave: 'square', vco2Pitch: 0, hpfCutoff: 110, hpfPeak: 0.62, lpfCutoff: 620, lpfPeak: 0.82, eg2ToCutoff: 0.78, mgToCutoff: 0.04, patches: [] } },
    { name: 'Laser Zap', patch: { vco1Wave: 'sawtooth', vco1Octave: 0, vco2Wave: 'triangle', vco2Pitch: 7, hpfCutoff: 40, hpfPeak: 0.25, lpfCutoff: 1800, lpfPeak: 0.65, eg1Attack: 0.002, eg1Decay: 0.14, patches: [{ id: 'p-zap', from: 'eg1_out', to: 'vco_freq', color: '#38BDF8' }] } },
    { name: 'Industrial FM', patch: { vco1Wave: 'square', vco1Octave: -1, vco2Wave: 'sawtooth', vco2Pitch: 5, hpfCutoff: 180, hpfPeak: 0.55, lpfCutoff: 1200, lpfPeak: 0.75, patches: [{ id: 'p-ind1', from: 'vco2_out', to: 'lpf_cutoff', color: '#F43F5E' }, { id: 'p-ind2', from: 'noise_pink', to: 'hpf_cutoff', color: '#E2E8F0' }] } },
    { name: 'Wobble Total', patch: { vco1Wave: 'sawtooth', vco1Octave: -1, vco2Wave: 'square', vco2Pitch: 0, hpfCutoff: 70, hpfPeak: 0.45, lpfCutoff: 880, lpfPeak: 0.68, mgRate: 6.2, patches: [{ id: 'p-wob', from: 'mg_tri', to: 'total', color: '#F59E0B' }] } },
  ],
  'korg-ms2000': [
    { name: 'Trance Supersaw', patch: { osc1Wave: 'sawtooth', osc1DetuneSpread: 0.72, osc1Level: 0.9, osc2Wave: 'sawtooth', osc2Semis: 0, osc2Fine: 18, osc2ModMode: 'off', osc2Level: 0.85, filterType: 'lp24', cutoff: 2800, resonance: 0.3, env1Depth: 0.55, drive: 0.15, delayMix: 0.35 } },
    { name: 'DWGS Glass Bell', patch: { osc1Wave: 'dwgs', osc1DetuneSpread: 0.2, osc1Level: 0.9, osc2Wave: 'triangle', osc2Semis: 12, osc2Fine: 5, osc2ModMode: 'off', osc2Level: 0.45, filterType: 'lp12', cutoff: 4200, resonance: 0.25, env1Depth: 0.4, eg2Attack: 0.003, eg2Decay: 0.65, eg2Sustain: 0.15, eg2Release: 0.55, delayMix: 0.42 } },
    { name: 'Cross-FM Bass', patch: { osc1Wave: 'sawtooth', osc1DetuneSpread: 0.1, osc1Level: 0.9, osc2Wave: 'square', osc2Semis: -12, osc2Fine: 0, osc2ModMode: 'cross', osc2ModDepth: 0.45, osc2Level: 0.55, filterType: 'lp24', cutoff: 720, resonance: 0.48, env1Depth: 0.75, drive: 0.38, delayMix: 0.05 } },
    { name: '90s Cyber Pad', patch: { osc1Wave: 'square', osc1DetuneSpread: 0.65, osc1Level: 0.8, osc2Wave: 'sawtooth', osc2Semis: 7, osc2Fine: -10, osc2ModMode: 'off', osc2Level: 0.7, filterType: 'bp12', cutoff: 1400, resonance: 0.42, lfoToFilter: 0.28, lfoRate: 1.4, eg2Attack: 0.18, eg2Decay: 0.8, eg2Sustain: 0.78, eg2Release: 0.7, delayMix: 0.4 } },
  ],
  'arp-odyssey': [
    { name: 'Herbie Funk Lead', patch: { vco1Wave: 'sawtooth', vco1Octave: 0, vco1Level: 0.88, vco2Wave: 'square', vco2Semis: 0, vco2Fine: 12, vco2Level: 0.72, ringModLevel: 0, filterRev: 'mk2', cutoff: 1100, resonance: 0.52, adsrToFilter: 0.78, portamentoMs: 45 } },
    { name: 'Ring Mod Sci-Fi', patch: { vco1Wave: 'sawtooth', vco1Octave: 0, vco1Level: 0.3, vco2Wave: 'square', vco2Semis: 7, vco2Fine: 25, vco2Level: 0.25, ringModLevel: 0.92, filterRev: 'mk3', cutoff: 2400, resonance: 0.45, adsrToFilter: 0.55 } },
    { name: 'Odyssey Sub Bass', patch: { vco1Wave: 'sawtooth', vco1Octave: -1, vco1Level: 0.9, vco2Wave: 'square', vco2Semis: -12, vco2Fine: 6, vco2Level: 0.75, ringModLevel: 0, filterRev: 'mk2', cutoff: 520, resonance: 0.35, adsrToFilter: 0.72, adsrDecay: 0.32, adsrSustain: 0.42 } },
    { name: 'MkI Crisp Synth', patch: { vco1Wave: 'sawtooth', vco1Octave: 1, vco1Level: 0.85, vco2Wave: 'sawtooth', vco2Semis: 0, vco2Fine: -10, vco2Level: 0.8, ringModLevel: 0.12, filterRev: 'mk1', cutoff: 1900, resonance: 0.48, adsrToFilter: 0.65 } },
  ],
  'yamaha-dx7': [
    { name: 'DX7 E.Piano', patch: { algorithm: 'epiano', op1Ratio: 1, op2Ratio: 14, op2Mod: 0.45, op3Ratio: 1, op3Mod: 0.35, op4Ratio: 2, op4Mod: 0.25, feedback: 0.1, brilliance: 0.72, modAttack: 0.002, modDecay: 0.45, modSustain: 0.24, ampAttack: 0.004, ampDecay: 0.9, ampSustain: 0.32, ampRelease: 0.45 } },
    { name: 'Lately FM Bass', patch: { algorithm: 'bass3to1', op1Ratio: 1, op2Ratio: 1, op2Mod: 0.55, op3Ratio: 2, op3Mod: 0.38, op4Ratio: 0.5, op4Mod: 0.3, feedback: 0.45, brilliance: 0.85, modAttack: 0.002, modDecay: 0.22, modSustain: 0.15, ampAttack: 0.002, ampDecay: 0.36, ampSustain: 0.28, ampRelease: 0.14 } },
    { name: '80s FM Brass', patch: { algorithm: 'stack', op1Ratio: 1, op2Ratio: 1, op2Mod: 0.62, op3Ratio: 2, op3Mod: 0.42, op4Ratio: 1, op4Mod: 0.35, feedback: 0.55, brilliance: 0.8, modAttack: 0.045, modDecay: 0.55, modSustain: 0.45, ampAttack: 0.03, ampDecay: 0.45, ampSustain: 0.72, ampRelease: 0.28 } },
    { name: 'Tubular Bell', patch: { algorithm: 'epiano', op1Ratio: 1, op2Ratio: 7, op2Mod: 0.68, op3Ratio: 3, op3Mod: 0.4, op4Ratio: 5, op4Mod: 0.45, feedback: 0.2, brilliance: 0.92, modAttack: 0.002, modDecay: 0.65, modSustain: 0.05, ampAttack: 0.002, ampDecay: 1.4, ampSustain: 0.08, ampRelease: 0.85 } },
  ],
};

const MUTATE_RANGES: Record<string, [number, number]> = {
  cutoff: [120, 8500],
  lpfCutoff: [180, 7500],
  hpfCutoff: [20, 900],
  resonance: [0.05, 0.9],
  emphasis: [0.05, 0.88],
  lpfPeak: [0.1, 0.88],
  hpfPeak: [0.0, 0.75],
  tone: [0.1, 0.95],
  decay: [0.08, 0.92],
  snappy: [0.1, 0.95],
  attack: [0.01, 0.9],
  drive: [0.0, 0.85],
  overdrive: [0.0, 0.85],
  distortion: [0.0, 0.75],
  grit: [0.05, 0.9],
  room: [0.0, 0.85],
  envMod: [0.1, 0.95],
  envDepth: [0.05, 0.95],
  env1Amt: [0.05, 0.95],
  env1Depth: [0.05, 0.95],
  filterEnvDepth: [0.05, 0.95],
  filterEnvAmt: [0.05, 0.95],
  contourAmt: [0.05, 0.95],
  adsrToFilter: [0.05, 0.95],
  eg2ToCutoff: [0.05, 0.95],
  accent: [0.2, 0.95],
  brilliance: [0.2, 0.95],
  feedback: [0.0, 0.85],
  op2Mod: [0.05, 0.85],
  op3Mod: [0.05, 0.75],
  op4Mod: [0.05, 0.7],
  lfoToFilter: [0.0, 0.55],
  mgToCutoff: [0.0, 0.55],
  filterMod: [0.0, 0.5],
  crossMod: [0.0, 0.65],
  xMod: [0.0, 0.65],
  subLevel: [0.0, 0.95],
  detune: [0, 30],
  osc2Detune: [-25, 25],
  vco2Detune: [-25, 25],
  osc2Fine: [-25, 25],
  oscBFine: [-25, 25],
  vco2Fine: [-25, 25],
};

/** Gently mutates musically safe sound-shaping parameters without touching voice/level/tuning. */
export function mutateModuleParams(
  current: Record<string, unknown>
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...current };
  for (const [key, [min, max]] of Object.entries(MUTATE_RANGES)) {
    const val = next[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const span = (max - min) * 0.25;
    const jittered = Math.min(max, Math.max(min, val + (Math.random() * 2 - 1) * span));
    next[key] = max > 10 ? Math.round(jittered) : Number(jittered.toFixed(3));
  }
  return next;
}
