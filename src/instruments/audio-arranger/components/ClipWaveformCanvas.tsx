/**
 * src/instruments/audio-arranger/components/ClipWaveformCanvas.tsx
 *
 * Viewport-Virtualized 60fps HiDPI `<canvas>` Waveform Renderer for timeline clips:
 * - Uses `getWaveformMipmaps` + `selectBestMipmapLevel` so multi-minute stems and
 *   millisecond zoom levels both draw in O(visibleWidthPx) time.
 * - Renders GarageBand-style tiled loop notches (`loopEnabled`), non-destructive
 *   `clip.gain` scaling, `reversed` waveform orientation, and shaded Fade-In / Fade-Out curves.
 */

import React, { useEffect, useMemo, useRef } from 'react';
import {
  getReversedAudioBuffer,
  getWaveformMipmaps,
  selectBestMipmapLevel,
} from '../audio/waveformPeaks';
import { getClipSingleCycleSec, type ArrangerClip } from '../types';

export interface ClipWaveformCanvasProps {
  clip: ArrangerClip;
  audioBuffer: AudioBuffer | undefined;
  pixelsPerSecond: number;
  visibleOffsetLeftPx: number; // Horizontal offset from clip left edge to visible slice
  visibleWidthPx: number;      // Width of visible slice on screen
  heightPx: number;
}

