# Audio Jitter, Crunch & Drum Level Fixes Plan

Investigation summary and actionable fix checklist for **GROOVEBOX** (`groovebox`) and **SAMPLER BOX** (`sample-groovebox`) — specifically addressing the crunching/clipping, rhythmic jittering in **Live Matrix** (`performance`) and **Song Arranger** (`song`), and the over-boosted drum levels.

---

## 1. Drum Base Audio Levels (Groovebox `ProSynthModule`)

### Problem
Previous speaker-compensation boosts in `ProSynthModule.ts` multiply together (`baseTrackGain × noiseGain`), pushing drums **12×–40× hotter** than melodic tracks and hard-clipping the always-on `WaveShaperNode` (`driveShaper`) on every hit.

| Track | Current `baseTrackGain` | Current `noiseGain` Mult | Combined Peak (noise = 1) | Default Mixer `volume` |
| :--- | :---: | :---: | :---: | :---: |
| **Kick** (0) | `3.27` | *(none)* | `3.27×` | `0.88` |
| **Snare** (1) | **`2.48`** | **`2.48`** | **`6.15×`** | `0.88` |
| **Hi-Hat / Perc** (2, 3) | **`2.45`** | **`2.40`** | **`5.88×`** | `0.56` |
| **Bass / Lead / Arp** (4, 5, 7) | `0.21` | `0.75` | `0.16×` | `0.76` / `0.62` |
| **Chords** (6) | `0.15` | `0.75` | `0.11×` | `0.62` |

### Affected Files
- `src/instruments/groovebox/audio/synthModules/ProSynthModule.ts` (Kick line ~90, `baseTrackGain` lines ~163–170, `noiseGain` lines ~362–363)
- `src/instruments/groovebox/audio/synthModules/Tr808Module.ts` (output gain `2.2` line ~162)
- `src/instruments/groovebox/audio/synthModules/Tr909Module.ts` (output gain `2.2` line ~161)
- `src/instruments/groovebox/audio/synthModules/LinnDrumModule.ts` (output gain `2.1` line ~161)
- `src/instruments/groovebox/presets/factoryPresets.ts` (default mixer volumes lines ~1715–1722)
- `src/instruments/sample-groovebox/audio/SampleVoiceEngine.ts` (voice `peakGain` clamped up to `2.5` lines ~575–578)

### Fixes
- [x] Lower `ProSynthModule` Kick gain (`3.27` → `0.82`).
- [x] Lower `ProSynthModule` `baseTrackGain` for Snare (`2.48` → `0.46`), Hi-Hat (`2.45` → `0.36`), and Perc (`2.45` → `0.40`).
- [x] Lower `ProSynthModule` `noiseGain` multipliers for Snare (`2.48` → `0.88`), Hi-Hat (`2.4` → `0.78`), and Perc (`2.4` → `0.82`).
- [x] Lower `Tr808Module`, `Tr909Module`, and `LinnDrumModule` output multipliers (`2.1–2.2` → `0.76–0.78`).
- [x] Lower `SampleVoiceEngine` max voice `peakGain` cap (`2.5` → `1.15`).
- [x] Re-balance default mixer volumes in `factoryPresets.ts` once raw voice levels sit inside `[-1, +1]` headroom.

---

## 2. DSP Graph Crunching & Clipping (Both Instruments)

### Problems
1. **Always-in-line `WaveShaperNode`:** Both `GrooveboxAudioEngine.ts` and `TrackChannelStrip.ts` permanently route every track through `driveShaper`, clamping any sample outside `[-1.0, +1.0]` even when Drive and Bitcrusher FX are disabled.
2. **Live `.curve` reallocation on every sync:** `syncMixerAndMasterGraph()` / `syncTrackChannelStrip()` allocate new `Float32Array`s and reassign `driveShaper.curve` live while audio streams through it, and schedule ~280 `AudioParam.setTargetAtTime` calls (~35 per track) without checking if values changed.
3. **Always-active insert FX chain:** Disabled insert FX (Phaser, Flanger, Tape Echo, Ping-Pong Delay, Multimode Filter, plus both the 1.9s stereo `ConvolverNode` and `ecoDly` in Groovebox) remain connected and pull audio-rate DSP even when `wetGain = 0`.
4. **No polyphony cap / voice stealing in Groovebox:** Unlike `SampleVoiceEngine`, `GrooveboxAudioEngine` lets overlapping voices, chords, and ratchets accumulate without limit.
5. **Laptop buffer size:** On desktop UAs with >4 cores, `audioGuard.ts` uses `latencyHint: 'interactive'` (~10ms OS buffer on Windows) with `ecoMode: false`, leaving very little headroom for DSP spikes.

