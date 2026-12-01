/**
 * src/instruments/audio-arranger/components/TrackAutomationOverlay.tsx
 *
 * Viewport-Virtualized Breakpoint Volume Automation "Line" Editor:
 * - Maps 0.0 (-inf dB) at bottom .. 1.0 (0 dB unity at 80% height) .. 1.25 (+1.9 dB at top).
 * - In `automation` tool mode, clicking anywhere in the lane adds/drags breakpoints.
 * - In `select`/`split` tool modes (when `track.automationVisible` is on), the curve is
 *   displayed and existing nodes + line stroke remain directly draggable without blocking clips!
 */

import React, { useRef, useState } from 'react';
import {
  evaluateAutomationAt,
  gainToDbString,
  snapTimelineSec,
  sortAutomationPoints,
  type ArrangerTrack,
  type SnapGridMode,
  type VolumeAutomationPoint,
} from '../types';

export interface TrackAutomationOverlayProps {
  track: ArrangerTrack;
  fullLaneCapture: boolean; // True when global toolMode === 'automation'
  pixelsPerSecond: number;
  scrollLeftPx: number;
  viewportWidthPx: number;
  laneHeightPx: number;
  snapMode: SnapGridMode;
  bpm: number;
  beatsPerBar: number;
  onBeginGesture: () => void;
  onUpdatePointsLive: (nextPoints: VolumeAutomationPoint[]) => void;
}

const MAX_AUTO_GAIN = 1.25;

function gainToY(gain: number, heightPx: number): number {
  const norm = Math.max(0, Math.min(1, gain / MAX_AUTO_GAIN));
  return (1 - norm) * (heightPx - 10) + 5;
}

function yToGain(yPx: number, heightPx: number): number {
  const norm = 1 - (yPx - 5) / Math.max(10, heightPx - 10);
  return Number(Math.max(0, Math.min(MAX_AUTO_GAIN, norm * MAX_AUTO_GAIN)).toFixed(3));
}

