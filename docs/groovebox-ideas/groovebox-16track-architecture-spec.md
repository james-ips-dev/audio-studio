# Groovebox Expansion: 16-Track Hybrid (8 Sample + 8 Synth) & Storage Refactor Spec

> **Instruction for Antigravity:** *Review these architectural questions and answers against my existing codebase. Audit how projects, patterns, and synth presets are currently saved and rendered in the menu, identify any tightly coupled or messy storage logic, and propose a clean unified architecture and step-by-step implementation plan before writing code.*

---

## 1. Track Layout & Sequencer Architecture

* **Q: How should the new sample tracks integrate with the existing 8 synth tracks?**
  * **A:** Expand the sequencer from 8 tracks to **16 tracks total**: **Bank A (Tracks 1–8)** will be dedicated `SampleEngine` tracks, and **Bank B (Tracks 9–16)** will keep the existing `SynthEngine` tracks. All 16 tracks share the master lookahead clock, Euclidean generator, probability/conditional triggers, 4-bar (64-step) max pattern length, pattern chaining, song mode, and performance mode.
* **Q: How should the UI handle 16 tracks on smaller/tablet screens without visual clutter?**
  * **A:** Add a clean **Bank Toggle (`Samples 1–8` | `Synths 9–16` | `Mixer/All`)** so the step grid remains large and touch-friendly (minimum `40x40px` targets) on low-end tablets, while keeping global mute/solo/performance controls accessible across both banks.

---

## 2. Sample Engine & Audio Routing

* **Q: How should the `SampleEngine` connect to existing DSP, effects, and modulation?**
  * **A:** Implement a `SampleEngine` voice class matching the existing synth track trigger interface (`trigger(time, note, velocity, stepParams)`). Route each sample track's output directly into the existing **per-track effects chain**, **bus sends**, **XY/chaos pad**, and **8-channel mod matrix** (exposing `playbackRate`, `sampleStart`, `sampleEnd`, `filterCutoff`, and `pan` as mod matrix targets).
* **Q: How should pitch, gates, and choke groups behave on sample tracks?**
  * **A:**
    * **Chromatic Mode:** Map MIDI notes from the Piano Roll to `playbackRate` relative to root note C4 (`Math.pow(2, (midiNote - 60) / 12)`).
    * **Slice Mode:** Map Piano Roll notes (`C3`, `C#3`, `D3`...) directly to individual slice indices (`0..N`).
    * **Playback Mode:** Support **One-Shot** (ignores step gate, plays full slice/sample) and **Gate/ADSR** (obeys step length/note-off), plus **Choke Groups** (e.g., closed hat cuts open hat).

---

## 3. Non-Destructive Sample Editing & Slicing

* **Q: How should samples be sliced and edited without eating up tablet RAM?**
  * **A:** Keep each track's decoded `AudioBuffer` immutable in memory. Store slices as lightweight timestamp pointers (`slices: [{ id, start, end }]`) and trigger them via `sourceNode.start(time, slice.start, slice.end - slice.start)`.
* **Q: What waveform UI and slicing tools are needed?**
  * **A:** Build a dedicated **Sample Editor panel** (shown when a Sample track 1–8 is selected) using an HTML `<canvas>` to render peak waveform data once on load, with draggable start/end trim handles and slice markers rendered via `requestAnimationFrame`. Include **Equal Division** (4, 8, 16 slices) and **Transient Detection** auto-slicing buttons.

---

## 4. Tablet Performance & Memory Optimization

* **Q: What audio specs and memory guardrails should be enforced for low-end tablets?**
  * **A:**
    * Resample and normalize all user-uploaded audio to **44.1 kHz** using `OfflineAudioContext` upon import, and downmix mono sources to 1 channel to halve RAM usage.
    * Enforce a max sample length (e.g., 30 seconds per track) to prevent mobile browser tab crashes.
    * Bypass/disconnect unused per-track DSP nodes when set to neutral so 16 tracks run smoothly without audio buffer underruns.

---

## 5. Storage, Project Management & Preset Menu Refactor

* **Q: How should the messy save/load/preset menu be reorganized in the UI?**
  * **A:** Consolidate all file, autosave, and preset actions into a single, touch-friendly **Library & Project Drawer (or Modal)** divided into three clean tabs:
    1. **Projects:** Full 16-track songs (patterns, chains, song arrangement, mixer, and track references) showing name, BPM, last modified timestamp, and a quick **Save As / Duplicate / Delete** action bar.
    2. **Kits & Presets:** Filterable browser for **8-Track Sample Kits** (Bank A), **Synth Patches** (Bank B), and **Single Samples** with **tag/category filter pills** (`All`, `Factory`, `User`, `Drums`, `Bass`, `Synth`, `FX`, `Resampled`), instant search, and tap-to-preview auditioning.
    3. **Import / Export & Storage:** Clean controls for importing user WAV/OGG files, exporting/importing self-contained `.zip` project bundles (`project.json` + audio files), and viewing/cleaning up browser storage usage.
* **Q: How should autosave and undo/redo history work without lagging the audio thread?**
  * **A:**
    * **Debounced Autosave:** Automatically snapshot lightweight project JSON (excluding binary audio blobs) to a dedicated `autosave` slot in IndexedDB 2–3 seconds after state changes stop—never during active step playback ticks—so browser reloads never lose work.
    * **Command / Snapshot Undo Stack:** Maintain an in-memory circular history stack (e.g., last 20–30 lightweight JSON states) for pattern edits, parameter tweaks, and slice adjustments so users have reliable **Undo / Redo** buttons on touchscreens.
* **Q: How should underlying data persistence be structured so projects, presets, and samples don't collide or bloat?**
  * **A:** Replace scattered `localStorage` keys with a structured **IndexedDB schema** using separate object stores (`projects`, `sampleBlobs`, `sampleKits`, `synthPresets`):
    * **Deduplicated Sample Pool & Garbage Collection:** Store raw audio `Blob`s once in `sampleBlobs` keyed by content hash or `sampleId` so multiple projects reusing the same drum hit don't duplicate disk space, plus a **"Clean Unused Samples"** utility to purge unreferenced user blobs.
    * **Schema Versioning & Migration:** Add a `schemaVersion` field to saved project JSON so existing 8-track synth projects automatically migrate cleanly into Tracks 9–16 without breaking legacy saves.
* **Q: How should starter sample kits and internal resampling integrate into this library?**
  * **A:** Bundle **3–4 factory sample kits** (8 normalized **16-bit / 44.1 kHz WAV** files per kit: Kick, Snare, Closed Hat, Open Hat, Clap, Perc, Bass, FX) in `public/presets/` indexed alongside user kits in the Preset Browser. Also allow **"Resample Bus/Master to Library/Track"** so bounced audio automatically saves into the user's `Resampled` tag category.
