import type { InstrumentDefinition } from '../../core/types';
import { VoiceStudioRoot } from './VoiceStudioRoot';

export const VoiceStudioDefinition: InstrumentDefinition = {
  id: 'voice-studio',
  name: 'VOICE 3D STUDIO',
  version: 'v2.0',
  badge: {
    accentHex: '#84CC16',
    tagline:
      '16 Hardware Synths, Arp, FX, Gemini TTS Vocal Chops & Audio-Reactive 3D Stage',
  },
  component: VoiceStudioRoot,
};
