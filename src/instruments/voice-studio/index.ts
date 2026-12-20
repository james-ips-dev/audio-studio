import type { InstrumentDefinition } from '../../core/types';
import { VoiceStudioRoot } from './VoiceStudioRoot';

export const VoiceStudioDefinition: InstrumentDefinition = {
  id: 'voice-studio',
  name: 'VOICE 3D STUDIO',
  version: 'v1.0',
  badge: {
    accentHex: '#84CC16',
    tagline: 'AI Voice & Hum Live-Coding Groovebox + Audio-Reactive 3D Stage',
  },
  component: VoiceStudioRoot,
};