export const TrackAutomationOverlay: React.FC<TrackAutomationOverlayProps> = ({
  track,
  fullLaneCapture,
  pixelsPerSecond,
  scrollLeftPx,
  viewportWidthPx,
  laneHeightPx,
  snapMode,
  bpm,
  beatsPerBar,
  onBeginGesture,
  onUpdatePointsLive,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingPointId, setDraggingPointId] = useState<string | null>(null);
  const [hoverReadout, setHoverReadout] = useState<{
    x: number;
    y: number;
    label: string;
  } | null>(null);

  const safeW = Math.max(64, Math.ceil(viewportWidthPx));
  const viewStartSec = scrollLeftPx / Math.max(1, pixelsPerSecond);
  const viewEndSec = (scrollLeftPx + safeW) / Math.max(1, pixelsPerSecond);

  const points = track.automationPoints;
  const startY = gainToY(evaluateAutomationAt(points, viewStartSec), laneHeightPx);
  const endY = gainToY(evaluateAutomationAt(points, viewEndSec), laneHeightPx);
  const unityY = gainToY(1.0, laneHeightPx);

  // Build visible polyline segments
  const visibleNodes = points.filter(
    (p) =>
      p.timeSec >= viewStartSec - 2 && p.timeSec <= viewEndSec + 2
  );

  const polyCoords: Array<{ x: number; y: number }> = [{ x: 0, y: startY }];
  for (const pt of points) {
    if (pt.timeSec > viewStartSec && pt.timeSec < viewEndSec) {
      polyCoords.push({
        x: pt.timeSec * pixelsPerSecond - scrollLeftPx,
        y: gainToY(pt.value, laneHeightPx),
      });
    }
  }
  polyCoords.push({ x: safeW, y: endY });

  const linePath = polyCoords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${safeW} ${laneHeightPx} L 0 ${laneHeightPx} Z`;

  const clientToLocal = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { localX: 0, localY: 0 };
    return {
      localX: Math.max(0, Math.min(safeW, clientX - rect.left)),
      localY: Math.max(0, Math.min(laneHeightPx, clientY - rect.top)),
    };
  };

  const startNodeDrag = (
    e: React.PointerEvent<Element>,
    pointId: string,
    initialPoints: VolumeAutomationPoint[]
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const target = svgRef.current;
    if (!target) return;
    target.setPointerCapture(e.pointerId);
    setDraggingPointId(pointId);

    const onMove = (ev: PointerEvent) => {
      const { localX, localY } = clientToLocal(ev.clientX, ev.clientY);
      const rawSec = (scrollLeftPx + localX) / Math.max(1, pixelsPerSecond);
      const snappedSec = snapTimelineSec(
        rawSec,
        snapMode,
        bpm,
        beatsPerBar,
        ev.altKey || ev.shiftKey
      );
      const nextVal = yToGain(localY, laneHeightPx);
      setHoverReadout({
        x: localX,
        y: localY,
        label: `${Math.round(nextVal * 100)}% (${gainToDbString(nextVal)})`,
      });
      const updated = sortAutomationPoints(
        initialPoints.map((p) =>
          p.id === pointId ? { ...p, timeSec: snappedSec, value: nextVal } : p
        )
      );
      onUpdatePointsLive(updated);
    };

    const onUp = (ev: PointerEvent) => {
      setDraggingPointId(null);
      setHoverReadout(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      try {
        if (target.hasPointerCapture(ev.pointerId)) {
          target.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // Ignore
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleInsertPoint = (e: React.PointerEvent<Element>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    onBeginGesture();
    const { localX, localY } = clientToLocal(e.clientX, e.clientY);
    const rawSec = (scrollLeftPx + localX) / Math.max(1, pixelsPerSecond);
    const snappedSec = snapTimelineSec(
      rawSec,
      snapMode,
      bpm,
      beatsPerBar,
      e.altKey || e.shiftKey
    );
    const val = yToGain(localY, laneHeightPx);
    const newPt: VolumeAutomationPoint = {
      id: `ap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timeSec: snappedSec,
      value: val,
    };
    const nextPts = sortAutomationPoints([...points, newPt]);
    onUpdatePointsLive(nextPts);
    startNodeDrag(e, newPt.id, nextPts);
  };

  const handleDeletePoint = (pointId: string) => {
    onBeginGesture();
    onUpdatePointsLive(points.filter((p) => p.id !== pointId));
  };

  return (
    <svg
      ref={svgRef}
      width={safeW}
      height={laneHeightPx}
      style={{
        left: `${scrollLeftPx}px`,
        width: `${safeW}px`,
        height: `${laneHeightPx}px`,
      }}
      className={`absolute top-0 z-20 overflow-visible select-none ${
        fullLaneCapture
          ? 'pointer-events-auto cursor-crosshair bg-black/25'
          : 'pointer-events-none'
      }`}
      onPointerDown={fullLaneCapture ? handleInsertPoint : undefined}
    >
      {/* 0 dB (100%) Unity Reference Guide */}
      <line
        x1={0}
        y1={unityY}
        x2={safeW}
        y2={unityY}
        stroke="rgba(255, 255, 255, 0.22)"
        strokeDasharray="4 4"
        strokeWidth={1}
      />

      {/* Shaded Automation Envelope Fill */}
      <path d={areaPath} fill={track.color} fillOpacity={0.14} />

      {/* Invisible Wide Hit-Stroke so users can click the line to add a point even in Move tool! */}
      <path
        d={linePath}
        fill="none"
        stroke="transparent"
        strokeWidth={11}
        className="pointer-events-stroke cursor-copy"
        onPointerDown={handleInsertPoint}
      />

      {/* Visible Glowing Volume Automation Line */}
      <path
        d={linePath}
        fill="none"
        stroke="#FACC15"
        strokeWidth={2}
        style={{ filter: 'drop-shadow(0 0 4px rgba(250, 204, 21, 0.65))' }}
      />

      {/* Draggable Breakpoint Nodes */}
      {visibleNodes.map((pt) => {
        const cx = pt.timeSec * pixelsPerSecond - scrollLeftPx;
        const cy = gainToY(pt.value, laneHeightPx);
        const isActive = draggingPointId === pt.id;
        return (
          <g
            key={pt.id}
            className="pointer-events-auto cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              if (e.button === 2) {
                e.preventDefault();
                e.stopPropagation();
                handleDeletePoint(pt.id);
                return;
              }
              onBeginGesture();
              startNodeDrag(e, pt.id, points);
            }}
            onDoubleClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleDeletePoint(pt.id);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleDeletePoint(pt.id);
            }}
          >
            <circle cx={cx} cy={cy} r={9} fill="transparent" />
            <circle
              cx={cx}
              cy={cy}
              r={isActive ? 5.5 : 4.3}
              fill={isActive ? '#FFFFFF' : '#FACC15'}
              stroke="#0E1015"
              strokeWidth={1.6}
            />
          </g>
        );
      })}

      {/* Live Drag Readout Tooltip */}
      {hoverReadout && (
        <g
          transform={`translate(${Math.min(safeW - 98, Math.max(6, hoverReadout.x + 8))}, ${Math.max(16, hoverReadout.y - 8)})`}
          className="pointer-events-none"
        >
          <rect
            x={-4}
            y={-12}
            width={96}
            height={16}
            rx={4}
            fill="#0E1015"
            stroke="#FACC15"
            strokeWidth={1}
          />
          <text
            x={2}
            y={0}
            fill="#FEF08A"
            fontSize={9.5}
            fontFamily="monospace"
            fontWeight="bold"
          >
            {hoverReadout.label}
          </text>
        </g>
      )}
    </svg>
  );
};
