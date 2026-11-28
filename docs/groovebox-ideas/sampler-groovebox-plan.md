# SAMPLER GROOVEBOX (`sample-groovebox`) — Complete Architecture, UI/UX Compliance & Future-Merge Master Plan

> **Scope & Status:** Standalone Studio Suite Instrument (`src/instruments/sample-groovebox/`) on branch `sample-groovebox`.  
> **Primary Design Mandates:**
> 1. **100% Visual & Usability Compliance** with the existing **Groovebox v4** (`src/instruments/groovebox/`), preserving layout geometry, keyboard shortcuts, dual-persona (`Beginner` / `Pro`) ergonomics, P-Lock workflow, and touch targets.
> 2. **Zero Impact on Existing Instruments:** Registered cleanly in `INSTRUMENT_REGISTRY` with an isolated IndexedDB namespace (`suite_sample_groovebox_db`) and full 5-step `InstrumentHandle` lifecycle teardown.
> 3. **Plug-and-Play Future Merge Readiness:** Engineered from day one with strict voice, channel-strip, data-schema, and UI-panel boundaries so **Groovebox v4 (8 Synth Tracks)** and **Sampler Groovebox (8 Sample Tracks)** can later be combined into a **3rd 16-Track Hybrid Workstation** without modifying or destabilizing either standalone instrument.

---

## 1. Strategic Architecture: Standalone Now, Effortless 16-Track Merge Later

To guarantee that a future 3rd instrument (`hybrid-groovebox`) can combine both engines in days rather than weeks—while keeping both standalone apps untouched—this instrument enforces **four non-negotiable architectural boundaries**:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                     STANDALONE SAMPLER GROOVEBOX (8 Tracks)                  │
│                                                                              │
│  ┌───────────────────────┐   ┌────────────────────────┐   ┌───────────────┐  │
│  │ Shared Clock & Song   │──▶│  SampleVoiceEngine     │──▶│ TrackChannel  │  │
│  │ Scheduler (1 Engine)  │   │ (Clockless, Ctx-In)    │   │ Strip (FX/Mix)│──┼─▶ Master Bus
│  └───────────────────────┘   └────────────────────────┘   └───────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘

                                      │
                   LATER: ZERO-REWRITE MERGE INTO 3RD APP
                                      ▼

┌──────────────────────────────────────────────────────────────────────────────┐
│                  FUTURE 3RD INSTRUMENT: 16-TRACK HYBRID STUDIO               │
│                                                                              │
│                              ┌────────────────────────┐                      │
│                       ┌─────▶│  SampleVoiceEngine     │──┐ (Bank A: Trk 1–8) │
│  ┌──────────────────┐ │      │ (Imported as-is)       │  ▼                   │
│  │ 1 Master Clock & │─┤      └────────────────────────┘ ┌───────────────┐    │
│  │ 1 AudioContext   │ │      ┌────────────────────────┐ │ 16x TrackChan │────┼─▶ 1 Master Bus
│  └──────────────────┘ └─────▶│  SynthVoiceEngine      │─▶│ Strips + Sends│    │
│                              │ (Extracted from GB v4) │ └───────────────┘    │
│                              └────────────────────────┘    (Bank B: Trk 9–16)│
└──────────────────────────────────────────────────────────────────────────────┘
```

### The 4 Merge-Readiness Rules
1. **Clockless, Context-Injected `SampleVoiceEngine`:**
   * `SampleVoiceEngine` **never** instantiates `new AudioContext()`, **never** runs `setInterval`, and **never** owns master reverb/delay/limiter nodes.
   * Instead, it accepts `(audioCtx: BaseAudioContext, trackInputNode: AudioNode)` and exposes pure scheduling methods (`triggerVoice`, `releaseTrackVoices`, `triggerChokeGroup`, `panic`, `dispose`). Because it accepts `BaseAudioContext`, the exact same class renders both real-time live audio (`AudioContext`) and high-speed offline stem/master bounces (`OfflineAudioContext`).
2. **100% Isomorphic Sequencer, Pattern & Automation Schema:**
   * Unlike the earlier draft in `grooveboxStorage.ts` (which simplified `StepData` and dropped ratchets, polyphonic `NoteEvent[]`, insert FX, macros, and scenes), `sample-groovebox` keeps **exact structural parity** with `src/instruments/groovebox/types.ts` for `StepData`, `NoteEvent`, `Pattern`, `PatternTrackSequence`, `InsertFxUnit`, `PerformanceSessionState`, `SongBlock`, `SongArrangementGrid`, `PerformanceMacro`, `MidiCcMapping`, and `GlobalFxConfig`.
   * Track sound generation uses an explicit `engineType: 'sample'` + `sample: SampleEngineConfig` field on `SamplerTrackConfig`. In the future 3rd instrument, a unified `HybridTrackConfig` simply holds `engineType: 'sample' | 'synth'`, `sample?: SampleEngineConfig`, and `synth?: ProSynthConfig`.
3. **Decoupled `TrackChannelStrip` & `MasterBusGraph`:**
   * Per-track Insert FX (all 11 Groovebox v4 FX units), stereo width, bass-mono maker, sidechain ducking envelope, pan, mute/solo, VU metering, and reverb/delay sends live in a standalone `TrackChannelStrip` module independent of whether a Synth or Sample voice feeds it.
4. **Prop-Driven UI Tabs (Zero Singleton Coupling):**
   * `<SampleEngineTab />` and `<LibraryProjectDrawer />` receive explicit props and callbacks (`track`, `audioBuffer`, `onUpdateSampleConfig`, `onWriteStepPLock`, `onAuditionSlice`, etc.).
   * In the future 16-track instrument, the first deck tab dynamically renders `<SampleEngineTab />` when a Bank A track (`0–7`) is focused and `<SynthEngineTab />` when a Bank B track (`8–15`) is focused—with zero changes to either tab component.

---

## 2. Visual & Usability Compliance Specification (Matching Groovebox v4)

Sampler Groovebox will replicate Groovebox v4's exact spatial ergonomics, typography, color hierarchy, responsive flex math, and muscle-memory shortcuts—distinguished subtly by its Studio Suite badge accent (`#10B981` Emerald Studio Sampler accent vs. Groovebox v4's `#F43F5E` Rose accent) so users always know which instrument they are playing while feeling instantly at home.

