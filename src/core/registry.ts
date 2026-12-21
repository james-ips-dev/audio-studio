import type { InstrumentDefinition } from './types';
import { GrooveboxDefinition } from '../instruments/groovebox';
import { SampleGrooveboxDefinition } from '../instruments/sample-groovebox';
import { AudioArrangerDefinition } from '../instruments/audio-arranger';
import { ModulizerDefinition } from '../instruments/modulizer';
import { RileyRackDefinition } from '../instruments/riley-rack';
import { DjMixerDefinition } from '../instruments/dj-mixer';
import { VoiceStudioDefinition } from '../instruments/voice-studio';

export const INSTRUMENT_REGISTRY: InstrumentDefinition[] = [
  GrooveboxDefinition,
  SampleGrooveboxDefinition,
  AudioArrangerDefinition,
  ModulizerDefinition,
  RileyRackDefinition,
  DjMixerDefinition,
  VoiceStudioDefinition,
  // Future instruments plug in here with zero changes to existing instruments:
  // HybridGrooveboxDefinition,
  // KineticFmDefinition,
  // GranularManglerDefinition,
];

export const DEFAULT_INSTRUMENT_ID = 'groovebox';
