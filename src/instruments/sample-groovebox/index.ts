import type { InstrumentDefinition } from '../../core/types';
import { SampleGrooveboxRoot } from './SampleGrooveboxRoot';

export const SampleGrooveboxDefinition: InstrumentDefinition = {
  id: 'sample-groovebox',
  name: 'SAMPLER BOX',
  version: 'v1.0',
  badge: {
    accentHex: '#10B981',
    tagline: '8-Track Slicing Sampler, Chop Matrix & Dual-Persona Workstation',
  },
  component: SampleGrooveboxRoot,
};