### 2.1 Scoped Theme Tokens (`sampler-groovebox.css`)
Scoped under `.inst-sample-groovebox` to prevent CSS leakage across Studio Suite:
* `--sgb-bg-main: #0E1015` (Identical to `--gb-bg-main`)
* `--sgb-bg-panel: #151821` (Identical to `--gb-bg-panel`)
* `--sgb-bg-elevated: #1C202C` (Identical to `--gb-bg-elevated`)
* `--sgb-bg-header: #12151E` (Top `TransportBar` & Deck Navigation Bar)
* `--sgb-bg-deck: #0B0D13` (Bottom Contextual Deck backdrop)
* `--sgb-bg-canvas: #0A0C12` (Waveform & oscilloscope canvas background)
* `--sgb-accent: #10B981` (Instrument-level emerald badge & scrollbar hover accent)
* `--sgb-border: rgba(255, 255, 255, 0.08)`
* Typography: `font-studio-mono`, identical `text-[9.5px]` / `text-[10px]` bold button/pill labels, high-contrast `<select>` / `<optgroup>` dark-mode overrides, and `6px` custom scrollbars.

### 2.2 Default 8-Track Palette & Roles
Matches Groovebox v4's vibrant per-track color-coding and 8 double-width voice selector pills (`1.KICK` through `8.CHOP/FX`):

| Index | Default Name | Default Role / Mapping | Default Choke | Track Hex |
| :---: | :--- | :--- | :---: | :--- |
| `0` | `KICK` | One-Shot Drum (`C3` / Root `60`) | `None` | `#F43F5E` (Rose) |
| `1` | `SNARE` | One-Shot Drum | `None` | `#FB923C` (Orange) |
| `2` | `CL HAT` | One-Shot Closed Hat | `Group 1` | `#FACC15` (Yellow) |
| `3` | `OP HAT` | One-Shot Open Hat | `Group 1` | `#4ADE80` (Green) |
| `4` | `CLAP/PERC` | One-Shot Clap / Rim / Foley | `None` | `#2DD4BF` (Teal) |
| `5` | `808/BASS` | Gate + Chromatic Sub/Bass Sample | `Group 2` | `#38BDF8` (Sky) |
| `6` | `CHORD/STAB` | Gate + Chromatic Poly/Chord Sample | `None` | `#A78BFA` (Violet) |
| `7` | `BREAK/LOOP` | **Slice Mode** (8/16-slice Chopped Loop or FX) | `Group 3` | `#F472B6` (Pink) |

### 2.3 Exact 3-Zone Workspace Geometry
Identical flex-column math (`h-full w-full flex flex-col overflow-hidden select-none`):

1. **Zone 1 — Top HUD (`TransportBar`, `h-10 shrink-0 bg-[#12151E]`):**
   * **Left Cluster:** `▶ PLAY / ■ STOP` (`bg-emerald-400` active glow), `● REC` Overdub + `RecordMode` selector (`both` | `notes` | `motion`), `!PANIC`, `P-LOCK` Latch pill, `BPM` drag/input + `TAP` tempo, `Groove / Swing` selector, `Root Note & Scale` selector, `Pattern Bank` (`A1–D4`) popover + `Clone`.
   * **Right Cluster:** `Beginner / Pro` persona switch, `ECO` low-spec tablet mode toggle, 3-second press-and-hold `🔒 SAFE MODE` parent/stage lock, `Scene A/B` crossfader, `Undo / Redo` buttons (`20`-snapshot circular history), **Live Resample / Master WAV Record** button, **Unified `LIBRARY / PROJECT` Drawer Trigger** (replacing scattered dropdown menus), Coach Marks (`?`), and perceptual `Master Volume` slider (`power 2.4` taper).
2. **Zone 2 — Middle 8-Track Step Sequencer (`StepSequencerGrid`):**
   * Exact height synchronization with the **4-Way Deck Layout Selector**:
     * `SEQ` (`collapsed`): `flex: 1 1 0%` (100% sequencer workspace; bottom deck collapses to its `h-9` navigation bar).
     * `50%` (`split`): `50%` sequencer / `50%` bottom deck (default).
     * `78%` (`expanded`): `22%` sequencer / `78%` bottom deck (ideal for precision waveform slicing).
     * `100%` (`full-deck`): `0px` sequencer / `100%` bottom deck.
   * Preserves `40×40px`+ touch-friendly step targets, 1–4 bar views (`16–64` steps) with `Auto-Follow`, drag-to-extend multi-step tie pills (used for `Gate` / `Loop` sustain duration!), polymetric per-track step lengths (`1–64`), Euclidean rhythm generator, Answer-Me Co-Play, Duplicate Bar 1→All, per-track Mute/Solo/Volume/Clear, and P-Lock step selection.
