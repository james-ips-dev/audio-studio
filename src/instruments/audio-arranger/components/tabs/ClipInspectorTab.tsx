/**
 * src/instruments/audio-arranger/components/tabs/ClipInspectorTab.tsx
 *
 * Precision Non-Destructive Single-Clip & Region Editor (Audacity / GarageBand Inspector):
 * - High-resolution source waveform view showing active [trimStartSec .. trimEndSec] window
 * - Tactile `RotaryKnob`s for Gain, Speed/Pitch (`playbackRate`), Fade-In, Fade-Out & Trim
 * - 1-Click "Fit to 1 / 2 / 4 Bars", Loop Repeat toggle, Reverse, Non-Destructive Normalize,
 *   Split at Playhead, Duplicate, and "Export Selected Clip (.WAV)"!
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import {
  getWaveformMipmaps,
  measureRegionPeakAmplitude,
} from '../../audio/waveformPeaks';
import {
  gainToDbString,
  getClipSingleCycleSec,
  getSecondsPerBar,
  type ArrangerClip,
  type ArrangerProject,
} from '../../types';

export interface ClipInspectorTabProps {
  project: ArrangerProject;
  selectedClip: ArrangerClip | null;
  audioBuffer: AudioBuffer | undefined;
  onBeginGesture: () => void;
  onUpdateClipLive: (
    clipId: string,
    updater: (prev: ArrangerClip) => ArrangerClip
  ) => void;
  onCommitClipChange: (
    clipId: string,
    updater: (prev: ArrangerClip) => ArrangerClip
  ) => void;
  onSplitAtPlayhead: () => void;
  onDuplicateClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onExportSelectedClipWav: (clipId: string) => void;
  onPromptImportAudio: () => void;
  onSelectFirstClip: () => void;
}

export const ClipInspectorTab: React.FC<ClipInspectorTabProps> = ({
  project,
  selectedClip,
  audioBuffer,
  onBeginGesture,
  onUpdateClipLive,
  onCommitClipChange,
  onSplitAtPlayhead,
  onDuplicateClip,
  onDeleteClip,
  onExportSelectedClipWav,
  onPromptImportAudio,
  onSelectFirstClip,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mipmaps = useMemo(
    () => (audioBuffer ? getWaveformMipmaps(audioBuffer) : null),
    [audioBuffer]
  );

  // Draw full source buffer overview with highlighted trim region
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !selectedClip) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(180, Math.floor(rect.width));
    const h = Math.max(68, Math.floor(rect.height));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0A0D14';
    ctx.fillRect(0, 0, w, h);

    const midY = h * 0.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    if (!mipmaps || !audioBuffer) return;

    const totalDur = Math.max(0.05, audioBuffer.duration);
    const lvl = mipmaps.levels[0];
    const gain = Math.max(0, Math.min(2, selectedClip.gain));

    const trimStartX = (selectedClip.trimStartSec / totalDur) * w;
    const trimEndX = (selectedClip.trimEndSec / totalDur) * w;

    // Highlight active trimmed region
    ctx.fillStyle = `${selectedClip.color}22`;
    ctx.fillRect(trimStartX, 0, Math.max(2, trimEndX - trimStartX), h);

    for (let x = 0; x < w; x++) {
      const t0 = (x / w) * totalDur;
      const t1 = ((x + 1) / w) * totalDur;
      const srcT0 = selectedClip.reversed ? totalDur - t1 : t0;
      const srcT1 = selectedClip.reversed ? totalDur - t0 : t1;
      const b0 = Math.max(
        0,
        Math.min(
          lvl.bucketCount - 1,
          Math.floor((srcT0 * mipmaps.sampleRate) / lvl.blockSize)
        )
      );
      const b1 = Math.max(
        b0,
        Math.min(
          lvl.bucketCount - 1,
          Math.ceil((srcT1 * mipmaps.sampleRate) / lvl.blockSize)
        )
      );
      let mn = 0;
      let mx = 0;
      for (let b = b0; b <= b1; b++) {
        if (lvl.minPeaks[b] < mn) mn = lvl.minPeaks[b];
        if (lvl.maxPeaks[b] > mx) mx = lvl.maxPeaks[b];
      }
      const inTrim = x >= trimStartX && x <= trimEndX;
      ctx.fillStyle = inTrim
        ? selectedClip.color
        : 'rgba(148, 163, 184, 0.25)';
      const topY = midY - Math.min(1, mx * gain) * (h * 0.44);
      const botY = midY - Math.max(-1, mn * gain) * (h * 0.44);
      ctx.fillRect(x, topY, 1, Math.max(1.2, botY - topY));
    }

    // Trim Start & End boundary flags
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(trimStartX, 0);
    ctx.lineTo(trimStartX, h);
    ctx.moveTo(trimEndX, 0);
    ctx.lineTo(trimEndX, h);
    ctx.stroke();
  }, [selectedClip, audioBuffer, mipmaps]);

  if (!selectedClip) {
    return (
      <div className="h-full min-h-0 rounded-xl border border-white/10 studio-module-synth p-3 flex flex-col items-center justify-center text-center gap-2">
        <div className="font-studio-mono text-xs font-bold text-white">
          ✂️ NO AUDIO CLIP SELECTED
        </div>
        <p className="font-studio-mono text-[10px] text-gray-400 max-w-md">
          Click any clip on the timeline to inspect & sculpt its waveform, fades, gain, pitch/speed, and loop cycles—or import an audio file to start editing immediately.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 mt-1 font-studio-mono text-[10px]">
          <button
            type="button"
            onClick={onPromptImportAudio}
            className="px-3 py-1.5 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/50 text-purple-200 font-bold cursor-pointer"
          >
            + IMPORT AUDIO FILE (WAV / MP3 / OGG)
          </button>
          {project.clips.length > 0 && (
            <button
              type="button"
              onClick={onSelectFirstClip}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold cursor-pointer"
            >
              SELECT FIRST CLIP
            </button>
          )}
        </div>
      </div>
    );
  }

  const maxSourceSec = audioBuffer
    ? audioBuffer.duration
    : Math.max(selectedClip.trimEndSec, selectedClip.durationSec);
  const singleCycleSec = getClipSingleCycleSec(selectedClip);
  const spBar = getSecondsPerBar(project.bpm, project.beatsPerBar);

  const handleFitToBars = (bars: 1 | 2 | 4 | 8) => {
    const rawTrimSpan = Math.max(
      0.05,
      selectedClip.trimEndSec - selectedClip.trimStartSec
    );
    const targetDurSec = bars * spBar;
    const nextRate = Math.max(
      0.25,
      Math.min(4.0, Number((rawTrimSpan / targetDurSec).toFixed(4)))
    );
    onCommitClipChange(selectedClip.id, (c) => ({
      ...c,
      playbackRate: nextRate,
      durationSec: Number((rawTrimSpan / nextRate).toFixed(4)),
      loopEnabled: false,
    }));
  };

  const handleNormalizeClip = () => {
    if (!audioBuffer) return;
    const pk = measureRegionPeakAmplitude(
      audioBuffer,
      selectedClip.trimStartSec,
      selectedClip.trimEndSec
    );
    if (pk <= 0.001) return;
    const targetLinear = Math.pow(10, -0.5 / 20); // -0.5 dBFS
    const nextGain = Math.max(
      0.1,
      Math.min(2.0, Number((targetLinear / pk).toFixed(3)))
    );
    onCommitClipChange(selectedClip.id, (c) => ({ ...c, gain: nextGain }));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 h-full min-h-0">
      {/* Left 5 Cols: Source Buffer Waveform Overview & Quick Actions */}
      <div className="lg:col-span-5 rounded-xl border border-white/10 studio-module-synth p-2 flex flex-col justify-between gap-1.5 min-h-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selectedClip.color }}
            />
            <input
              type="text"
              value={selectedClip.name}
              onChange={(e) =>
                onUpdateClipLive(selectedClip.id, (c) => ({
                  ...c,
                  name: e.target.value,
                }))
              }
              className="bg-black/40 border border-white/10 rounded px-2 py-0.5 font-studio-mono text-[10.5px] font-bold text-white min-w-0 flex-1"
            />
          </div>
          <span className="font-studio-mono text-[9px] text-gray-400 shrink-0">
            {selectedClip.durationSec.toFixed(2)}s
          </span>
        </div>

        {/* High-Contrast Source Buffer Trim Preview */}
        <div className="relative flex-1 min-h-[76px] rounded-lg border border-white/10 overflow-hidden bg-[#0A0D14]">
          <canvas
            ref={previewCanvasRef}
            className="aa-dark-canvas w-full h-full block"
          />
          <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between font-studio-mono text-[8px] text-gray-300 pointer-events-none">
            <span>
              TRIM: {selectedClip.trimStartSec.toFixed(2)}s →{' '}
              {selectedClip.trimEndSec.toFixed(2)}s
            </span>
            <span>
              SRC: {maxSourceSec.toFixed(2)}s
            </span>
          </div>
        </div>

        {/* Musical Fit-to-Timeblock & Destructive-Free Utility Row */}
        <div className="flex flex-wrap items-center gap-1 font-studio-mono text-[9px]">
          <span className="text-gray-400 font-bold mr-0.5">FIT:</span>
          {([1, 2, 4, 8] as const).map((bars) => (
            <button
              key={bars}
              type="button"
              onClick={() => handleFitToBars(bars)}
              title={`Time-fit clip speed to match ${bars} bar(s) at ${project.bpm} BPM`}
              className="px-1.5 py-1 rounded bg-white/5 hover:bg-purple-500/25 border border-white/10 text-gray-200 font-bold cursor-pointer"
            >
              {bars}B
            </button>
          ))}

          <button
            type="button"
            onClick={handleNormalizeClip}
            title="Non-destructively set clip gain so peak hits -0.5 dBFS"
            className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 font-bold cursor-pointer"
          >
            ⚡ NORM
          </button>

          <button
            type="button"
            onClick={() =>
              onCommitClipChange(selectedClip.id, (c) => ({
                ...c,
                reversed: !c.reversed,
              }))
            }
            className={`px-2 py-1 rounded border font-bold cursor-pointer ${
              selectedClip.reversed
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-white/5 hover:bg-white/10 text-gray-200 border-white/10'
            }`}
          >
            ⇄ REV
          </button>

          <button
            type="button"
            onClick={() =>
              onCommitClipChange(selectedClip.id, (c) => {
                const nextLoop = !c.loopEnabled;
                return {
                  ...c,
                  loopEnabled: nextLoop,
                  durationSec: nextLoop
                    ? Math.max(c.durationSec, singleCycleSec * 2)
                    : singleCycleSec,
                };
              })
            }
            className={`px-2 py-1 rounded border font-bold cursor-pointer ${
              selectedClip.loopEnabled
                ? 'bg-purple-400 text-black border-purple-300'
                : 'bg-white/5 hover:bg-white/10 text-gray-200 border-white/10'
            }`}
          >
            🔁 LOOP
          </button>

          {selectedClip.loopEnabled && (
            <button
              type="button"
              onClick={() =>
                onCommitClipChange(selectedClip.id, (c) => ({
                  ...c,
                  durationSec: Number(
                    (c.durationSec + singleCycleSec).toFixed(4)
                  ),
                }))
              }
              title="Append one more loop instance at the end of this clip"
              className="px-1.5 py-1 rounded bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/40 text-purple-200 font-bold cursor-pointer"
            >
              +1×
            </button>
          )}
        </div>
      </div>

      {/* Right 7 Cols: Precision Rotary Knobs & Single-Clip Export */}
      <div className="lg:col-span-7 rounded-xl border border-white/10 studio-module-fx p-2.5 flex flex-col justify-between gap-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 pb-1.5 font-studio-mono text-[9.5px]">
          <span className="font-bold text-purple-200 uppercase tracking-wider">
            🎛️ NON-DESTRUCTIVE CLIP PARAMETERS
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={onSplitAtPlayhead}
              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold cursor-pointer"
            >
              ✂️ SPLIT AT PLAYHEAD
            </button>
            <button
              type="button"
              onClick={() => onDuplicateClip(selectedClip.id)}
              className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold cursor-pointer"
            >
              ⧉ DUPLICATE
            </button>
            <button
              type="button"
              onClick={() => onExportSelectedClipWav(selectedClip.id)}
              title="Render and download ONLY this edited clip as a 48kHz Stereo WAV"
              className="px-2 py-0.5 rounded bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/50 text-purple-200 font-bold cursor-pointer"
            >
              💾 BOUNCE CLIP WAV
            </button>
            <button
              type="button"
              onClick={() =>
                onCommitClipChange(selectedClip.id, (c) => ({
                  ...c,
                  muted: !c.muted,
                }))
              }
              className={`px-2 py-0.5 rounded border font-bold cursor-pointer ${
                selectedClip.muted
                  ? 'bg-rose-500 text-black border-rose-300'
                  : 'bg-white/5 text-gray-300 border-white/10'
              }`}
            >
              {selectedClip.muted ? 'MUTED' : 'MUTE'}
            </button>
            <button
              type="button"
              onClick={() => onDeleteClip(selectedClip.id)}
              className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-300 font-bold cursor-pointer"
            >
              🗑
            </button>
          </div>
        </div>

        {/* 6 Tactile Hardware Rotary Knobs */}
        <div
          onPointerDown={() => onBeginGesture()}
          className="grid grid-cols-3 sm:grid-cols-6 gap-2 items-center justify-items-center py-1"
        >
          <RotaryKnob
            size="sm"
            label="CLIP GAIN"
            value={selectedClip.gain}
            min={0}
            max={2}
            step={0.01}
            defaultValue={1}
            accentColor={selectedClip.color}
            formatValue={(v) => gainToDbString(v)}
            onChange={(val) =>
              onUpdateClipLive(selectedClip.id, (c) => ({ ...c, gain: val }))
            }
          />

          <RotaryKnob
            size="sm"
            label="SPEED / PITCH"
            value={selectedClip.playbackRate}
            min={0.25}
            max={4}
            step={0.01}
            defaultValue={1}
            accentColor="#38BDF8"
            formatValue={(v) => `${v.toFixed(2)}×`}
            onChange={(rate) =>
              onUpdateClipLive(selectedClip.id, (c) => {
                const rawSpan = Math.max(0.04, c.trimEndSec - c.trimStartSec);
                const nextCycle = rawSpan / rate;
                return {
                  ...c,
                  playbackRate: rate,
                  durationSec: c.loopEnabled
                    ? c.durationSec
                    : Number(nextCycle.toFixed(4)),
                };
              })
            }
          />

          <RotaryKnob
            size="sm"
            label="FADE IN"
            value={selectedClip.fadeInSec}
            min={0}
            max={Math.max(0.05, selectedClip.durationSec * 0.9)}
            step={0.01}
            defaultValue={0}
            accentColor="#34D399"
            formatValue={(v) => `${v.toFixed(2)}s`}
            onChange={(fadeInSec) =>
              onUpdateClipLive(selectedClip.id, (c) => ({
                ...c,
                fadeInSec: Math.min(
                  Math.max(0, c.durationSec - c.fadeOutSec - 0.01),
                  fadeInSec
                ),
              }))
            }
          />

          <RotaryKnob
            size="sm"
            label="FADE OUT"
            value={selectedClip.fadeOutSec}
            min={0}
            max={Math.max(0.05, selectedClip.durationSec * 0.9)}
            step={0.01}
            defaultValue={0}
            accentColor="#34D399"
            formatValue={(v) => `${v.toFixed(2)}s`}
            onChange={(fadeOutSec) =>
              onUpdateClipLive(selectedClip.id, (c) => ({
                ...c,
                fadeOutSec: Math.min(
                  Math.max(0, c.durationSec - c.fadeInSec - 0.01),
                  fadeOutSec
                ),
              }))
            }
          />

          <RotaryKnob
            size="sm"
            label="TRIM START"
            value={selectedClip.trimStartSec}
            min={0}
            max={Math.max(0.02, selectedClip.trimEndSec - 0.05)}
            step={0.01}
            defaultValue={0}
            accentColor="#F59E0B"
            formatValue={(v) => `${v.toFixed(2)}s`}
            onChange={(trimStartSec) =>
              onUpdateClipLive(selectedClip.id, (c) => {
                const nextSpan = Math.max(0.05, c.trimEndSec - trimStartSec);
                const nextCycle = nextSpan / Math.max(0.25, c.playbackRate);
                return {
                  ...c,
                  trimStartSec,
                  durationSec: c.loopEnabled
                    ? c.durationSec
                    : Number(nextCycle.toFixed(4)),
                };
              })
            }
          />

          <RotaryKnob
            size="sm"
            label="TRIM END"
            value={selectedClip.trimEndSec}
            min={Math.min(maxSourceSec, selectedClip.trimStartSec + 0.05)}
            max={Math.max(0.1, maxSourceSec)}
            step={0.01}
            defaultValue={maxSourceSec}
            accentColor="#F59E0B"
            formatValue={(v) => `${v.toFixed(2)}s`}
            onChange={(trimEndSec) =>
              onUpdateClipLive(selectedClip.id, (c) => {
                const nextSpan = Math.max(0.05, trimEndSec - c.trimStartSec);
                const nextCycle = nextSpan / Math.max(0.25, c.playbackRate);
                return {
                  ...c,
                  trimEndSec,
                  durationSec: c.loopEnabled
                    ? c.durationSec
                    : Number(nextCycle.toFixed(4)),
                };
              })
            }
          />
        </div>
      </div>
    </div>
  );
};
