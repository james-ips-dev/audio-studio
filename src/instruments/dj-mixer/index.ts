import type { InstrumentDefinition } from '../../core/types';
import { DjMixerRoot } from './DjMixerRoot';

export const DjMixerDefinition: InstrumentDefinition = {
  id: 'dj-mixer',
  name: 'DJ MIXER',
  version: 'v1.0',
  badge: {
    accentHex: '#06B6D4',
    tagline: 'Dual-Deck Hybrid DJ Mixer, Beatgrid Waveforms & Breakbeat Demo Crate',
  },
  component: DjMixerRoot,
};