3. **Zone 3 — Bottom Contextual Deck (`bg-[#0B0D13]`):**
   * **Deck Navigation Bar (`h-9 bg-[#12151E]`):**
     * **7 Main Deck Tabs:**
       1. `🎛️ SAMPLE` (`sample` — replaces `synth`)
       2. `🎚️ MIXER & FX` (`mixer`)
       3. `🎹 PADS & ARP` (`pads`)
       4. `🌀 KAOSS PAD` (`kaoss`)
       5. `🚀 LIVE MATRIX` (`performance`)
       6. `🎼 PIANO ROLL` (`pianoroll`)
       7. `🧱 SONG` (`song`)
     * **4-Way Size Selector:** `SEQ` | `50%` | `78%` | `100%`.
     * **8 Double-Width Voice Selectors (`h-6 min-w-[68px]`):** Instant track focus switching across any open tab.

### 2.4 Keyboard & Hardware MIDI Parity
* `Space`: Play / Stop transport.
* `R`: Toggle live Note/Motion overdub recording.
* `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z`: Undo / Redo.
* `1–8` (with modifier or track-focus hotkeys): Select focused track.
* Musical QWERTY rows (`A W S E D F T G Y H U J K`, `Z/X` octave shift):
  * When focused track is in **`Chromatic` mode**: plays pitched notes chromatically (or quantized to scale).
  * When focused track is in **`Slice` mode**: keys `A, W, S, E, D, F...` map directly to **Slices `1..N`** (`sliceIndex 0..N-1`) for instant MPC/SP-404 style live chopping!

---

## 3. How `SampleEngineTab` Replaces `SynthEngineTab`

`SampleEngineTab.tsx` occupies Tab 1 (`sample`) and mirrors `SynthEngineTab.tsx`'s exact grid proportions (`grid-cols-1 lg:grid-cols-12 gap-2.5 h-full`), card styling (`rounded-xl border border-white/10 bg-[#151821]`), P-Lock Latch integration, and Beginner/Pro dual-persona split.

### 3.1 Beginner Mode (`project.mode === 'beginner'`)
Designed for immediate, zero-intimidation beatmaking and chopping on tablets and desktops:
* **Left Column (`lg:col-span-5` — Sample Slot, Interactive Waveform & Quick Chop):**
  * **Header Bar:** Sample selector (`◀` / `▶` cycle within track category + **Browse Library** button + **Load WAV/Audio** button), **Audition Hit** pad, **A/B Compare** toggle, and **✨ Mutate** button (musical randomization of macros/pitch/filter).
  * **Interactive `<canvas>` Waveform View (`#0A0C12`):**
    * Displays cached min/max peak envelope colored in `track.color`, darkened outside `trimStart` / `trimEnd`, with a live `requestAnimationFrame` playhead cursor on trigger.
    * Touch-friendly **Start** and **End** drag handles (`min 40px` hit zones).
  * **Quick Mode & Chop Strip:**
    * `One-Shot` | `Gate` | `Loop` pill toggle.
    * `Chromatic` | `Slice (4)` | `Slice (8)` | `Slice (16)` | `Auto-Chop` 1-tap buttons + `Reverse` toggle.
* **Right Column (`lg:col-span-7` — 6 Friendly Macros):**
  * Uses `shared-ui/RotaryKnob` in a clean 2×3 card grid, supporting **P-Lock Latch** and **Live Motion Recording**:
    1. **Pitch / Tune 🎵** (`-12` to `+12` semitones)
    2. **Brightness ☀️** (Bipolar DJ/ZDF Filter: low-pass sweep left of noon, high-pass sweep right of noon—or LP cutoff)
    3. **Punch / Snap ⚡** (Fast transient envelope / attack-punch & subtle drive)
    4. **Tail Length ☄️** (Amp envelope decay/release scaling from tight chop to full sustain)
    5. **Start Trim ✂️** (Fine scrub of sample start offset—awesome for P-locking different sample regions per step!)
    6. **Tape Grit 🔥** (Warm saturation + subtle bit/sample-rate crunch)

### 3.2 Pro Mode (`project.mode === 'pro'`)
Transforms Tab 1 into a deep hardware-sampler workstation (inspired by Digitakt / Octatrack / SP-404 MKII) arranged cleanly across `split` (`50%`) and `expanded` (`78%` / `100%`) deck heights:

1. **Module A — Sample Source, Playback & Voice Config Strip (Top):**
   * Sample Name + **Library Browser** + **Import File** + **Resample Master/Bus to Track**.
   * **Playback Mode:** `oneshot` | `gate` | `loop` (with `loopStart` / `loopEnd` crossfade smoothing to prevent clicks).
   * **Key Mapping Mode:** `chromatic` (Root Note `C1–C6`, Pitch KeyTrack on/off) | `slice` (MIDI notes `C3+` / Pads `1–16` map to `slices[0..N-1]`).
   * **Voice & Choke:** `polyVoices` (`1` Mono, `2–6` Poly), `Choke Group` (`Off`, `1`, `2`, `3`, `4`), `Reverse` (non-destructive cached reversed buffer view), `Zero-Crossing Snap` toggle, and `Gain Trim` (`-18 dB` to `+12 dB`).
