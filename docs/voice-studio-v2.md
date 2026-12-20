# Voice-Controlled 3D Live Music Studio (`voice-studio`) — v2.0 Upgrade Blueprint

**Branch:** `feat/voice-studio-v2`  
**Goal:** Upgrade **VOICE 3D STUDIO** from v1.0's fixed synth presets to a full AI-steerable **hardware synth, arpeggiator, FX, and Gemini TTS vocal-chop** live-coding studio by reusing **GROOVEBOX**'s pure Web Audio DSP modules—while preserving **Hard Product Isolation** (own `AudioContext`, own transport clock, own IndexedDB, zero breaking changes to Groovebox).

---

## 1. Core Design Goals
1. **Reuse All 16 Groovebox Synth & Drum Engines** via a clean import/adapter layer (zero duplicate oscillator/filter math).
2. **Reuse Groovebox Arpeggiator & Insert/Master FX** (Filter, Drive/Bitcrusher, Phaser, Flanger, Tape Echo, Ping-Pong Delay, Reverb, Limiter) with cached `WaveShaper` curves and bypass when wet = 0.
3. **Custom AI-Designed Synth Parameters:** Allow Gemini to dial raw sound-design params (oscillator waveform, detune, FM ratio, cutoff, resonance, ADSR, drive, etc.) instead of only selecting static preset names.
4. **Gemini TTS Vocal Chops & Spoken Drops:** Generate short spoken/vocal phrases via the user's BYOK key (`gemini-3.8-flash-tts` / `gemini-3.8-flash-lite-tts`), decode into Web Audio `AudioBuffer`s, cache them locally, and trigger/slice them on the 16-step grid.
5. **Bar-Quantized Transitions:** Every engine swap, parameter morph, arp change, FX change, and vocal chop placement still lands cleanly on `step === 0` with `setTargetAtTime` smoothing to prevent clicks.

---

## 2. Hard Product Isolation Rules
- **Own `AudioContext`:** Created via `audioGuard.createIsolatedAudioContext('voice-studio')`.
- **Zero Runtime Coupling:** Do not share transport clocks, React state, or `IDBDatabase` instances with `groovebox`.
- **Zero Breaking Changes to Groovebox:** Import pure TypeScript DSP functions/modules from `src/instruments/groovebox/audio/synthModules/*` (only extract shared helpers into `src/shared-audio/` if a module has an unintended Groovebox state coupling).
- **Zero Secrets in Repo or Exports:** Gemini TTS calls use the existing BYOK key from `localStorage` (`studio_suite_gemini_api_key`). Exported `.json` scene files never contain API keys.

---

## 3. Feature Scope

### 3.1 Groovebox `synthModules` Integration
All 16 existing hardware-style modules available to both manual UI and Gemini patches:
- **Drums:** `Tr808Module`, `Tr909Module`, `LinnDrumModule`
- **Bass / Mono / Acid:** `Tb303Module`, `MinimoogModule`, `Sh101Module`, `BassStation2Module`, `ArpOdysseyModule`, `Ms20Module`
- **Poly / Chords / FM:** `Juno106Module`, `Jupiter8Module`, `Prophet5Module`, `ObXaModule`, `Dx7Module`, `Ms2000Module`, `ProSynthModule`

### 3.2 Arpeggiator Engine
Add an `arp` section to `SongState` (applied on the lead or chord track):
- `enabled`: boolean
- `mode`: `'up' | 'down' | 'upDown' | 'random'`
- `rate`: `'8n' | '16n' | '32n'`
- `octaves`: `1 | 2 | 3`
- `gate`: `0.1..1.0`

### 3.3 Full Insert & Master FX Rack
Expand `soundDesign` / `fx` in `SongState` (bypassed when amount ≈ 0 for low CPU on laptops/tablets):
- **Multimode Filter:** cutoff (`180–14000 Hz`), resonance (`0.5–12 Q`)
- **Drive / Bitcrusher:** cached `WaveShaperNode` curves, bypassed when off
- **Modulation FX:** Phaser wet/rate, Flanger wet/rate
- **Time-Based FX:** Tempo-synced Tape Echo / Ping-Pong Delay, Stereo Convolver Reverb
- **Master Bus:** Safety Limiter (`DynamicsCompressorNode`) → `AnalyserNode` (512 FFT for 3D Stage)

