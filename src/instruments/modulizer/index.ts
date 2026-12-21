import type { InstrumentDefinition } from '../../core/types';
import { ModulizerRoot } from './ModulizerRoot';

export const ModulizerDefinition: InstrumentDefinition = {
  id: 'modulizer',
  name: 'MODULIZER',
  version: 'v1.0',
  badge: {
    accentHex: '#F59E0B',
    tagline: '8-Track Modular Sequencer, Patchbay & Groovebox Synth Rack',
  },
  component: ModulizerRoot,
};