### Affected Files
- `src/instruments/groovebox/audio/GrooveboxAudioEngine.ts`
- `src/instruments/sample-groovebox/audio/TrackChannelStrip.ts`
- `src/core/audioGuard.ts`

### Fixes
- [x] Cache `WaveShaperNode` curves by `(driveAmt, crushBits)` and only assign `driveShaper.curve` / `.oversample` when the cache key actually changes.
- [x] Bypass `driveShaper` (route dry) when both Drive and Bitcrusher are disabled.
- [x] Diff parameter values before calling `setTargetAtTime` in `syncMixerAndMasterGraph()` and `syncTrackChannelStrip()`.
- [x] Disconnect/bypass disabled insert FX branches (Phaser, Flanger, Echo, Ping-Pong) and disconnect unused reverb path (Convolver vs Eco delay) when not active.
- [x] Add per-track polyphony cap and gentle voice stealing (5ms fade-out) to `GrooveboxAudioEngine`.
- [x] Increase normal lookahead window from `150ms` (`25ms` tick) to `200ms` (`20ms` tick) on desktop laptops for extra buffer safety.

---

## 3. Main-Thread Stalls & Scheduler Jitter

### Problems
1. **Zero-debounce IndexedDB autosave (Groovebox only):** `GrooveboxRoot.tsx` calls `storage.saveAutosave(project)` on every `project` state update with no debounce. `storageFactory.ts` opens a new DB connection, structured-clones all 16×8×64 steps (8,192 objects), writes, and closes the DB on every clip launch, FX press/release, or crossfader drag. *(Sampler Box already debounces autosave to 2.5s.)*
2. **Duplicate `engine.updateProject()` calls (Both):** In `PerformanceTab` handlers, both `GrooveboxRoot.tsx` and `SampleGrooveboxRoot.tsx` call `engine.updateProject()` inside the `setProject` updater AND again in `useEffect([project])`.
3. **Full-project undo snapshots on Song Arranger edits (Sampler Box):** Every cell click calls `commitProjectChange`, cloning the full project into `undoStack`.
4. **Main-thread `setInterval(..., 25ms)` lookahead:** With a 150ms lookahead (`ecoMode: false`), any main-thread stall >150ms delays `schedulerTick()`. Clamping missed notes to `Math.max(ctx.currentTime, baseTime)` fires them all in one burst.

### Affected Files
- `src/instruments/groovebox/GrooveboxRoot.tsx` (autosave ~287–289, duplicate `updateProject` ~1506–1597)
- `src/instruments/sample-groovebox/SampleGrooveboxRoot.tsx` (duplicate `updateProject` ~1765–1871, Song Arranger `commitProjectChange` ~1987–1992)
- `src/core/storageFactory.ts` (cache `IDBDatabase` connection instead of open/close per write)

### Fixes
- [x] Debounce `GrooveboxRoot.tsx` autosave to `2500ms` (matching Sampler Box) with an explicit flush on instrument teardown.
- [x] Cache the opened `IDBDatabase` handle in `storageFactory.ts` and `sampleStorage.ts` instead of opening and closing on every transaction.
- [x] Remove duplicate `engine.updateProject()` calls inside `setProject` updaters in both roots; rely on the single `useEffect`.
- [ ] Optionally move the 25ms scheduler interval tick into a Web Worker so background tab throttling or UI work doesn't stall the clock.

---

## 4. UI Re-renders & Non-Composited Animations (Both Instruments)

