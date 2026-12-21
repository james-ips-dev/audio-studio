# MODULIZER — Technical & Product Specification

> **Branch:** `modulizer`  
> **Instrument ID:** `modulizer`  
> **Display Name:** `MODULIZER`  
> **Version:** `v1.0`  
> **Goal:** Replace `aether8` with a clean, Moog / Eurorack-style 8-track modular workstation that **reuses Groovebox's 16 synth & drum modules read-only** without modifying any other instrument in the suite.

---

## 1. Non-Breaking Isolation Rules

To guarantee zero regressions in `groovebox`, `sample-groovebox`, `audio-arranger`, `riley-rack`, `dj-mixer`, or `voice-studio`:

1. **Zero edits to existing instruments:** `src/instruments/groovebox/` is imported strictly **read-only** (`SYNTH_MODULES`, `SYNTH_MODULE_PANELS`, `MODULE_PRESETS`, `mutateModuleParams`, and types).
2. **Minimal shared touchpoints:** Outside `src/instruments/modulizer/`, only **two** files are modified:
   - `src/core/registry.ts` — remove `Aether8Definition`, add `ModulizerDefinition`.
   - `src/index.css` — replace `.inst-aether8` selectors with `.inst-modulizer` (lines 251, 364, 371).
3. **Strict storage isolation:** Uses `createInstrumentStorage(storageNamespace, 'modulizer', 'v1.0')` → dedicated IndexedDB `suite_modulizer_db`. Never touches `suite_groovebox_db` or `suite_aether8_db`.
4. **Full lifecycle compliance:** Implements `InstrumentHandle` (`suspendAndCleanup`, `isAudioActive`, `panic`) so switching instruments atomically stops clocks, clears `rAF` loops, removes listeners, ramps master gain to 0, and closes the `AudioContext`.
5. **Phase-gated builds:** Run TypeScript check and Vite build (`npm run build`) after every implementation phase.

---

## 2. Core Feature Scope

### 2.1 Simple 8-Track Sequencer (1–4 Bars)
- **8 tracks**, each acting as an independent Eurorack voice/skiff slot.
- **Pattern length:** Switchable `1 | 2 | 3 | 4` bars (16, 32, 48, or 64 steps at 16th-note resolution).
- **Per-track lanes:** Every step stores:
  - `active: boolean` (Gate on/off)
  - `gate: number` (`0.05`–`4.0` steps; controls note length / tie feel)
  - `pitch: number` (MIDI note `0`–`127`; acts as note pitch for synths or tune offset for drums when `keyTrack` is on)
  - `velocity: number` (`0.01`–`1.0`)
- **Editing helpers:**
  - View bar selector: `Bar 1 | Bar 2 | Bar 3 | Bar 4`
  - **`Copy Bar >`**: Copies the currently viewed 16-step bar slice into the next bar (wrapping or clamping cleanly; option to copy active track or all 8 tracks).
  - **`Copy Pattern`**: Duplicates the entire pattern (all 8 tracks + bar count) into any target slot in `A1`–`D4`.
  - Per-track `Mute`, `Solo`, `Audition`, and `Clear Track` / `Clear Bar`.

### 2.2 Pattern Bank (`A1–D4`), Live Matrix & Song Arranger
- **16-slot Pattern Bank:** 4 banks × 4 slots (`A1..A4`, `B1..B4`, `C1..C4`, `D1..D4`).
- **Live Matrix (Clip Launcher):**
  - Grid showing `A1–D4` pattern slots with play/queued visual state.
  - Launch quantization: `Immediate | 1 Beat | 1 Bar | 2 Bars`.
  - Optional per-track pattern launch mode or global pattern switch.
- **Song Arranger:**
  - Ordered timeline of `SongBlock` entries: `{ id, patternId, repeats, mutedTracks[] }`.
  - Supports add, duplicate, reorder, remove, repeat count, and `PATTERN | SONG` playback mode toggle.
  - Loop entire song or play through once.

### 2.3 All 16 Groovebox Synth & Drum Modules (Read-Only Reuse)
All modules registered in `src/instruments/groovebox/audio/synthModules/registry.ts` are loadable onto **any** of the 8 tracks:

- **Drum Machines (3):**
  - `tr-808` (11 voices: `bd`, `sd`, `lt`, `mt`, `ht`, `rs`, `cp`, `cb`, `cy`, `oh`, `ch`)
  - `tr-909` (11 voices: `bd`, `sd`, `lt`, `mt`, `ht`, `rs`, `cp`, `ch`, `oh`, `cr`, `rd`)
  - `linndrum` (12 voices: `bd`, `sd`, `sidestick`, `cp`, `lt`, `mt`, `ht`, `tamb`, `cabasa`, `cb`, `ch`, `oh`)
- **Synthesizers (13):**
  - `pro-synth`, `tb-303`, `sh-101`, `minimoog-d`, `bass-station-2`, `juno-106`, `jupiter-8`, `prophet-5`, `oberheim-obxa`, `korg-ms20`, `korg-ms2000`, `arp-odyssey`, `yamaha-dx7`