2. **Module B — High-Precision `<canvas>` Waveform & Non-Destructive Slicer (Center Hero):**
   * **Static Peak Layer + Dynamic Overlay:** Pre-computes multi-resolution min/max peak pyramid once when an `AudioBuffer` loads; `requestAnimationFrame` draws only playheads, active slice highlights, and active drag handles for 60fps tablet smoothness.
   * **Controls:** Horizontal **Zoom (`1x–32x`) & Scrollbar**, draggable `Trim Start` / `Trim End` flags, `Loop Start` / `Loop End` flags (when `loop` active).
   * **Slicing Suite:**
     * `Equal Grid`: `4`, `8`, `16`, `32` slices across the trimmed region.
     * `Transient Auto-Slice`: Energy-flux onset detector with adjustable **Sensitivity (`0–100%`)** slider + automatic zero-crossing snap (up to `32` slices).
     * `Manual Marker Edit`: Tap waveform to add/select slice, drag slice boundary markers, **Tap Slice Region to Audition**, `Clear Slices`.
3. **Module C — Pitch, Multi-Mode Filter & Dual Envelopes (Bottom Left/Center):**
   * **Pitch:** `Coarse` (`-24..+24 st`), `Fine` (`-100..+100 ct`), `Glide Time` (`0..1000 ms`), `Pitch Env Depth` (`-24..+24 st` for punchy drum tuning).
   * **Multi-Mode Filter:** Identical `lp12` | `lp24` | `bp12` | `hp12` | `notch` filter + `Cutoff`, `Resonance`, `Drive`, `Filter Env Depth`, `Velocity → Timbre`.
   * **Envelopes:** `Amp ADSR` (`Attack`, `Hold/Decay`, `Sustain`, `Release`) + `Filter/Mod ADSR`.
4. **Module D — Dual LFO + 8-Slot Mod Matrix (Bottom Right):**
   * Same `Lfo1`, `Lfo2` (syncable to `Subdivision`), and 8-slot `ModMatrixSlot` UI as Groovebox v4, with sampler-native destinations:
     * `pitch`, `sampleStart`, `loopLength`, `cutoff`, `resonance`, `drive`, `pan`, `level`, `ampAttack`, `ampDecay`, `lfo1Rate`, `reverbSend`, `delaySend`.

---

## 4. How the Remaining 6 Tabs Adapt Seamlessly

| Tab | Adaptation in `sample-groovebox` |
| :--- | :--- |
| **`🎚️ MIXER & FX`** | **100% identical UX** to Groovebox v4: 8 channel strips with VU meters, Volume, Pan, Stereo Width, Bass Mono Hz, Reverb/Delay Sends, 2 per-track Insert FX slots (all 11 FX including Sidechain Comp triggered by Track 0), plus Global Reverb, Dub Delay, Master Filter, Tilt EQ, Compressor & Limiter. |
| **`🎹 PADS & ARP`** | **Smart Dual-Mode 16 Pads:** When focused track is `Chromatic`, pads play scale-quantized notes + Arpeggiator (same as Groovebox v4). When focused track is `Slice`, Pads `1–16` automatically display **Slice `01–16` labels + mini waveform/time badges** and trigger individual slices! Arp in `Slice` mode arpeggiates across held slices! |
| **`🌀 KAOSS PAD`** | Adds sampler X/Y destinations (`sampleStart` scrub, `pitch`, `loopLength` stutter) alongside `cutoff`, `resonance`, `delaySend`, `reverbSend`, `pan`, `decay`, `arpRate`. |
| **`🚀 LIVE MATRIX`** | **100% identical UX:** 8-track clip launcher, quantized clip switching, Deck A / Deck B crossfader (`dj-eq-blend`, `filter-morph`, `step-probability-morph`), and Punch-In FX (`tape-stop`, `beat-repeat`, `dub-wash`, `sub-drop`, `hpf-riser`). |
| **`🎼 PIANO ROLL`** | In `Chromatic` mode: standard MIDI note grid (`C1–C7` + Scale Highlight). In `Slice` mode: left piano keys switch to labeled **Slice Rows (`Slice 1`, `Slice 2`...)** so sequencing sliced breakbeats visually is effortless. |
| **`🧱 SONG`** | **100% identical UX:** Song Timeline & 8-column Song Arrangement Grid with live playhead follow and pattern preview. |

---

## 5. Audio DSP, Tablet Performance & Memory Guardrails

### 5.1 `SampleVoiceEngine` Signal Flow (Per Triggered Voice)
```
AudioBuffer (Immutable Pool: Normal + Lazy Cached Reversed Buffer)
   │
   ▼
AudioBufferSourceNode (playbackRate = pitchRatio * fineRatio * lfoPitchMod)
   │  └─ start(when, computedOffsetSec, computedDurationSec)
   ▼
Voice Pre-Filter Drive / WaveShaperNode (bypassed when drive === 0)
   ▼
Voice BiquadFilterNode (LP12 / LP24 / BP12 / HP12 / Notch + Filter Env)
   ▼
Voice Amp GainNode (ADSR Envelope + Velocity + Micro-fade anti-click 2ms ramp)
   ▼
Voice StereoPannerNode (Track Pan + Mod Matrix / P-Lock Pan)
   ▼
TrackChannelStrip Input (Shared per-track Insert FX -> Mixer -> Master/Sends)
```