### Problems
1. **Hidden `StepSequencerGrid` re-rendering:** Remains mounted even on `performance` / `song` tabs (including `100%` Full-Deck mode), re-rendering 128 step buttons every 16th note. `subscribePlayheadStep={(cb) => engine.onPlayheadStep(cb)}` is an unmemoized inline arrow function.
2. **Root `autoFollowBar` re-renders:** `setVisibleBar` at every bar boundary re-renders the entire instrument tree, including `PerformanceTab` (144 buttons) and `SongArrangerTab`.
3. **Unmemoized step counts in `SongArrangerTab`:** Recomputes active step counts across all 16 patterns (8,192 steps) on every render.
4. **`PerformanceTab` polling & idle rAF:**
   - `MIXER` sub-tab runs a 45ms `setInterval` calling `setVuLevels(...)`, re-rendering the entire tab 22×/sec.
   - `KAOSS` sub-tab runs an unconditional 60fps `requestAnimationFrame` loop even when idle, plus `setPerfKaossCoords` on every pointer move.
5. **`.song-cell-playing-glow` CSS animation:** Animates a 3-layer outer + `inset` `box-shadow` in `src/index.css`, causing continuous main-thread repaints.

### Affected Files
- `src/instruments/groovebox/GrooveboxRoot.tsx` & `src/instruments/sample-groovebox/SampleGrooveboxRoot.tsx`
- `src/instruments/groovebox/components/tabs/PerformanceTab.tsx` & `src/instruments/sample-groovebox/components/tabs/PerformanceTab.tsx`
- `src/instruments/groovebox/components/tabs/SongArrangerTab.tsx` & `src/instruments/sample-groovebox/components/tabs/SongArrangerTab.tsx`
- `src/index.css` (`.song-cell-playing-glow` lines ~218–230)

### Fixes
- [x] Memoize `subscribePlayheadStep` with `useCallback` and skip playhead subscriptions in `StepSequencerGrid` when the sequencer is hidden/collapsed.
- [x] Memoize active step counts per pattern in `SongArrangerTab` with `useMemo`.
- [x] Drive `PerformanceTab` VU meter bar heights via DOM refs instead of `setVuLevels` state.
- [x] Only run the `PerformanceTab` Kaoss `requestAnimationFrame` loop while dragging or fading out trails (and update readout via ref during drag).
- [x] Replace `.song-cell-playing-glow` animated `box-shadow` with GPU-composited `opacity` on `::after`.

---

## 5. Live Matrix & Song Arranger Transition Bugs

### Problems
1. **Groovebox quantized clip commits don't notify React:** `GrooveboxAudioEngine.ts` mutates `p.performance.activeTrackPatterns` and `queuedTrackPatterns` in place without notifying React (unlike `SampleGrooveboxEngine`'s `onQueuedClipsCommitted`).
2. **Sampler Box synchronous song-cell notification:** `SampleGrooveboxEngine.ts` calls `notifySongPlayhead(...)` directly inside `schedulerTick()`'s lookahead `while` loop (150–320ms early and blocking the scheduler).
3. **Tied notes bleed across transitions:** Neither engine resets `sustainedStepsRemaining[t]` when switching Song Arranger cells or committing quantized Live Matrix clips, causing tied notes to swallow Beat 1 of the next pattern.
4. **A/B Crossfader snaps at 50%:** Both engines switch pattern IDs abruptly at `xfPos > 0.5` despite listing `DJ EQ / BASS SWAP` and `FILTER MORPH` modes.

### Affected Files
- `src/instruments/groovebox/audio/GrooveboxAudioEngine.ts`
- `src/instruments/sample-groovebox/audio/SampleGrooveboxEngine.ts`

### Fixes
- [x] Add `onQueuedClipsCommitted` callback to `GrooveboxAudioEngine` and subscribe in `GrooveboxRoot.tsx`.
- [x] Emit `SampleGrooveboxEngine.notifySongPlayhead(...)` via the `AudioContext`-synced `requestAnimationFrame` playhead queue (matching Groovebox) instead of calling it synchronously inside `schedulerTick()`, and delay 1-cycle preview stops until the final step finishes sounding.
- [x] Reset `sustainedStepsRemaining` on song-cell boundaries and quantized clip commits in both engines, and preserve `songQueueCursor` cell identity on live Song Matrix edits.