#### How Drums Work
- **One drum voice per track** (default recommended workflow).
- `Tr808Params`, `Tr909Params`, and `LinnDrumParams` already have a built-in `voice` selector and `keyTrack` boolean.
- Default 8-track template suggestion (user can freely swap any slot):
  - `T1`: TR-808 `bd` (Kick)
  - `T2`: TR-808 `sd` (Snare)
  - `T3`: TR-909 `ch` (Closed Hat)
  - `T4`: TR-909 `oh` (Open Hat)
  - `T5`: TB-303 (Acid Bass)
  - `T6`: Minimoog D (Sub / Lead)
  - `T7`: Juno-106 (Chords / Pad)
  - `T8`: Korg MS-20 (Modular FX / Texture)
- Benefits: matches the 1-lane sequencer cleanly, simultaneous hits work naturally, and every drum voice gets its own mixer fader, pan, EQ, insert FX, and sends. The `pitch` lane tunes the drum voice when `keyTrack` is enabled.

#### Read-Only Panel Adapter (`grooveboxAdapter.ts`)
- Existing `SYNTH_MODULE_PANELS` expect `SynthModulePanelProps` (`project`, `track`, `engine`, `params`, callbacks).
- Across all 15 panel `.tsx` files, the only engine call made is `engine.triggerLiveNote(track.index, midi, 0.98, 0.26)`.
- `grooveboxAdapter.ts` constructs a lightweight read-only shim `{ project, track, engine: { triggerLiveNote } }` so all 15 hardware-cloned UI panels render and work out of the box without editing a single line of Groovebox.
- For `pro-synth` (which has no entry in `SYNTH_MODULE_PANELS`), provide a compact built-in modular voice panel inside `modulizer`.

### 2.4 Modular Patchbay & Mod Matrix (Moog / Eurorack Style)
Instead of a hidden spreadsheet, modulation combines a **Groovebox-compatible slot list** with an **interactive Eurorack SVG patchbay**.