### 5.2 Choke Groups & Anti-Click Voice Stealing
* **Choke Groups (`1..4`):** Triggering any track assigned to `chokeGroup: G` at scheduled Web Audio time `t` schedules a fast **4ms linear/exponential anti-click gain ramp to `0`** (`gain.setValueAtTime(current, t); gain.linearRampToValueAtTime(0, t + 0.004); source.stop(t + 0.005)`) on all active voices currently sounding in Group `G` (including across different tracks, e.g. Track 2 Closed Hat choking Track 3 Open Hat, or self-choking sliced breakbeats on Track 7).
* **Per-Track Polyphony Cap:** Default `1`–`4` voices per sample track (`1` in `One-Shot` drum/choke tracks, up to `4` in `Chromatic` chord tracks, capped at `2` when `ecoMode` is enabled). Oldest voice is cleanly micro-faded out on steal.

### 5.3 Tablet RAM & CPU Optimization Guardrails
1. **Import Normalization Pipeline (`sampleImportPipeline.ts`):**
   * Decodes user WAV / OGG / MP3 / FLAC / WebM files.
   * Enforces **30-second maximum duration** per sample (offers clean trim-on-import or truncates with user notice) so a single track never exceeds `~5.2 MB` Float32 RAM (stereo) or `~2.6 MB` (mono).
   * Resamples to **44,100 Hz** via `OfflineAudioContext` and **auto-detects near-identical L/R channels** (correlation check) to downmix dual-mono drum hits into true `1`-channel mono buffers—halving memory footprint on low-end tablets.
   * Peak-normalizes (optional toggle, default `-0.5 dBFS` ceiling) on import.
2. **Immutable Shared `AudioBuffer` Pool (`Map<sampleId, DecodedSampleEntry>`):**
   * Multiple tracks (or kit slots) referencing the same `sampleId` share **one** decoded `AudioBuffer` in RAM.
   * Slices store **zero audio copies**—only `{ id, startSec, endSec }` timestamp pointers passed to `source.start(when, offset, duration)`.
   * Reversed playback lazily generates and caches a reversed `AudioBuffer` only for tracks that actually toggle `reverse: true` (or P-lock `reverse`), evicting unreferenced buffers when switching projects.
3. **Zero-Cost Idle DSP Bypassing + `ecoMode`:**
   * Per-track Insert FX nodes are physically bypassed/disconnected from the Web Audio routing chain when `enabled === false` or mix/drive is neutral.
   * `ecoMode` relaxes scheduler interval from `25ms` to `40ms` (`0.24s` lookahead), uses lightweight feedback reverb instead of long convolution IRs, caps per-track polyphony, and throttles `<canvas>` playhead redraws to `30fps`.
4. **Modern Live Resampler (`AudioWorklet` with `ScriptProcessorNode` fallback):**
   * Captures Master Bus (or soloed tracks) directly into a normalized `44.1 kHz` buffer, auto-tags it `'Resampled'`, stores its WAV blob in IndexedDB, and optionally assigns it directly to any Track `1–8` for immediate slicing!

---

## 6. Unified Data & IndexedDB Storage Architecture

### 6.1 Isolated Database Schema (`suite_sample_groovebox_db`, Version `1`)
Extends Studio Suite's strict isolation rule (`${storageNamespace}_db`) with dedicated object stores so lightweight JSON autosaves never serialize megabytes of binary audio:

| Object Store | Key | Contents & Purpose |
| :--- | :--- | :--- |
| `projects` | `id` (`string`) | `StoredPatchRecord<SamplerGrooveboxProject>` — Lightweight JSON (<150 KB); tracks reference samples strictly by `sampleId`. |
| `autosave` | `'last_session'` | Debounced (`2,500 ms` after edits settle, **never** mid-step-tick) lightweight `SamplerGrooveboxProject` snapshot. |
| `sampleBlobs` | `sampleId` (`sha256-...` or `factory-...`) | `StoredSampleBlob` — Raw 16-bit 44.1 kHz WAV `Blob`, metadata (`name`, `duration`, `channels`, `tags`, `peaks128`), deduplicated by SHA-256 content hash! |
| `sampleKits` | `kitId` | `StoredSampleKit` — 8-slot Bank configurations (`sampleId` + `SampleEngineConfig` per slot) for instant 8-track kit swapping without overwriting patterns. |
| `samplePresets` | `presetId` | Single-track sample patch presets (`sampleId` + `SampleEngineConfig` + tags). |

### 6.2 Core TypeScript Interfaces (`src/instruments/sample-groovebox/types.ts`)
Designed for **1:1 compatibility** with `src/instruments/groovebox/types.ts`:

