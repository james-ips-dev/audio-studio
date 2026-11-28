/**
 * src/instruments/groovebox/components/synthModules/panelRegistry.ts
 *
 * Maps non-ProSynth SynthEngineIds to their dedicated hardware-cloned React
 * parameter panel components.
 */

import React from 'react';
import type {
  SynthModulePanelComponent,
  SynthModulePanelProps,
} from '../../audio/synthModules/types';
import type { SynthEngineId } from '../../types';
import { ArpOdysseyPanel } from './ArpOdysseyPanel';
import { BassStation2Panel } from './BassStation2Panel';
import { Dx7Panel } from './Dx7Panel';
import { Juno106Panel } from './Juno106Panel';
import { Jupiter8Panel } from './Jupiter8Panel';
import { LinnDrumPanel } from './LinnDrumPanel';
import { MinimoogPanel } from './MinimoogPanel';
import { Ms2000Panel } from './Ms2000Panel';
import { Ms20Panel } from './Ms20Panel';
import { ObXaPanel } from './ObXaPanel';
import { Prophet5Panel } from './Prophet5Panel';
import { Sh101Panel } from './Sh101Panel';
import { Tb303Panel } from './Tb303Panel';
import { Tr808Panel } from './Tr808Panel';
import { Tr909Panel } from './Tr909Panel';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SYNTH_MODULE_PANELS: Record<string, SynthModulePanelComponent<any>> = {
  'tr-808': Tr808Panel,
  'tr-909': Tr909Panel,
  'linndrum': LinnDrumPanel,
  'tb-303': Tb303Panel,
  'sh-101': Sh101Panel,
  'minimoog-d': MinimoogPanel,
  'bass-station-2': BassStation2Panel,
  'juno-106': Juno106Panel,
  'jupiter-8': Jupiter8Panel,
  'prophet-5': Prophet5Panel,
  'oberheim-obxa': ObXaPanel,
  'korg-ms20': Ms20Panel,
  'korg-ms2000': Ms2000Panel,
  'arp-odyssey': ArpOdysseyPanel,
  'yamaha-dx7': Dx7Panel,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function renderSynthModulePanel(
  engineId: SynthEngineId,
  props: SynthModulePanelProps<any>
): React.ReactNode {
  const Panel = SYNTH_MODULE_PANELS[engineId];
  if (!Panel) {
    return null;
  }
  return React.createElement(Panel, props);
}