- **Modulation / CV Sources:**
  - Global/Rack CV: `lfo1`, `lfo2` (sine, triangle, saw, square, S&H; free Hz or tempo-synced), `clockDiv` (`/2`, `/4`, `/8`, `/16`), `randomSH` (stepped Sample & Hold), `macro1`, `macro2`
  - Per-track CV: `velocity`, `pitchCV` (keyTrack / step pitch), `gateEnv` (AD envelope per trigger), `stepSeqCV` (uses a track's pitch/velocity lane as a CV modulator for another track!)
- **Patchable Destinations (per track or global):**
  - Voice trigger overrides (applied via `SynthVoiceContext.overrides`): `cutoff`, `resonance`, `fmDepth`, `ampDecay`, `pitchOffset`
  - Continuous Web Audio `AudioParam` targets (applied on `TrackChannelGraph`): `channelFilterCutoff`, `channelFilterRes`, `pan`, `volume`, `reverbSend`, `delaySend`, `insertParam`
- **Patch Cables (`PatchCable`):**
  ```ts
  interface PatchCable {
    id: string;
    enabled: boolean;
    source: ModSourceId;
    sourceTrack?: number;     // Required for per-track CV sources
    destination: ModDestId;
    targetTrack: number;      // 0..7
    depth: number;            // Attenuverter: -1.0 to +1.0
    curve: 'linear' | 'exponential' | 's-curve' | 'stepped';
    color: string;
  }
  ```
- **UI Experience:**
  - Click a **source jack** → click a **destination jack** to plug in a curved catenary SVG patch cable (click cable or right-click jack to unplug).
  - Each active patch exposes a compact **attenuverter knob (`-100%..+100%`)** and curve toggle.
  - Companion **Mod Matrix Table** toggle mirrors the exact same `PatchCable[]` list for fast editing and precise depth values.
- **Scope & Honesty Note:** Modulation runs at **control rate / per-step trigger** (via `SynthVoiceContext.overrides` + Web Audio `AudioParam` ramps). Arbitrary cross-track audio-rate FM between opaque pre-built synth modules is intentionally out of scope for v1 to keep CPU low and audio rock-solid.

### 2.5 8-Channel Mixer, Per-Channel Insert FX & Master Bus
Each of the 8 tracks owns a dedicated `TrackChannelGraph` fed directly by `voiceCtx.destination`:

```text
SynthModule.triggerVoice()
  -> inputGain
  -> preFilter (optional continuous CV-modulatable multimode filter)
  -> insertFxChain (per-channel selectable inserts)
  -> channelEq (Low / Mid / High)
  -> channelGain (fader + mute/solo)
  -> stereoPanner (CV-modulatable)
  -> masterBus
  -> [parallel sends] reverbSendGain -> Global Reverb Return -> masterBus
  -> [parallel sends] delaySendGain  -> Global Dub Delay Return -> masterBus
```

- **Per-Channel Insert FX (selectable slots per track):**
  - `drive` (warm analog saturation)
  - `eq4` / 3-band EQ
  - `bitcrusher`
  - `chorusTape`
  - `phaser` / `flanger`
  - `multimodeFilter` (LP/BP/HP — CV-patchable)
  - `tapeEcho` / `pingPongDelay`
  - `sidechainComp` (optional ducking from any track, e.g., T1 Kick)
- **Master Bus:**
  - Master Low/High filter, Bus Compressor, Soft Limiter (`-0.3 dBFS` ceiling), Master Volume, and live Output Oscilloscope / Peak Meters.
- **Per-channel controls:** Volume fader, Pan, Mute, Solo, Reverb Send, Delay Send, Peak Meter, Insert FX toggle/bypass.

---

## 3. Proposed Directory Structure

```text
src/instruments/modulizer/
├── index.ts                      # ModulizerDefinition (InstrumentDefinition)
├── types.ts                      # Complete TypeScript data schema
├── modulizer.css                 # Scoped styles (.inst-modulizer, patchbay jacks)
├── ModulizerRoot.tsx             # Root shell, lifecycle handle, storage & autosave
├── audio/
│   ├── ModulizerAudioEngine.ts   # AudioContext, 8 TrackChannelGraphs, sends, master
│   ├── ModularScheduler.ts       # Lookahead step scheduler (1–4 bars, swing, song mode)
│   ├── ModulationEngine.ts       # Control-rate CV sources & patch cable evaluator
│   ├── grooveboxAdapter.ts       # Read-only bridge to Groovebox SYNTH_MODULES & panels
│   └── insertFx.ts               # Per-channel insert FX node builders
├── presets/
│   └── factoryPatches.ts         # Default modular rigs & starter patterns (A1–D4)
└── components/
    ├── TopBar.tsx                # Transport, BPM, Swing, Mode (PAT/SONG), Save/Load, Panic
    ├── SequencerView.tsx         # 8-track 1–4 bar grid + Gate / Pitch / Velocity lanes
    ├── SynthRackView.tsx         # Track selector + Groovebox module picker + adapter panel
    ├── PatchbayView.tsx          # Eurorack SVG cable patchbay + Mod Matrix list toggle
    ├── MatrixSongView.tsx        # A1–D4 Live Matrix + Song Arranger timeline
    ├── MixerFxView.tsx           # 8-channel mixer, sends, per-channel insert FX & master
    └── ProSynthCompactPanel.tsx  # Lightweight built-in panel for pro-synth engine
```

---

## 4. Phased Build & Verification Plan

| Phase | Deliverables | Verification |
| :--- | :--- | :--- |
| **Phase 1: Clean Swap & Scaffold** | Delete `src/instruments/aether8/`. Update `src/core/registry.ts` and `src/index.css`. Create empty `src/instruments/modulizer/` implementing `InstrumentDefinition` + `InstrumentHandle` + isolated storage. | `npm run build` passes cleanly; all other 6 instruments load untouched. |
| **Phase 2: Audio Engine & 8-Track Sequencer** | Build `types.ts`, `ModulizerAudioEngine.ts`, `ModularScheduler.ts`, `grooveboxAdapter.ts`. Build `TopBar.tsx` and `SequencerView.tsx` (1–4 bars, gate/pitch/velocity, `Copy Bar >`, `Copy Pattern`). Wire all 16 `SYNTH_MODULES` (1 drum voice per track). | `npm run build`; play audio, switch engines per track, copy bars & patterns. |
| **Phase 3: Synth Rack, Mixer & Per-Channel FX** | Build `SynthRackView.tsx` (reusing all 15 `SYNTH_MODULE_PANELS` + `ProSynthCompactPanel.tsx`), `insertFx.ts`, and `MixerFxView.tsx` (8 faders, pan, mute/solo, reverb/delay sends, inserts, master). | `npm run build`; verify panel edits, live audition, inserts, and send returns. |
| **Phase 4: Modular Patchbay & Mod Matrix** | Build `ModulationEngine.ts` and `PatchbayView.tsx` with interactive SVG patch cables, attenuverters, CV sources (LFOs, S&H, clock div, gate env, velocity, step CV), and matrix table toggle. | `npm run build`; patch cables modulate cutoff/pan/pitch/FX in real time; panic/unmount cleans all nodes. |
| **Phase 5: Pattern Bank (`A1–D4`), Live Matrix & Song Arranger** | Build `MatrixSongView.tsx` (quantized clip launching, `Copy Pattern`, ordered song timeline) and starter `factoryPatches.ts`. Verify JSON export/import with `instrumentId: 'modulizer'`. | `npm run build`; full end-to-end test including switching to/from Groovebox & saving/reloading patches. |

---

## 5. Open Design Defaults (Confirm Before Building)

These sensible defaults are assumed unless you'd like to adjust them:
- **Layout:** Top transport bar + 4 clean view tabs (`SEQ`, `RACK`, `PATCH`, `MIX`, plus `MATRIX / SONG` — or 5 compact tabs) so every view has full breathing room without cramped panels.
- **Default swing:** `0%–75%` global swing on the scheduler.
- **Patch cable colors:** Auto-cycled Eurorack colors (Amber, Cyan, Rose, Emerald, Violet, Sky) per cable.
- **Old `aether8` data:** Not migrated (new `suite_modulizer_db` namespace).