export const ClipWaveformCanvas: React.FC<ClipWaveformCanvasProps> = React.memo(
  ({
    clip,
    audioBuffer,
    pixelsPerSecond,
    visibleOffsetLeftPx,
    visibleWidthPx,
    heightPx,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const displayBuffer = useMemo(() => {
      if (!audioBuffer) return null;
      return clip.reversed ? getReversedAudioBuffer(audioBuffer) : audioBuffer;
    }, [audioBuffer, clip.reversed]);

    const mipmaps = useMemo(
      () => (displayBuffer ? getWaveformMipmaps(displayBuffer) : null),
      [displayBuffer]
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const cssW = Math.max(1, Math.min(4096, Math.ceil(visibleWidthPx)));
      const cssH = Math.max(16, Math.ceil(heightPx));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.floor(cssW * dpr);
      const targetH = Math.floor(cssH * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const midY = cssH * 0.5;

      // Subtle center zero-line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(cssW, midY);
      ctx.stroke();

      if (!mipmaps || !displayBuffer) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.font = '10px monospace';
        ctx.fillText('Loading waveform...', 8, midY + 3);
        return;
      }

      const rate = Math.max(0.25, Math.min(4.0, clip.playbackRate || 1));
      const singleCycleTlSec = getClipSingleCycleSec(clip);
      const baseTrimStart = clip.reversed
        ? Math.max(0, displayBuffer.duration - clip.trimEndSec)
        : clip.trimStartSec;
      const framesPerPixel = Math.max(
        1,
        (mipmaps.sampleRate * rate) / Math.max(1, pixelsPerSecond)
      );
      const level = selectBestMipmapLevel(mipmaps, framesPerPixel);
      const gainScale = Math.max(0, Math.min(2.0, clip.gain));
      const halfAmp = cssH * 0.45;

      ctx.fillStyle = clip.muted ? 'rgba(148, 163, 184, 0.38)' : clip.color;

      for (let x = 0; x < cssW; x++) {
        const clipLocalPx = visibleOffsetLeftPx + x;
        const clipLocalSec = clipLocalPx / Math.max(1, pixelsPerSecond);
        if (clipLocalSec < 0 || clipLocalSec > clip.durationSec) continue;

        let cycleOffsetTlSec = clipLocalSec;
        if (clip.loopEnabled) {
          cycleOffsetTlSec = clipLocalSec % singleCycleTlSec;
        } else if (clipLocalSec > singleCycleTlSec) {
          continue;
        }

        const bufSec0 = baseTrimStart + cycleOffsetTlSec * rate;
        const bufSec1 =
          baseTrimStart +
          Math.min(
            singleCycleTlSec,
            cycleOffsetTlSec + 1 / Math.max(1, pixelsPerSecond)
          ) *
            rate;

        const b0 = Math.max(
          0,
          Math.min(
            level.bucketCount - 1,
            Math.floor((bufSec0 * mipmaps.sampleRate) / level.blockSize)
          )
        );
        const b1 = Math.max(
          b0,
          Math.min(
            level.bucketCount - 1,
            Math.ceil((bufSec1 * mipmaps.sampleRate) / level.blockSize)
          )
        );

        let mn = 0;
        let mx = 0;
        for (let b = b0; b <= b1; b++) {
          if (level.minPeaks[b] < mn) mn = level.minPeaks[b];
          if (level.maxPeaks[b] > mx) mx = level.maxPeaks[b];
        }

        const scaledMax = Math.min(1, mx * gainScale);
        const scaledMin = Math.max(-1, mn * gainScale);
        const topY = midY - scaledMax * halfAmp;
        const botY = midY - scaledMin * halfAmp;
        const barH = Math.max(1.2, botY - topY);
        ctx.fillRect(x, topY, 1, barH);
      }

      // Draw GarageBand-style tiled loop boundary divider notches
      if (clip.loopEnabled && clip.durationSec > singleCycleTlSec + 0.01) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;

        const firstLoop = Math.max(
          1,
          Math.floor(
            visibleOffsetLeftPx /
              Math.max(1, singleCycleTlSec * pixelsPerSecond)
          )
        );
        const maxLoops = Math.ceil(clip.durationSec / singleCycleTlSec);
        for (let k = firstLoop; k <= maxLoops; k++) {
          const seamTlSec = k * singleCycleTlSec;
          if (seamTlSec >= clip.durationSec - 0.005) break;
          const seamLocalX =
            seamTlSec * pixelsPerSecond - visibleOffsetLeftPx;
          if (seamLocalX < -2) continue;
          if (seamLocalX > cssW + 2) break;

          ctx.beginPath();
          ctx.moveTo(seamLocalX, 0);
          ctx.lineTo(seamLocalX, cssH);
          ctx.stroke();

          // Top & bottom V-notches just like GarageBand looped regions
          ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
          ctx.beginPath();
          ctx.moveTo(seamLocalX - 3.5, 0);
          ctx.lineTo(seamLocalX + 3.5, 0);
          ctx.lineTo(seamLocalX, 5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw Shaded Non-Destructive Fade-In & Fade-Out Curves
      const totalClipPx = clip.durationSec * pixelsPerSecond;
      const fadeInPx = Math.min(totalClipPx, clip.fadeInSec * pixelsPerSecond);
      const fadeOutPx = Math.min(
        totalClipPx - fadeInPx,
        clip.fadeOutSec * pixelsPerSecond
      );

      if (fadeInPx > 1.5) {
        const x0 = -visibleOffsetLeftPx;
        const x1 = fadeInPx - visibleOffsetLeftPx;
        if (x1 > 0 && x0 < cssW) {
          ctx.save();
          ctx.fillStyle = 'rgba(8, 10, 16, 0.58)';
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x1, 0);
          ctx.lineTo(x0, cssH);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x0, cssH);
          ctx.lineTo(x1, 0);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (fadeOutPx > 1.5) {
        const x0 = totalClipPx - fadeOutPx - visibleOffsetLeftPx;
        const x1 = totalClipPx - visibleOffsetLeftPx;
        if (x1 > 0 && x0 < cssW) {
          ctx.save();
          ctx.fillStyle = 'rgba(8, 10, 16, 0.58)';
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x1, 0);
          ctx.lineTo(x1, cssH);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x1, cssH);
          ctx.stroke();
          ctx.restore();
        }
      }
    }, [
      clip,
      displayBuffer,
      mipmaps,
      pixelsPerSecond,
      visibleOffsetLeftPx,
      visibleWidthPx,
      heightPx,
    ]);

    return (
      <canvas
        ref={canvasRef}
        className="aa-dark-canvas pointer-events-none absolute top-0 bottom-0"
        style={{
          left: `${visibleOffsetLeftPx}px`,
          width: `${Math.max(1, Math.min(4096, Math.ceil(visibleWidthPx)))}px`,
          height: `${heightPx}px`,
        }}
      />
    );
  }
);
