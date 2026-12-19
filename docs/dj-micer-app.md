# Standalone DJ Mixer Module — Technical Specification (v1 & Roadmap)

## 1. Overview & Constraints
- **Stack:** React, Vite, TypeScript.
- **Isolation:** Completely standalone feature module (`src/modules/dj-mixer/`) with its own `AudioContext` instance, state management, and UI. It does **not** share a clock or audio routing with the existing groovebox, sampler/sequencer, or arranger.
- **Target Platforms:** Desktop and mobile browsers (iOS Safari, Android Chrome).
- **Audio Sources:** Local audio files (`.mp3`, `.wav`, `.m4a`, `.flac`) selected via file picker or desktop drag-and-drop.
- **Modes:** Two UI modes (**Beginner** and **Pro**) sitting on top of the exact same audio engine instance. Toggling modes must not interrupt playback or reset cue points.

---

## 2. Recommended Module Structure

```text
src/modules/dj-mixer/
├── audio/
│   ├── DeckEngine.ts          # Per-deck Web Audio graph (Source -> Trim -> EQ -> Filter -> Fader)
│   ├── MixerEngine.ts         # Owns AudioContext, Deck A/B, crossfader, master/cue buses, limiter
│   ├── bpmDetector.ts         # Async client-side BPM analysis wrapper
│   └── waveformUtils.ts       # Downsamples AudioBuffer into peak arrays for fast <canvas> rendering
├── components/
│   ├── Platter.tsx            # Rotating disk (CSS transform/canvas + Pointer Events for touch/drag)
│   ├── Waveform.tsx           # Overview & stacked scrolling playhead/beatgrid canvas
│   ├── Crossfader.tsx         # Equal-power curve fader with smooth touch handling
│   ├── Crate.tsx              # Batch-imported track queue with Load A / Load B controls
│   ├── BeginnerView.tsx       # Simplified UI: Play/Sync, platters, crossfader, 1 filter knob
│   └── ProView.tsx            # Full UI: 3-band kill EQ, trim, VU meters, hot cues, pitch fader, loops
├── hooks/
│   └── useDjMixer.ts          # Bridges MixerEngine refs/callbacks to React state
├── types/
│   └── djMixer.ts             # Track metadata, deck state, and mode types
└── DjMixerModule.tsx          # Entry point with Beginner / Pro mode toggle
