/**
 * src/instruments/groovebox/audio/synthModules/registry.ts
 *
 * Central registry of all Groovebox synth modules ("VSTi" instruments).
 * Any registered module can be loaded onto any of the 8 Groovebox tracks.
 */

import type { SynthEngineId, TrackConfig } from '../../types';
import { ArpOdysseyModule } from './ArpOdysseyModule';
import { BassStation2Module } from './BassStation2Module';
import { Dx7Module } from './Dx7Module';
import { Juno106Module } from './Juno106Module';
import { Jupiter8Module } from './Jupiter8Module';
import { LinnDrumModule } from './LinnDrumModule';
import { MinimoogModule } from './MinimoogModule';
import { Ms2000Module } from './Ms2000Module';
import { Ms20Module } from './Ms20Module';
import { ObXaModule } from './ObXaModule';
import { Prophet5Module } from './Prophet5Module';
import { ProSynthModule } from './ProSynthModule';
import { Sh101Module } from './Sh101Module';
import { Tb303Module } from './Tb303Module';
import { Tr808Module } from './Tr808Module';
import { Tr909Module } from './Tr909Module';
import type { SynthModule } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SYNTH_MODULES: Record<string, SynthModule<any>> = {
  [ProSynthModule.id]: ProSynthModule,
  [Tr808Module.id]: Tr808Module,
  [Tr909Module.id]: Tr909Module,
  [LinnDrumModule.id]: LinnDrumModule,
  [Tb303Module.id]: Tb303Module,
  [Sh101Module.id]: Sh101Module,
  [MinimoogModule.id]: MinimoogModule,
  [BassStation2Module.id]: BassStation2Module,
  [Juno106Module.id]: Juno106Module,
  [Jupiter8Module.id]: Jupiter8Module,
  [Prophet5Module.id]: Prophet5Module,
  [ObXaModule.id]: ObXaModule,
  [Ms20Module.id]: Ms20Module,
  [Ms2000Module.id]: Ms2000Module,
  [ArpOdysseyModule.id]: ArpOdysseyModule,
  [Dx7Module.id]: Dx7Module,
};

export function resolveTrackEngineId(track: TrackConfig | undefined): SynthEngineId {
  const id = track?.engineId;
  if (id && id in SYNTH_MODULES) {
    return id;
  }
  return 'pro-synth';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getSynthModule(engineId?: SynthEngineId): SynthModule<any> {
  if (engineId && engineId in SYNTH_MODULES) {
    return SYNTH_MODULES[engineId];
  }
  return ProSynthModule;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function listSynthModules(): SynthModule<any>[] {
  return Object.values(SYNTH_MODULES);
}
