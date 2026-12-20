# Voice-Controlled 3D Live Music Studio (`voice-studio`) — Architecture & Build Blueprint

## 1. Project Overview & Host Integration
Build **VOICE 3D STUDIO** (`voice-studio`), a browser-based live-coding music and audio-reactive 3D visualizer instrument integrated directly into the **`audio-studio`** multi-instrument suite.

Users select **VOICE 3D STUDIO** from the top 36px (`h-9`) Host Shell instrument switcher dropdown, connect their free Gemini API key via a guided onboarding modal (or jam immediately with the built-in starter groove), and speak arrangement commands (e.g., *"switch to a 124 BPM house beat with warm Rhodes chords"*) or hum melodies into their microphone. Gemini patches the live music parameters and 3D scene in real time—quantized cleanly to the next bar boundary without stopping playback.

### 1.1 Host Shell Contract & Hard Product Isolation
- **Location:** `src/instruments/voice-studio/` (follows the repo's `src/instruments/*` plugin architecture with zero changes to existing instruments).
- **Registry Entry (`src/core/registry.ts`):**
  - `id`: `'voice-studio'`
  - `name`: `'VOICE 3D STUDIO'`
  - `version`: `'v1.0'`
  - `badge.accentHex`: `'#84CC16'` (Neon Lime — visually distinct from Groovebox `#F43F5E`, Sampler Box `#10B981`, Audio Arranger `#A855F7`, AETHER-8 `#38BDF8`, RileyRack 800 `#F59E0B`, and DJ Mixer `#06B6D4`)
  - `badge.tagline`: `'AI Voice & Hum Live-Coding Groovebox + Audio-Reactive 3D Stage'`
- **Lifecycle & Teardown (`InstrumentComponentProps` & `InstrumentHandle`):**
  - Root component (`VoiceStudioRoot.tsx`) accepts `{ registerHandle, storageNamespace }` from `src/core/types.ts`.
  - Creates its `AudioContext` exclusively via `audioGuard.createIsolatedAudioContext('voice-studio')` (`src/core/audioGuard.ts`) so single-context enforcement, mobile `'playback'` vs. desktop `'interactive'` `latencyHint`, iOS/ChromeOS first-gesture unlock, and Host `MENU` telemetry work out of the box.
  - Implements `suspendAndCleanup()`, `isAudioActive()`, and `panic()`:
    1. Flushes any pending debounced autosave to IndexedDB.
    2. Aborts any in-flight Gemini request (`AbortController`), stops `SpeechRecognition`, and calls `track.stop()` on any active microphone `MediaStream`.
    3. Cancels scheduler timers and the Three.js `requestAnimationFrame` loop; disposes WebGL geometries, materials, render targets, and calls `renderer.dispose()` + `renderer.forceContextLoss()`.
    4. Executes `audioGuard.gracefulCloseContext(audioCtx, masterGain, 20)` (20ms click-free exponential fade-out + context close).
- **Viewport, Themes & Localization:**
  - Fits inside `flex-1 min-h-0 w-full overflow-hidden` below the 36px Host Shell bar.
  - Supports all 4 Host Shell themes (`dark`, `soft-dark`, `soft-light`, `light`) via `[data-theme]` rules in `voice-studio.css` for HUD panels and modals, while keeping the 3D WebGL stage canvas dark/deep-space for high-contrast audio-reactive visuals.
  - Supports **EN / JA** localization via `useTranslation()` (`src/core/useTranslation.ts`), including the entire API Key Onboarding Guide.
  - Compatible with `useGlobalRangePrecision` on standard `<input type="range">` controls.
- **Persistence Split (IndexedDB vs. `localStorage`):**
  - **Musical State (`SongState` patches & autosaves):** Uses `createInstrumentStorage(storageNamespace, 'voice-studio', '1.0')` (`suite_voice-studio_db`), debounced to `2500ms` so main-thread writes never cause audio jitter.
  - **BYOK Credentials:** Stored exclusively in `localStorage` (`studio_suite_gemini_api_key`, `studio_suite_gemini_model`) and **never** written into IndexedDB patches or exported `.json` patch envelopes.

---

## 2. Review Findings & Architectural Decisions

| Area | Original Blueprint Assumption | Audit Finding & Updated Design |
| :--- | :--- | :--- |
| **App Structure & Deploy** | Standalone Vite app (`src/App.tsx`, `base: "./"`, custom GH Actions workflow). | Integrated as `src/instruments/voice-studio/` inside `audio-studio`. Preserves `vite.config.ts` (`base: '/audio-studio/'`) and `npm run deploy` (`gh-pages -d dist`). |
| **Audio Engine (`Tone.js` vs. Native Web Audio)** | `tone` (`Tone.Transport`, `Tone.PolySynth`) global singleton. | **Replaced with Native Web Audio DSP (`VoiceStudioAudioEngine.ts`)**. Tone.js allocates a global singleton `AudioContext` that conflicts with `audioGuard.ts` when closing/reopening instruments. Native Web Audio (200ms lookahead / 20ms scheduler tick, matching `Groovebox` & `AETHER-8`) gives zero singleton conflicts, deterministic teardown, lower bundle weight, and smooth `setTargetAtTime` parameter ramping. |
| **Gemini Model ID & `thinkingConfig`** | Hardcoded `gemini-helium` with `thinkingLevel: "minimal"`. | **`gemini-helium` is an internal Antigravity codename, not a public Gemini API model ID.** Updated to use real `@google/genai` Flash model IDs: default **`gemini-3.8-flash`** (`thinkingConfig: { thinkingLevel: "low" }`) + selectable **`gemini-3.5-flash-lite`** (`thinkingConfig: { thinkingLevel: "minimal" }`) + custom model override, with `maxOutputTokens: 2048`. |
| **Note Timing Schema** | Tone.js transport strings (`"0:2:2"`, `"8n"`). | **Replaced with integer 16th-note grid steps (`step: 0..15`, `lengthSteps: 1..16`)**. Integer step indices are dramatically less error-prone for LLMs in Structured Outputs, trivial to clamp/validate with `zod`, and map directly to the 16-step lookahead bar clock. |
| **3D Engine & Code-Splitting** | Eager `three` import in main bundle. | **Lazy-loaded instrument/Three.js chunk** + strict WebGL disposal on instrument switch so repeated tab switches never hit browser WebGL context limits (typically 8–16 contexts). |
| **Voice & Pitch Input** | `SpeechRecognition` + `pitchy` npm package. | Graceful feature detection for `SpeechRecognition || webkitSpeechRecognition` (falls back cleanly to text input + quick-prompt chips on Firefox/unsupported browsers) + built-in lightweight McLeod/YIN autocorrelation pitch detector (~80 lines TS, zero extra npm audio dependency) + `-14 dB` master ducking & headphone tip while humming. |

### Minimal New Dependencies
To keep `audio-studio` lean and reliable:
- `@google/genai` — Official Google Gen AI TypeScript SDK for BYOK browser requests & Structured Outputs.
- `zod` — Runtime validation & clamping of AI JSON patches before scheduling audio.
- `three` + `@types/three` — Audio-reactive 3D WebGL stage (lazy-loaded with the instrument).

*(Zero `tone` or `pitchy` packages required—audio synthesis, sequencing, and pitch detection run natively on Web Audio API.)*

---

## 3. Guided First-Load Onboarding & Frictionless BYOK API Key UX

Because the app is hosted publicly on GitHub Pages with **zero embedded secrets**, the API key setup must feel welcoming, trustworthy, and effortless—even for first-time users who have never used Google AI Studio.

### 3.1 Automatic Launch Behavior
1. **On Instrument Mount:** Check `localStorage.getItem('studio_suite_gemini_api_key')`.
2. **If No Key Is Saved:** Automatically open the **Welcome & Free Gemini Key Setup Modal** (`ApiKeyOnboardingModal.tsx`) over the dimmed 3D stage (unless the user already clicked *"Skip for Now"* during the current browser session).
3. **Never a Hard Blocker:** A clear **"Play Starter Groove Without AI"** button at the bottom of the modal lets users close the dialog and immediately audition the hardcoded synth/drum groove, tweak manual controls, and enjoy the 3D visualizer.
4. **Persistent Top-Bar Key Status Pill:**
   - **Unconfigured:** Pulsing lime/amber button `"🔑 Setup Free AI Key"` (1 click reopens the guide modal).
   - **Connected:** Subtle badge `"🟢 AI Ready (AIza•••7x9Q)"` (1 click opens key & model settings).
   - **Error (`401`/`403`):** Red badge `"⚠️ Check API Key"` (auto-opens the modal with a clear explanation).

### 3.2 Step-by-Step Interactive Guide (Inside the Modal, EN / JA Localized)
Present a clean 3-step visual walkthrough card layout:
- **Step 1 — Open Google AI Studio (Free, No Credit Card Needed):**
  - Prominent primary link button: **"1. Open Google AI Studio ↗"** (`https://aistudio.google.com/apikey`, `target="_blank" rel="noopener noreferrer"`).
  - Plain-language note: *"Sign in with your normal Google account. The free tier includes generous requests per minute at $0 cost—no credit card or billing setup required."*
- **Step 2 — Create & Copy Your Key:**
  - Concise visual callout: *"Click **'Create API key'** (top right), then click **'Copy'** on the generated key (starts with `AIza...`)."*
- **Step 3 — One-Click Paste & Connect:**
  - Users return to the studio tab and paste their key using the frictionless input card below.

### 3.3 Ultra User-Friendly API Key Input Features
- **One-Click `"📋 Paste Key from Clipboard"` Button:**
  - Calls `navigator.clipboard.readText()`, automatically strips leading/trailing whitespace, accidental quotes, or newlines, populates the input, and immediately triggers format validation.
  - Also listens for global `paste` events while the modal is open so pressing `Ctrl+V` / `Cmd+V` anywhere in the modal drops the key right into the field!
  - Graceful fallback: if browser clipboard-read permission is denied, focuses and selects the input field with a friendly *"Press Ctrl+V / ⌘V to paste"* tooltip.
- **Instant Client-Side Format Check (Before Network Call):**
  - Validates immediately as the user types/pastes:
    - Empty → neutral prompt.
    - Looks like a URL (`https://...`) → *"That looks like a web link—copy the API key string starting with `AIza` instead."*
    - Doesn't start with `AIza` or length < 30 → gentle warning badge *"Gemini keys usually start with `AIza` (~39 characters). Double-check your copy."*
    - Valid shape (`/^AIza[0-9A-Za-z\-_]{30,50}$/`) → green checkmark *"Key format looks valid!"*
- **Show / Hide Key Toggle (`👁️`):** Switches between `type="password"` and `type="text"` so users on mobile or desktop can visually verify their paste.
- **One-Click `"Verify & Start Jamming"` Live Ping:**
  - Sends a lightweight test request (`maxOutputTokens: 16`) with the chosen model (`gemini-3.8-flash` by default) to confirm the key actually works before closing the modal.
  - Displays clear feedback states:
    - `⏳ Verifying key with Gemini...`
    - `✅ Connected! Ready for voice & text live-coding.` (saves to `localStorage` and smoothly enters the studio)
    - `❌ Invalid API Key (400/401/403)` → actionable hint to check for missing characters or regenerate in AI Studio.
    - `⏳ Rate limit or network issue` → allows **"Save Anyway"** so temporary network hiccups don't block setup.
- **Model Speed Selector (Advanced / Collapsible):**
  - **Balanced Fast (Default):** `gemini-3.8-flash` (`thinkingLevel: "low"`)
  - **Ultra-Low Latency:** `gemini-3.5-flash-lite` (`thinkingLevel: "minimal"`)
  - **Custom Model ID:** Editable text input for future Gemini releases.
- **Privacy & Security Reassurance Banner + `"Forget Key"` Button:**
  - Clear footer badge: *"🔒 Stored locally in your browser (`localStorage`) only. Sent directly from your device to `generativelanguage.googleapis.com` over HTTPS and never included in exported patch files."*
  - Dedicated **"🗑️ Clear Saved Key"** button with instant confirmation when a key is present.

---

## 4. Core Architecture

### 4.1 Single Source of Truth (`SongState` & Partial Patches)
All musical and visual parameters live in a central TypeScript state object. Gemini returns a **partial patch (`SongPatch`)** containing **only** the domains the user asked to change (plus a short 1-line `summary` shown in the live HUD toast), cutting token latency and preventing accidental resets of unmentioned tracks.

```ts
export interface StepNoteEvent {
  step: number;        // Integer 0..15 (16th-note position within 1 bar)
  note: string;        // MIDI note name, e.g., "C3", "D#4", "F4"
  lengthSteps: number; // Duration in 16th-note steps (1..16)
  velocity: number;    // 0.05..1.0
}

export type ScaleType = 'minor' | 'major' | 'dorian' | 'phrygian' | 'pentatonicMinor';
export type ChordSynthPreset = 'warmPad' | 'electricPiano' | 'analogBrass' | 'glassPluck';
export type BassSynthPreset = 'acidBass' | 'subBass' | 'fmDonk' | 'reeseBass';
export type LeadSynthPreset = 'pluck' | 'syncLead' | 'bellFm' | 'softFlute';
export type CameraMode = 'orbit' | 'pulse' | 'flythrough' | 'kaleidoscope';
export type GeometryPreset = 'neonGrid' | 'cyberSphere' | 'crystalRings' | 'starTunnel';

export interface SongState {
  transport: {
    bpm: number;         // Clamped 60..180
    swing: number;       // Clamped 0.0..0.5
    rootNote: string;    // e.g., "C", "D#", "F", "A"
    scale: ScaleType;
    isPlaying: boolean;
  };
  tracks: {
    chords: StepNoteEvent[];   // Polyphonic (max 5 voices)
    bassline: StepNoteEvent[]; // Monophonic with glide
    melody: StepNoteEvent[];   // Monophonic / duophonic lead
    drums: {
      kick: number[];          // Length-16 array of velocities (0 = off, 0.1..1.0 = hit)
      snare: number[];         // Length-16 array
      hihat: number[];         // Length-16 array
      perc: number[];          // Length-16 array (clap / rim / tom accent)
    };
    mutes: {
      chords: boolean;
      bassline: boolean;
      melody: boolean;
      drums: boolean;
    };
  };
  soundDesign: {
    chordPreset: ChordSynthPreset;
    bassPreset: BassSynthPreset;
    leadPreset: LeadSynthPreset;
    filterCutoff: number;      // Hz (180..14000), smoothed via setTargetAtTime
    filterResonance: number;   // Q (0.5..12.0)
    delaySend: number;         // 0.0..0.75 (tempo-synced dotted-8th stereo delay)
    reverbWet: number;         // 0.0..0.80 (algorithmic stereo impulse convolver)
  };
  visuals: {
    geometry: GeometryPreset;
    primaryColor: string;      // "#RRGGBB"
    secondaryColor: string;    // "#RRGGBB"
    cameraMode: CameraMode;
    reactivity: number;        // 0.1..2.0
    bloomIntensity: number;    // 0.0..1.5
  };
}
```

### 4.2 Native Web Audio Engine & Bar-Quantized Patch Queue
1. **Isolated Signal Graph (`VoiceStudioAudioEngine.ts`):**
   - `audioGuard.createIsolatedAudioContext('voice-studio')` provides `{ audioCtx, masterGain }`.
   - Sub-buses:
     - **Drums Bus:** Synthesized punchy 808/909-style Kick, Snare, Closed/Open Hi-Hat, and Clap/Perc with balanced gain staging (headroom within `[-1, +1]`, no harsh clipping).
     - **Chords / Bass / Lead Synths:** Polyphonic oscillator/FM voice pool with strict voice caps & 5ms voice-stealing fade-out → shared resonant `BiquadFilterNode` (LPF) → dry path + tempo-synced stereo delay send + generated impulse `ConvolverNode` reverb.
     - **Master Chain:** `Tracks Sum → Ducking GainNode (-14 dB during mic hum capture) → DynamicsCompressorNode (safety limiter) → AnalyserNode (fftSize = 512 for 3D visuals) → masterGain → destination`.
2. **200ms Lookahead Scheduler (`20ms` interval tick):**
   - Advances step `0..15` cleanly using `audioCtx.currentTime` hardware clock.
   - Emits lightweight playhead step & bar-progress callbacks via subscriber refs (`onStepChange`) so only a small 16-step LED strip updates—never re-rendering the full React tree or 3D canvas.
3. **Bar-Quantized Patch Application (`pendingPatchRef`):**
   - When Gemini returns a JSON patch, `patchSchema.ts` validates and clamps all fields via `zod` (normalizing note strings, snapping array lengths to 16, clamping Hz/BPM/colors).
   - The validated patch is stored in `pendingPatchRef` (showing a `"⏳ Queued for Bar Downbeat..."` HUD pill with beat countdown `3.. 2.. 1..`).
   - Exactly when the lookahead scheduler crosses `step === 0` (bar boundary), the engine atomically merges `pendingPatchRef` into live `SongState`, ramps continuous DSP parameters (`filterCutoff`, `reverbWet`, `delaySend`) over `35ms` with `setTargetAtTime` to eliminate clicks, and pushes the updated state snapshot to React + `Stage3D`.
   - If transport is currently paused, patches apply immediately so the user sees visual changes and hears them on Play.

### 4.3 Voice, Hum & Text-to-Music Loop
1. **Three Input Modes (All Available Anytime):**
   - **Text Command Bar + Quick Chips:** Instant text prompt input + clickable inspiration chips (e.g., *"126 BPM Deep House"*, *"Acid Techno Drop"*, *"Lo-Fi Rhodes Sunset"*, *"Strip to Kick & Bass"*)—works in 100% of browsers.
   - **Hold to Speak (`SpeechRecognition`):** Push-to-talk button (or `Spacebar` when input isn't focused) using `window.SpeechRecognition || window.webkitSpeechRecognition` with live interim transcript preview. Automatically hidden/disabled with a friendly tooltip on unsupported browsers (e.g., Firefox).
   - **Hold to Hum Melody (`PitchCapture.ts`):** Records 1–2 bars from `navigator.mediaDevices.getUserMedia({ audio: true })` while ducking `duckingGain` by `-14 dB` (with a *"🎧 Headphones recommended"* badge). Extracts fundamental frequencies via time-domain autocorrelation, quantizes detected pitches to the active BPM's 16th-note grid and active musical scale, stops mic tracks immediately on release, and sends the quantized `StepNoteEvent[]` + optional spoken/selected role (*"Turn hum into Lead / Bassline / Chords"*) to Gemini to harmonize or refine.
2. **Gemini Structured Outputs Request (`geminiClient.ts`):**
   - Instantiates `new GoogleGenAI({ apiKey })` dynamically at call time using `keyStorage.ts`.
   - Passes a compact JSON snapshot of the current `SongState` + user instruction/hummed notes.
   - Uses `responseMimeType: "application/json"` + `responseSchema` matching `SongPatch`, `thinkingConfig` matched to the selected model (`thinkingLevel: "low"` for `gemini-3.8-flash`, `"minimal"` for `gemini-3.5-flash-lite`), and `maxOutputTokens: 2048`.

### 4.4 Decoupled 3D Audio-Reactive Stage (`Stage3D.tsx`)
- Mounted inside a dedicated `<div ref={containerRef}>` filling the background behind translucent HUD controls.
- Runs an imperative `requestAnimationFrame` loop reading `AnalyserNode.getByteFrequencyData(fftArray)` (split into Sub-Bass `20–120 Hz`, Mid `120–2000 Hz`, High `2000–12000 Hz` energy envelopes) and `visualsRef.current` **without** triggering React renders.
- Smoothly `lerp`s `THREE.Color` uniforms, camera orbit/flythrough trajectories, and procedural mesh deformations (`neonGrid`, `cyberSphere`, `crystalRings`, `starTunnel`) on downbeat patch transitions.
- Uses `ResizeObserver` on the container (accounting for the 36px Host Shell bar and window resizing) and caps `devicePixelRatio` to `Math.min(window.devicePixelRatio, 2)` for smooth mobile/laptop frame rates.

---

## 5. Module Structure (`src/instruments/voice-studio/`)

```text
src/instruments/voice-studio/
├── ai/
│   ├── geminiClient.ts            # @google/genai runtime client, key verification ping & patch request
│   ├── keyStorage.ts              # localStorage helpers (get/set/clear key & selected model, format check)
│   └── patchSchema.ts             # Gemini responseSchema + Zod validator/clamper for SongPatch
├── audio/
│   ├── VoiceStudioAudioEngine.ts  # audioGuard context, poly/drum synths, FX bus, 200ms lookahead clock, bar patch queue
│   ├── synthVoices.ts             # Procedural Web Audio presets (warmPad, electricPiano, acidBass, 808/909 drums, etc.)
│   └── pitchCapture.ts            # Mic getUserMedia, autocorrelation pitch tracker, 16th-note scale quantizer & teardown
├── visuals/
│   └── Stage3D.tsx                # Imperative Three.js audio-reactive WebGL canvas + strict GPU resource disposal
├── state/
│   ├── types.ts                   # SongState, SongPatch, StepNoteEvent, KeyStatus, LatencyLogEntry
│   └── factoryPresets.ts          # Hardcoded starter groove + offline preset scenes (works with zero API key)
├── components/
│   ├── ApiKeyOnboardingModal.tsx  # Auto-open 3-step AI Studio guide, 1-click clipboard paste, format check & live test ping
│   ├── ControlDeck.tsx            # Play/Stop, BPM, Bar Countdown Pill, Push-to-Talk, Hold-to-Hum, Prompt Bar & Quick Chips
│   ├── TrackMuteMixerBar.tsx      # Compact tactile mute/solo toggles, manual Filter/Reverb knobs & 16-step LED playhead
│   └── StateInspectorDrawer.tsx   # Collapsible live JSON patch diff, AI summary history & ms latency log
├── i18n/
│   └── translations.ts            # Scoped EN / JA strings (including full step-by-step API key onboarding guide)
├── voice-studio.css               # Scoped .inst-voicestudio styles + 4-theme HUD support (dark/soft-dark/soft-light/light)
├── VoiceStudioRoot.tsx            # Implements InstrumentComponentProps, registers InstrumentHandle & debounced autosave
└── index.ts                       # Exports VoiceStudioDefinition for src/core/registry.ts
```

---

## 6. Phased Implementation Plan

### Phase 1: Host Integration, Native Audio Engine & 3D Stage (Offline-Ready)
- Install `three`, `@types/three`, `zod`, and `@google/genai`.
- Create `src/instruments/voice-studio/` and register `VoiceStudioDefinition` in `src/core/registry.ts` (`id: 'voice-studio'`, Neon Lime `#84CC16` badge).
- Build `VoiceStudioAudioEngine.ts` on `audioGuard.createIsolatedAudioContext('voice-studio')` with 4 drum voices, chords/bass/lead Web Audio synths, resonant LPF, delay/reverb sends, `AnalyserNode`, 16-step lookahead clock, bar-quantized `pendingPatchRef`, and full 20ms fade teardown + `!PANIC`.
- Build `Stage3D.tsx` reacting to live sub-bass/mid/high FFT energy across the 4 geometry presets with complete WebGL disposal on unmount.
- Wire `TrackMuteMixerBar.tsx`, starter groove presets, and 2.5s debounced IndexedDB autosave (`createInstrumentStorage`).

### Phase 2: Guided BYOK Onboarding Modal & Gemini Text Live-Coding
- Build `keyStorage.ts` and `ApiKeyOnboardingModal.tsx` (auto-open when unconfigured, 3-step Google AI Studio guide in EN/JA, 1-click clipboard paste + global `Ctrl+V`/`Cmd+V` handler, instant `AIza...` format check, show/hide toggle, live `"Verify & Start Jamming"` API ping, model selector, and `"Play Starter Groove Without AI"` bypass).
- Implement `patchSchema.ts` (Gemini `responseSchema` + `zod` clamping/sanitization) and `geminiClient.ts` (`gemini-3.8-flash` / `gemini-3.5-flash-lite`).
- Connect the Text Prompt Bar, Quick Inspiration Chips, `"Queued for Next Bar..."` beat countdown pill, `StateInspectorDrawer.tsx` latency/summary log, and graceful `401`/`403`/`429` error handling.

### Phase 3: Push-to-Talk Voice Commands & Hum-to-Melody Capture
- Add **Hold to Speak** (`SpeechRecognition` / `webkitSpeechRecognition`) with interim live transcript overlay and clean fallback on unsupported browsers.
- Build `pitchCapture.ts` (**Hold to Hum** 1–2 bar recorder with `-14 dB` master ducking, autocorrelation pitch extraction, 16th-note + scale quantization, target selector `[Lead / Bass / Chords]`, and guaranteed mic stream teardown on release or instrument switch).

### Phase 4: Theme Parity, Mobile Polish & Build Verification
- Polish responsive layout and HUD readability across all 4 Host Shell themes (`dark`, `soft-dark`, `soft-light`, `light`) and EN/JA language toggle.
- Verify bundle chunking (lazy-loading Three.js so initial Host Shell startup stays fast) and confirm `vite.config.ts` (`base: '/audio-studio/'`) compatibility for GitHub Pages.

---

## 7. Verification & Security Checklist
- [ ] `npm run build` (`tsc -b && vite build`) and `npm run lint` (`oxlint`) pass with zero errors.
- [ ] Appears in the top Host Shell dropdown as `VOICE 3D STUDIO (v1.0)` with Neon Lime `#84CC16` badge.
- [ ] Loading `VOICE 3D STUDIO` without a saved key automatically presents the 3-step Free Gemini API Key Onboarding Modal; clicking **"Play Starter Groove Without AI"** closes it cleanly and lets the user play audio + 3D visuals immediately.
- [ ] One-click **Paste from Clipboard**, `Ctrl+V` / `Cmd+V`, format validation (`AIza...`), **Show/Hide**, **Verify & Start Jamming** live ping, and **Clear Saved Key** all work smoothly in both EN and JA.
- [ ] **Zero Secrets in Repo or Patch Exports:** No `.env` keys in git; `studio_suite_gemini_api_key` stays solely in `localStorage` and is never written to IndexedDB or exported `.json` patch files.
- [ ] Switching away to another instrument (e.g., `GROOVEBOX` or `DJ MIXER`) fades audio out over 20ms, closes the `AudioContext`, stops any open microphone tracks, cancels `rAF`/timers, and disposes WebGL resources with zero leaks.
