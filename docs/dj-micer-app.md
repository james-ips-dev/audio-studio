# DJ Mixer Instrument (`dj-mixer`) — Technical Specification (v1.0 & Roadmap)

## 1. Overview, Isolation & Host Integration
- **Stack:** React 19, Vite 8, TypeScript, Tailwind CSS v4 (zero new npm dependencies).
- **Location:** `src/instruments/dj-mixer/` (follows the repo's `src/instruments/*` plugin convention).
- **Registry Entry:** Register `DjMixerDefinition` in `src/core/registry.ts` with zero changes to existing instruments:
  - `id`: `'dj-mixer'`
  - `name`: `'DJ MIXER'`
  - `version`: `'v1.0'`
  - `badge.accentHex`: `'#06B6D4'` (Cyan — distinct from Rose `#F43F5E`, Emerald `#10B981`, Purple `#A855F7`, Sky `#38BDF8`, Amber `#F59E0B`)
  - Deck accent colors: **Deck A = Cyan (`#22D3EE`)**, **Deck B = Orange (`#FB923C`)**.
- **Hard Product Isolation:**
  - Root component (`DjMixerRoot.tsx`) accepts `InstrumentComponentProps` (`registerHandle`, `storageNamespace`) from `src/core/types.ts`.
  - Owns its own standalone `AudioContext`, created/tracked via `audioGuard.createIsolatedAudioContext('dj-mixer')` in `src/core/audioGuard.ts` (enforces single active context, mobile `'playback'` vs desktop `'interactive'` `latencyHint`, first-interaction unlock on iOS Safari / ChromeOS, and live telemetry in the Host Settings `MENU`).
  - Registers an `InstrumentHandle` (`suspendAndCleanup`, `isAudioActive`, `panic`) so switching instruments executes the Host Shell's 5-step atomic teardown (20ms exponential gain fade → close `AudioContext` → cancel `requestAnimationFrame` loops/timers/workers → remove listeners → revoke Blob Object URLs).
  - Shares no transport clock or audio routing with Groovebox, Sampler Box, Audio Arranger, AETHER-8, or RileyRack 800.
- **Target Platforms & Viewport:**
  - Desktop and mobile browsers (iOS Safari, Android Chrome).
  - Mounted inside `flex-1 min-h-0 w-full overflow-hidden` below the 36px (`h-9`) Host Shell bar; all scrolling happens inside the module.
- **Theme, i18n & Host Parity:**
  - Supports all 4 Host Shell themes (`dark`, `soft-dark`, `soft-light`, `light`) via `data-theme` rules in `dj-mixer.css` (and scoped `.inst-djmixer` background rules compatible with `src/index.css`). Keep waveform/platter `<canvas>` elements dark for crisp visibility across all themes.
  - Supports **EN / JA** localization via `useTranslation()` (`src/core/useTranslation.ts`).
  - Compatible with global `useGlobalRangePrecision` (mouse wheel & `Shift+drag` fine control on `<input type="range">`). Avoid letting range-slider assumptions interfere with custom canvas/pointer controls.
- **Persistence:**
  - Uses `createSampleInstrumentStorage` (`src/core/sampleStorage.ts`) scoped to `suite_dj-mixer_db` (IndexedDB) to persist:
    - User-imported audio blobs (deduplicated by content hash)
    - Track metadata (title, duration, BPM, beat offset, 4 hot cues, saved loop, crate order)
    - Debounced autosaved UI preferences (Beginner/Pro mode, crossfader curve, split-mono toggle, key-lock defaults, pitch range)

---

## 2. Audio Engine Architecture (Hybrid Streaming + Background Analysis)

Designed specifically to handle real **3–8 minute MP3s** reliably on desktop and mobile (especially iOS Safari) without exhausting memory.

### Playback Path
- **One persistent `HTMLAudioElement` per deck**, connected via `audioCtx.createMediaElementSource(audioEl)` (created **once** per deck; swap `audioEl.src` with Blob Object URLs when loading new tracks).
- **Key-Lock:** Uses native `audioEl.preservesPitch` (toggleable per deck between Vinyl pitch-shift and Key-Lock).
- **Per-Deck Web Audio Signal Chain:**
  `MediaElementSource → Trim Gain → 3-Band Kill EQ (Low shelf ~250 Hz, Mid peaking ~1.1 kHz, High shelf ~4 kHz + kill gates) → Bipolar Filter (center bypass: LPF ← 0 → HPF) → Channel Fader → [Cue Tap + Crossfader]`
- **Crossfader & Master Bus:**
  - Equal-power curve by default (`cos` / `sin`), plus optional smooth/cut curve selector in Pro view.
  - `Crossfader Sum → Master Gain → DynamicsCompressorNode (safety limiter) → AnalyserNode (Master VU) → Output Routing`
  - Per-deck pre/post-fader `AnalyserNode` for channel VU meters (only polled while active/visible to avoid idle main-thread work).

### Headphone / Cue Bus (iOS-Safe Two-Layer Design)
1. **Default — Stereo Out + Cue/Master Blend:**
   - Per-deck `CUE` toggle and a `CUE ↔ MASTER` mix knob so tracks can be previewed before raising the channel fader or moving the crossfader, even on laptop speakers or regular headphones.
2. **Pro Toggle — Split-Mono Output (`L = Master`, `R = Cue`):**
   - Sums Master bus to **Left** and Cue bus to **Right** through a `ChannelMergerNode` for use with standard TRS/TRRS DJ splitter cables. Works in every browser including iOS Safari (no `setSinkId()` required).
3. *Future roadmap:* Optional `setSinkId()` dual-device routing on supported desktop browsers.

### Background Waveform & BPM Analysis
- On import/load, temporarily decode the track into an `AudioBuffer` to extract:
  - Downsampled peak array (e.g., overview + high-resolution scrolling waveform bins)
  - BPM and first-beat offset estimate (async, off the main thread via Web Worker or chunked yielding so playback never glitches)
- **Discard the full `AudioBuffer` immediately after analysis** to keep RAM low on mobile.

### Sync, Loops, Hot Cues & Platter Control
- **Sync:** Matches the deck's `playbackRate` to the other deck's effective BPM (`baseBpm * otherRate`), with optional beat-phase nudge to the nearest beatgrid marker.
- **Hot Cues (4 per deck):** Set / jump / clear timestamps against `audioEl.currentTime`.
- **Beat Loops:** `1`, `2`, `4`, `8` beat loops (+ Exit) synced to the deck's detected/manual BPM using tight rAF/scheduler wrap-around on `audioEl.currentTime`.
- **Platter Interaction:** Pointer Events (touch & mouse drag) perform smooth tempo nudge while playing and seek-scrubbing when paused or dragged significantly. *(Trade-off of streaming `<audio>`: forward-only audio, no true negative-rate backward vinyl scratch in v1.0.)*

---

## 3. Audio Sources & Built-In Breakbeat / Electro Demo Crate
- **User Imports:** `.mp3`, `.wav`, `.m4a`, `.flac` via file picker or desktop drag-and-drop (batch crate import).
- **Built-In Synthesized Demo Loops (6 stereo tracks, 8–16 bars each):**
  - Rendered client-side on demand via `OfflineAudioContext` into WAV Blobs and fed through the **exact same crate/loader pipeline** as user MP3s (zero repo bloat, no copyright risk, instant GitHub Pages support).
  - Diverse BPMs so Pitch, Sync, Beatgrid, EQ, Filter, and Loops can be tested immediately:
    1. *Deep Break* — 122 BPM
    2. *Miami Bass Electro* — 126 BPM
    3. *Classic Electro Break* — 128 BPM
    4. *Acid Breakbeat* — 130 BPM
    5. *Broken Techno* — 134 BPM
    6. *Electro Roller* — 138 BPM
- *Optional future static tracks:* Any bundled static test files under `public/dj-test-tracks/` must be fetched with `${import.meta.env.BASE_URL}` to stay compatible with `vite.config.ts` (`base: '/audio-studio/'`).

---

## 4. Dual UI Modes (Beginner & Pro)
Both modes render on top of the **exact same live `MixerEngine` instance and `useDjMixer` state**. Toggling Beginner ⇄ Pro must **not** interrupt playback, break sync, or reset cue points/loops.

- **Beginner View:**
  - Dual rotating platters (Deck A Cyan / Deck B Orange)
  - Play / Pause, Cue, Sync
  - Overview + stacked scrolling beatgrid waveforms
  - Single bipolar Filter knob per deck (LPF ← center → HPF)
  - Equal-power crossfader
  - Crate drawer/panel with batch import and `Load A` / `Load B`
- **Pro View:**
  - Everything in Beginner View, plus:
    - Trim / Gain knob
    - 3-band Kill EQ (Low / Mid / High) with kill switches
    - Vertical channel faders & live `<canvas>` VU meters (per-deck + master)
    - Pitch / tempo fader (`±8%` / `±16%`) with **Key-Lock** toggle and BPM nudge (`-` / `+`)
    - 4 Hot Cue pads per deck
    - Beat Loop controls (`1`, `2`, `4`, `8`, `Exit`)
    - Headphone `CUE` buttons, `CUE ↔ MASTER` blend knob, and **Split-Mono (`L=M / R=C`)** toggle
    - Crossfader curve selector (Smooth / Sharp Cut)

---

## 5. Module Structure

```text
src/instruments/dj-mixer/
├── audio/
│   ├── DeckEngine.ts          # Persistent <audio> -> MediaElementSource -> Trim -> Kill EQ -> Filter -> Fader -> Cue
│   ├── MixerEngine.ts         # Owns audioGuard context, Deck A/B, crossfader, cue/split-mono bus, master limiter, teardown
│   ├── bpmDetector.ts         # Async / chunked client-side BPM & beat-offset analyzer
│   ├── demoLoopsGenerator.ts  # OfflineAudioContext renderer for 6 stereo breakbeat/electro WAV demo loops
│   └── waveformUtils.ts       # Temporary decode -> downsampled peak arrays (releases AudioBuffer immediately)
├── components/
│   ├── Platter.tsx            # Rotating disk (CSS/canvas + Pointer Events for touch/drag nudge & scrub)
│   ├── Waveform.tsx           # Overview & stacked scrolling playhead/beatgrid canvas (always dark for contrast)
│   ├── Crossfader.tsx         # Equal-power / cut curve crossfader with smooth touch handling
│   ├── Crate.tsx              # Batch-imported track queue + built-in demo crate with Load A / Load B & delete
│   ├── VuMeter.tsx            # Lightweight canvas VU meter driven by AnalyserNode
│   ├── BeginnerView.tsx       # Simplified performance view
│   └── ProView.tsx            # Full dual-deck mixer view (EQ, trim, VU, hot cues, pitch, loops, cue bus)
├── hooks/
│   └── useDjMixer.ts          # Bridges MixerEngine refs/callbacks to React state & debounced IndexedDB persistence
├── dj-mixer.css               # Scoped .inst-djmixer styles + 4-theme support (dark/soft-dark/soft-light/light)
├── types.ts                   # Track metadata, deck state, cue/loop, mixer prefs, mode types
├── DjMixerRoot.tsx            # Entry point implementing InstrumentComponentProps & Beginner/Pro toggle
└── index.ts                   # Exports DjMixerDefinition for src/core/registry.ts
```

---

## 6. Verification & Acceptance Checklist
- [ ] `npm run build` (`tsc -b && vite build`) and `npm run lint` (`oxlint`) pass with zero errors.
- [ ] Appears in the top Host Shell dropdown as `DJ MIXER (v1.0)` with Cyan `#06B6D4` badge.
- [ ] Switching away to another instrument stops all audio smoothly (20ms fade), closes the `AudioContext`, cancels rAF/timers, and leaves no zombie playback.
- [ ] Toggling Beginner ⇄ Pro during playback causes zero audio interruption and preserves cues, loops, BPM, and sync state.
- [ ] All 6 breakbeat/electro demo loops generate lazily, display waveforms + BPM, and play/mix on both decks immediately.
- [ ] Local `.mp3` / `.wav` / `.m4a` / `.flac` import works via file picker and drag-and-drop, and persists in `suite_dj-mixer_db` across page reloads.
- [ ] Layouts work cleanly across all 4 themes (`dark`, `soft-dark`, `soft-light`, `light`), EN/JA language toggle, desktop, and narrow/mobile viewports.

---

## 7. Future Roadmap (Post-v1.0)
- `AudioWorklet`-based ring buffer for true backward vinyl scratching and pitch-independent time-stretching.
- Optional `setSinkId()` dual-device cue output for supported desktop browsers.
- Per-deck / master FX rack (Echo, Reverb, Flanger, Vinyl Brake).
- Manual beatgrid shift, Tap BPM, and waveform zoom controls.
- Recording the master mix to stereo WAV via `src/shared-ui/WavExporter.ts`.