```ts
export type SamplePlaybackMode = 'oneshot' | 'gate' | 'loop';
export type SampleKeyMappingMode = 'chromatic' | 'slice';
export type ChokeGroup = 0 | 1 | 2 | 3 | 4; // 0 = Off

export type SampleCategoryTag =
  | 'Factory'
  | 'User'
  | 'Drums'
  | 'Percussion'
  | 'Bass'
  | 'Synth'
  | 'Chord'
  | 'Loop'
  | 'FX'
  | 'Resampled';

export interface SampleSlice {
  id: number;        // 0..31
  name?: string;
  startSec: number;  // Non-destructive pointer into AudioBuffer
  endSec: number;
}

export interface SampleModMatrixSlot {
  id: number;        // 0..7
  enabled: boolean;
  source:
    | 'lfo1'
    | 'lfo2'
    | 'filterEnv'
    | 'modEnv'
    | 'velocity'
    | 'keyTrack'
    | 'voiceRandom'
    | 'kaossX'
    | 'kaossY'
    | 'macro1'
    | 'macro2';
  curve: 'linear' | 'exponential' | 's-curve' | 'stepped';
  depth: number;     // -1.0 to +1.0
  destination:
    | 'pitch'
    | 'sampleStart'
    | 'loopLength'
    | 'cutoff'
    | 'resonance'
    | 'drive'
    | 'pan'
    | 'level'
    | 'ampAttack'
    | 'ampDecay'
    | 'lfo1Rate'
    | 'reverbSend'
    | 'delaySend';
}

export interface SampleEngineConfig {
  sampleId: string | null;
  sampleName: string;
  gainDb: number;                  // -18..+12 dB
  playbackMode: SamplePlaybackMode;
  keyMappingMode: SampleKeyMappingMode;
  rootNote: number;                // Default 60 (C4)
  polyVoices: number;              // 1..6
  chokeGroup: ChokeGroup;
  reverse: boolean;
  zeroCrossSnap: boolean;

  // Non-destructive region pointers (seconds, clamped to buffer.duration)
  trimStartSec: number;
  trimEndSec: number;
  loopStartSec: number;
  loopEndSec: number;
  loopCrossfadeMs: number;         // 0..50 ms clickless loop blend
  slices: SampleSlice[];

  // Pitch & Glide
  pitch: {
    coarseSemis: number;           // -24..+24
    fineCents: number;             // -100..+100
    glideTimeMs: number;           // 0..1000
    pitchEnvSemis: number;         // -24..+24
    keyTrack: boolean;
  };

  // Multi-Mode Filter (Matches Groovebox v4 FilterType)
  filter: {
    type: 'lp12' | 'lp24' | 'bp12' | 'hp12' | 'notch';
    cutoff: number;                // 20..20000 Hz
    resonance: number;             // 0.5..20 Q
    drive: number;                 // 0..1
    keyTrack: number;              // 0..1
    envDepth: number;              // -1..1
    velocityTimbre: number;        // 0..1
  };

  // Envelopes & LFOs
  ampEnv: { attack: number; decay: number; sustain: number; release: number };
  filterEnv: { attack: number; decay: number; sustain: number; release: number };
  lfo1: { wave: 'sine' | 'triangle' | 'saw' | 'square' | 'sample-hold'; sync: boolean; rateHz: number; rateDiv: Subdivision; fadeIn: number; retrigger: boolean };
  lfo2: { wave: 'sine' | 'triangle' | 'saw' | 'square' | 'sample-hold'; sync: boolean; rateHz: number; rateDiv: Subdivision; fadeIn: number; retrigger: boolean };
  modMatrix: SampleModMatrixSlot[];

  // Beginner Mode 6-Macro Snapshot
  beginnerMacros: {
    pitch: number;       // 0..1 (-12..+12 st, 0.5 = 0 st)
    brightness: number;  // 0..1 (Filter cutoff)
    punch: number;       // 0..1 (Transient punch / pitch zap)
    tail: number;        // 0..1 (Amp decay/release)
    startTrim: number;   // 0..1 (Normalized start offset scrub)
    grit: number;        // 0..1 (Drive / saturation)
  };
}

export interface SamplerTrackConfig {
  index: number;                   // 0..7 (or 0..15 in future hybrid)
  engineType: 'sample';            // Discriminator for future 16-track merge!
  name: string;
  icon: string;
  color: string;
  isDrum: boolean;
  presetName: string;
  sample: SampleEngineConfig;
  insertFx: InsertFxUnit[];        // Exact same type as Groovebox v4
  voiceLeading: boolean;
  chordStrumMs: number;
  mixer: {
    volume: number;
    pan: number;
    stereoWidth: number;
    bassMonoHz: number;
    reverbSend: number;
    delaySend: number;
    mute: boolean;
    solo: boolean;
  };
  recordArmed: boolean;
  recordLocked: boolean;
}
```
*(Note: `StepData` keeps `notes: NoteEvent[]`, `velocity`, `microTiming`, `ratchet`, `ratchetCurve`, `probability`, `condition`, and `pLocks: Record<string, number>`—where P-locking a slice on a step simply writes `pLocks.sliceIndex` or maps `noteEvent.midiNote - 48` in `Slice` mode, maintaining 100% compatibility with Groovebox v4 patterns!)*

---

## 7. Clean 3-Tab Library & Project Drawer (`LibraryProjectDrawer.tsx`)

Replaces scattered save/load/import dropdown items with a single, touch-friendly modal/drawer accessible from `TransportBar` **and** from `SampleEngineTab`'s `Browse` button:

1. **Tab 1 — `📁 PROJECTS`:**
   * **Starter / Demo Projects:** 3–4 curated beat projects (`808 Classic Bounce`, `Lo-Fi Chopped Breaks`, `Jungle / Breakbeat Science`, `Dub Techno Chords`).
   * **User Saved Projects:** Searchable list showing Project Name, BPM, Pattern count, Last Modified timestamp, with 1-tap **Load**, **Save Over**, **Save As**, **Duplicate**, and **Delete**.
