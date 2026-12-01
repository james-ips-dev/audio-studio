import type { InstrumentDefinition } from '../../core/types';
import { AudioArrangerRoot } from './AudioArrangerRoot';

export const AudioArrangerDefinition: InstrumentDefinition = {
  id: 'audio-arranger',
  name: 'AUDIO ARRANGER',
  version: 'v1.0',
  badge: {
    accentHex: '#A855F7',
    tagline: 'Multi-Track Timeline DAW, Non-Destructive Clip Editor & Stem Studio',
  },
  component: AudioArrangerRoot,
};