### 3.4 Custom AI Synth Parameters
Extend `SongPatch` so Gemini can modify:
- `engineId` per track (e.g., `drums: 'tr909'`, `bassline: 'tb303'`, `chords: 'juno106'`, `melody: 'dx7'`)
- Per-track `params` (cutoff, resonance, envMod, decay, attack, release, detune, drive, fmIndex) clamped safely via `zod`.

### 3.5 Gemini TTS Vocal Chops
Add a dedicated **Vocals / Chops** track (`vocals`):
- User or Gemini specifies a short phrase (e.g., *"Let's go!"*, *"Midnight frequency"*, *"Drop the bass"*) + optional voice style/name.
- App calls Gemini TTS (`gemini-3.8-flash-lite-tts` / `gemini-3.8-flash-tts`) via `@google/genai` using the user's BYOK key.
- Decodes returned audio bytes into an `AudioBuffer`, stores it in an in-memory map (with optional IndexedDB blob cache in `suite_voice-studio_db`), and triggers it on 16-step `steps: number[]` with pitch/filter/reverb send.
- Cleanly revoked/cleared on `suspendAndCleanup()`.

---

## 4. Planned Module Additions (`src/instruments/voice-studio/`)

```text
src/instruments/voice-studio/
├── audio/
│   ├── grooveboxAdapter.ts   # Thin bridge calling src/instruments/groovebox/audio/synthModules/*
│   ├── fxRack.ts             # Bypassable Filter, cached Drive/Crush, Phaser, Flanger, Delay, Reverb
│   ├── arpeggiator.ts        # Step-synced arp note generator (up/down/upDown/random, octaves, gate)
│   └── ttsVocalEngine.ts     # Gemini TTS fetch, AudioBuffer decode/cache, & 16-step chop trigger
├── ai/
│   ├── patchSchema.ts        # Extended Zod + Gemini responseSchema (engines, params, arp, fx, vocal cue)
│   └── geminiClient.ts       # Updated system instruction listing all 16 engines, arp, FX, and TTS cues
└── components/
    └── TrackMuteMixerBar.tsx # Engine selector badge, Arp toggle, Vocal chop trigger strip & FX macro controls
```

---

## 5. Phased Implementation Plan
1. **Phase 2A — Groovebox `synthModules` Adapter & Engine Selection** *(Recommended model: Gemini Carbon High)*
   - Inspect `synthModules/registry.ts` and `types.ts`, create `grooveboxAdapter.ts`, replace v1.0 voice calls cleanly, and verify all 16 engines play with zero clipping.
2. **Phase 2B — Arpeggiator & Bypassable FX Rack** *(Recommended model: Gemini Carbon High)*
   - Add `arpeggiator.ts` and `fxRack.ts` (cached `WaveShaper` curves, bypassed wet=0 branches) and wire into `VoiceStudioAudioEngine.ts`.
3. **Phase 2C — Gemini TTS Vocal Chops** *(Recommended model: Gemini Carbon High)*
   - Build `ttsVocalEngine.ts`, decode/cache generated `AudioBuffer`s, and add the 5th **VOCALS** track strip.
4. **Phase 2D — AI Schema, UI Polish & Verification** *(Recommended model: Gemini Helium Low)*
   - Update `patchSchema.ts`, `geminiClient.ts`, `TrackMuteMixerBar.tsx`, and EN/JA translations; verify `npm run lint` and `npm run build` pass with 0 warnings / 0 errors.

---

## 6. Verification Checklist
- [x] Default runtime AI model set to ultra-low-latency `gemini-3.5-flash-lite` (`thinkingLevel: 'minimal'`), with automatic `503` demand-spike retry/fallback.
- [x] All 16 Groovebox synth/drum engines trigger cleanly inside `VOICE 3D STUDIO` with zero changes to `GROOVEBOX`.
- [x] Switching away from `VOICE 3D STUDIO` fades out over 20ms, closes its `AudioContext`, clears TTS `AudioBuffer`s, and leaves zero zombie audio.
- [x] Disabled FX (Drive, Phaser, Flanger, Delay, Reverb) are bypassed with no idle DSP cost.
- [x] Arpeggiator stays locked to the 200ms lookahead clock and BPM changes.
- [x] Gemini TTS vocal chops generate using BYOK key, trigger on beat, and never leak the API key into `.json` exports.
- [x] `npm run lint` (`oxlint`) and `npm run build` (`tsc -b && vite build`) pass with zero warnings / zero errors.