2. **Tab 2 — `🥁 KITS & SAMPLES`:**
   * **Sub-view Switcher:** `8-Track Kits` | `Single Samples` | `Track Presets`.
   * **Category Filter Pills:** `All`, `Factory`, `User`, `Drums`, `Percussion`, `Bass`, `Chord`, `Loop`, `FX`, `Resampled`.
   * **Instant Search + Tap-to-Audition Preview:** Tapping speaker/waveform previews the sample directly through master output; **Load to Track X** button assigns immediately with Undo support.
   * **Save Current 8 Tracks as Kit:** Saves all 8 `SampleEngineConfig`s + `sampleId`s as a reusable user kit.
3. **Tab 3 — `📦 IMPORT / EXPORT & STORAGE`:**
   * **Import Audio Files:** Drag-and-drop or multi-file picker (`.wav`, `.ogg`, `.mp3`, `.flac`) → runs 44.1 kHz / 30s normalizer → deduplicates by SHA-256 → adds to `User` library.
   * **Portable `.zip` Project Bundle Export / Import:** Bundles `project.json` (with `{ instrumentId: 'sample-groovebox', schemaVersion: 'v1.0' }` envelope) + all referenced non-factory `.wav` blobs into a single self-contained `.sgb.zip` archive (using lightweight zero-bloat `fflate` or built-in pure-TS ZIP writer so external dependencies stay minimal!).
   * **Audio Bounce Exports:** `Export Master WAV`, `Export 8 Stems WAV`, `Export MIDI`.
   * **Storage Health Meter & Garbage Collector:** Displays IndexedDB blob count & MB used + **"Clean Unused Samples"** button (scans all saved `projects` + `autosave` + `sampleKits`, purging orphaned user blobs with confirmation).

---

## 8. Out-of-the-Box Factory Kits Strategy (Zero Dead Links!)

Notice that `public/presets/` currently has no `.wav` files yet. To guarantee **100% immediate playability on first boot** with zero 404 errors *and* seamless support for custom WAV files in `public/presets/`:
1. **Dual-Source Factory Kit Loader (`factorySampleGenerator.ts` + `presets.json`):**
   * Supports loading static `16-bit / 44.1 kHz` `.wav` files from `/presets/<kit>/...` whenever present in `public/presets/`.
   * **Built-in Procedural OfflineAudioContext WAV Baker:** For any factory kit slot whose static `.wav` is not yet placed in `public/presets/`, the loader deterministically renders studio-grade, normalized `44.1 kHz` `AudioBuffer`s once on startup (e.g., punchy 808 kicks, crispy snares, metallic hats, vinyl dusty breaks with pre-sliced Amen/boom-bap drum loop on Track 8, deep sub-basses, lush dub minor chords, jungle stabs) via `OfflineAudioContext` in `<80ms`!
   * Result: Every starter kit (`808 Classic Kit`, `Lo-Fi Breaks & Chops`, `UK Garage & Jungle`, `Dub Chord Lab`) plays rich, real `AudioBuffer` waveforms—with visible waveforms, real slicing, reversing, and chromatic pitching—immediately on day one, and automatically upgrades any slot if you later drop custom `.wav` files into `public/presets/`.

### 8.1 On-Demand CC0 Online Packs & Drag-and-Drop Pack Import
* **Curated On-Demand CC0 Packs (Zero API Key / Zero CORS Friction):**
  * `LibraryProjectDrawer` (`Kits & Samples` tab) supports fetching a lightweight `catalog.json` from a CORS-friendly CDN (e.g., a dedicated `audio-studio-samples` GitHub repo served via `jsDelivr`) to browse and lazy-download additional royalty-free CC0 kits and loops on demand without bloating the main app bundle.
* **Universal Drag-and-Drop Pack Import (`.wav` / `.ogg` / `.mp3` / `.flac` / `.zip`):**
  * Users can drag-and-drop individual audio files or entire downloaded `.zip` sample packs (from Freesound, 99Sounds, Bedroom Producers Blog, etc.) into the `Import` tab; `sampleImportPipeline.ts` automatically normalizes them to 44.1 kHz, caps at 30s, deduplicates via SHA-256, and indexes them into `sampleBlobs`.

---

## 9. Proposed File & Module Breakdown

```text
src/
├── core/
│   ├── registry.ts                          # + Register SampleGrooveboxDefinition
│   └── sampleStorage.ts                     # Reusable IndexedDB Blob + Kit + Hash deduplication store (shared with future 3rd hybrid app!)
└── instruments/
    └── sample-groovebox/
        ├── index.ts                         # InstrumentDefinition ('sample-groovebox', '#10B981')
        ├── sample-groovebox.css             # Scoped .inst-sample-groovebox theme (mirrors groovebox.css)
        ├── types.ts                         # Isomorphic types compatible with groovebox/types.ts
        ├── SampleGrooveboxRoot.tsx          # Lean orchestrator (<800 lines; state/hooks cleanly modularized)
        ├── audio/
        │   ├── SampleVoiceEngine.ts         # ★ PURE CLOCKLESS VOICE ENGINE (reusable in 3rd hybrid app!)
        │   ├── TrackChannelStrip.ts         # ★ Reusable per-track Insert FX + Mixer + Sends graph
        │   ├── SampleGrooveboxEngine.ts     # Master clock, bus FX, performance overrides, offline stem/WAV bounce, resampler
        │   ├── sampleImportPipeline.ts      # OfflineAudioContext 44.1kHz resampler, mono-detector, 30s cap, SHA-256 hash, peak pyramid
        │   ├── transientSlicer.ts           # Equal-division + onset-energy transient detector + zero-crossing snapper
        │   ├── zipBundleIo.ts               # Self-contained project.json + WAV blobs .zip packager/unpackager
        │   └── MidiExporter.ts              # Pattern/Song MIDI export
        ├── presets/
        │   ├── factorySampleGenerator.ts    # Hybrid static WAV fetcher + deterministic OfflineAudioContext factory kit baker
        │   └── factoryProjects.ts           # Starter kits, scales, groove templates, and demo projects
        └── components/
            ├── TransportBar.tsx             # Identical Groovebox v4 HUD + Library Drawer & Resample triggers
            ├── StepSequencerGrid.tsx        # 8-track step grid (40x40px+ targets, Euclidean, ratchets, ties, P-locks)
            ├── LibraryProjectDrawer.tsx     # ★ 3-Tab Modal/Drawer (Projects | Kits & Samples | Import/Export & GC)
            ├── WaveformSlicerCanvas.tsx     # ★ Reusable 60fps peak canvas + trim/loop/slice drag handles + zoom
            └── tabs/
                ├── SampleEngineTab.tsx      # ★ Beginner (6 Macros + Quick Chop) & Pro (Slicer + Filter + Env + ModMatrix)
                ├── MixerFxTab.tsx           # 8-channel mixer + 11 Insert FX + Global FX
                ├── PadsArpTab.tsx           # Dual Chromatic / 16-Slice MPC pad bank + Arpeggiator
                ├── KaossPadTab.tsx          # XY pad with sampleStart / loopLength / filter / FX targets
                ├── PerformanceTab.tsx       # Clip matrix + Deck A/B crossfader + Punch-in FX
                ├── PianoRollSongTab.tsx     # Dual Chromatic Note / Named Slice-Lane piano roll + Velocity lane
                └── SongArrangerTab.tsx      # Song timeline & 8-col arrangement grid
```

---

## 10. Phased Implementation Roadmap (For Verification Before Coding)

1. **Phase 1 — Core Types, IndexedDB Sample Pool & Factory Sample Pipeline:**
   * Create `types.ts`, `src/core/sampleStorage.ts` (`projects`, `autosave`, `sampleBlobs`, `sampleKits` + SHA-256 deduplication + garbage collector), `sampleImportPipeline.ts` (44.1 kHz / 30s / mono-downmix / peak cache), `transientSlicer.ts`, and `factorySampleGenerator.ts` (4 full 8-track starter kits + demo patterns).
2. **Phase 2 — Modular Audio Engine (`SampleVoiceEngine` + `TrackChannelStrip` + `SampleGrooveboxEngine`):**
   * Implement clockless `SampleVoiceEngine` (`oneshot`/`gate`/`loop`, `chromatic`/`slice`, choke groups with 4ms anti-click ramps, reverse buffer cache, filter/drive/ADSR/LFO/ModMatrix, P-Locks).
   * Wire into `TrackChannelStrip` (11 Insert FX + sidechain + sends) and `SampleGrooveboxEngine` (lookahead scheduler, Punch-In FX, Live Resampler, Master/8-Stem WAV export).
3. **Phase 3 — `<WaveformSlicerCanvas />`, `<SampleEngineTab />` & `<LibraryProjectDrawer />`:**
   * Build the 60fps touch-ready waveform editor (Start/End/Loop flags, Zoom, Equal `4/8/16/32` & Transient Auto-Slice, Tap-to-Audition).
   * Build `SampleEngineTab` with full Beginner (6-Macro + Mutate + A/B) and Pro views.
   * Build the 3-tab `LibraryProjectDrawer` + `.zip` bundle import/export.
4. **Phase 4 — Full Workspace Assembly, 6 Sibling Tabs & Studio Suite Registration:**
   * Assemble `TransportBar`, `StepSequencerGrid`, `MixerFxTab`, Slice-aware `PadsArpTab`, `KaossPadTab`, `PerformanceTab`, Slice-aware `PianoRollSongTab`, and `SongArrangerTab` inside `SampleGrooveboxRoot.tsx`.
   * Register in `src/core/registry.ts`, verify deterministic `InstrumentHandle` teardown, TypeScript (`tsc -b`), `oxlint`, and production Vite build.

---

## 11. Checklist: How the Future 3rd Instrument (`16-Track Hybrid`) Will Be Assembled Later

When both `groovebox` and `sample-groovebox` are complete and battle-tested, creating the 3rd `hybrid-groovebox` instrument will require **zero edits** to either existing instrument:
1. Create `src/instruments/hybrid-groovebox/` with `tracks` length `16` (`0–7` `engineType: 'sample'`, `8–15` `engineType: 'synth'`) and a top sequencer **Bank Pill (`Samples 1–8` | `Synths 9–16` | `All 16 Compact`)**.
2. Instantiate **one** master `AudioContext`, **one** lookahead scheduler, and `16` `TrackChannelStrip` instances.
3. Route Tracks `0–7` triggers to `SampleVoiceEngine` and Tracks `8–15` triggers to `SynthVoiceEngine`.
4. Render `<SampleEngineTab />` when `focusedTrack.engineType === 'sample'` and `<SynthEngineTab />` when `focusedTrack.engineType === 'synth'`, backed by `src/core/sampleStorage.ts` + `<LibraryProjectDrawer />` (with an added `Synth Patches` filter pill).
5. Include a 1-function importer that loads any standalone `groovebox` project into Tracks `8–15` or any `sample-groovebox` project into Tracks `0–7`!
