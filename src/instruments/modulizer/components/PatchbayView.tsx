import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CABLE_COLORS, type ModulationEngine } from '../audio/ModulationEngine';
import type {
  LfoState,
  ModDestId,
  ModSourceId,
  ModulizerProject,
  PatchCable,
} from '../types';

interface PatchbayViewProps {
  project: ModulizerProject;
  modEngine: ModulationEngine | null;
  onAddCable: (cable: PatchCable) => void;
  onUpdateCable: (id: string, patch: Partial<PatchCable>) => void;
  onRemoveCable: (id: string) => void;
  onClearCables: () => void;
  onUpdateLfo: (which: 'lfo1' | 'lfo2', patch: Partial<LfoState>) => void;
  onUpdateMacro: (which: 'macro1' | 'macro2', value: number) => void;
}

const SOURCE_META: { id: ModSourceId; label: string; short: string; color: string }[] = [
  { id: 'lfo1', label: 'LFO 1', short: 'LFO1', color: '#F59E0B' },
  { id: 'lfo2', label: 'LFO 2', short: 'LFO2', color: '#38BDF8' },
  { id: 'clockDiv', label: 'Clock /4', short: 'CLK', color: '#10B981' },
  { id: 'randomSH', label: 'Random S&H', short: 'S&H', color: '#A855F7' },
  { id: 'macro1', label: 'Macro 1', short: 'M1', color: '#F43F5E' },
  { id: 'macro2', label: 'Macro 2', short: 'M2', color: '#EAB308' },
  { id: 'velocity', label: 'Velocity', short: 'VEL', color: '#FB7185' },
  { id: 'pitchCV', label: 'Pitch CV', short: 'PTCH', color: '#06B6D4' },
  { id: 'gateEnv', label: 'Gate Env', short: 'ENV', color: '#34D399' },
  { id: 'stepSeqCV', label: 'Step Seq CV', short: 'SEQ', color: '#C084FC' },
];

const DEST_META: { id: ModDestId; label: string; short: string; category: 'VOICE' | 'BUS' }[] = [
  { id: 'cutoff', label: 'Voice Cutoff', short: 'CUT', category: 'VOICE' },
  { id: 'resonance', label: 'Voice Reso', short: 'RES', category: 'VOICE' },
  { id: 'fmDepth', label: 'FM Depth', short: 'FM', category: 'VOICE' },
  { id: 'ampDecay', label: 'Amp Decay', short: 'DCY', category: 'VOICE' },
  { id: 'pitchOffset', label: 'Pitch Semi', short: 'PCH', category: 'VOICE' },
  { id: 'channelFilterCutoff', label: 'Ch Filter', short: 'FLT', category: 'BUS' },
  { id: 'channelFilterRes', label: 'Ch Reso', short: 'FRQ', category: 'BUS' },
  { id: 'pan', label: 'Pan', short: 'PAN', category: 'BUS' },
  { id: 'volume', label: 'Volume', short: 'VOL', category: 'BUS' },
  { id: 'reverbSend', label: 'Rev Send', short: 'REV', category: 'BUS' },
  { id: 'delaySend', label: 'Dly Send', short: 'DLY', category: 'BUS' },
];

const CURVES: PatchCable['curve'][] = ['linear', 'exponential', 's-curve', 'stepped'];

interface LineCoord {
  cable: PatchCable;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const PatchbayView: React.FC<PatchbayViewProps> = ({
  project,
  modEngine,
  onAddCable,
  onUpdateCable,
  onRemoveCable,
  onClearCables,
  onUpdateLfo,
  onUpdateMacro,
}) => {
  const [viewMode, setViewMode] = useState<'patchbay' | 'matrix'>('patchbay');
  const [pendingSource, setPendingSource] = useState<ModSourceId | null>(null);
  const [liveLevels, setLiveLevels] = useState<Record<string, number>>({});
  const [lines, setLines] = useState<LineCoord[]>([]);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const sourceJackRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const destJackRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Animate CV LEDs
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      if (modEngine) {
        setLiveLevels(modEngine.getLiveSourceLevels(project, performance.now() / 1000));
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [modEngine, project]);

  const recalcLines = useCallback(() => {
    const board = boardRef.current;
    if (!board || viewMode !== 'patchbay') {
      setLines([]);
      return;
    }
    const boardRect = board.getBoundingClientRect();
    const next: LineCoord[] = [];
    for (const cable of project.patchCables) {
      const srcEl = sourceJackRefs.current.get(cable.source);
      const dstEl = destJackRefs.current.get(`${cable.targetTrack}:${cable.destination}`);
      if (!srcEl || !dstEl) continue;
      const sr = srcEl.getBoundingClientRect();
      const dr = dstEl.getBoundingClientRect();
      next.push({
        cable,
        x1: sr.left + sr.width / 2 - boardRect.left,
        y1: sr.top + sr.height / 2 - boardRect.top,
        x2: dr.left + dr.width / 2 - boardRect.left,
        y2: dr.top + dr.height / 2 - boardRect.top,
      });
    }
    setLines(next);
  }, [project.patchCables, viewMode]);

  useLayoutEffect(() => {
    recalcLines();
  }, [recalcLines, project.tracks.length]);

  useEffect(() => {
    window.addEventListener('resize', recalcLines);
    const id = window.setTimeout(recalcLines, 60);
    return () => {
      window.removeEventListener('resize', recalcLines);
      window.clearTimeout(id);
    };
  }, [recalcLines]);

  const handleDestJackClick = (targetTrack: number, destination: ModDestId) => {
    if (pendingSource) {
      const color = CABLE_COLORS[project.patchCables.length % CABLE_COLORS.length];
      onAddCable({
        id: `cable-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
        source: pendingSource,
        sourceTrack: pendingSource === 'stepSeqCV' ? 4 : targetTrack,
        destination,
        targetTrack,
        depth: 0.55,
        curve: 'linear',
        color,
      });
      setPendingSource(null);
    } else {
      // Clicking an already-patched destination without a pending source removes its latest cable
      const matching = project.patchCables.filter(
        (c) => c.targetTrack === targetTrack && c.destination === destination
      );
      if (matching.length > 0) {
        onRemoveCable(matching[matching.length - 1].id);
      }
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-2.5">
      {/* Top CV Generators Bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-[#121620] px-3 py-2">
        {/* LFO 1 */}
        {(['lfo1', 'lfo2'] as const).map((which) => {
          const lfo = project.lfos[which];
          const val = liveLevels[which] ?? 0;
          const accent = which === 'lfo1' ? '#F59E0B' : '#38BDF8';
          return (
            <div
              key={which}
              className="flex items-center gap-2 rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5"
            >
              <span
                className="h-2.5 w-2.5 rounded-full transition-opacity"
                style={{
                  backgroundColor: accent,
                  opacity: 0.25 + ((val + 1) / 2) * 0.75,
                  boxShadow: `0 0 8px ${accent}`,
                }}
              />
              <span className="font-studio-mono text-[10px] font-bold uppercase text-white">
                {which}
              </span>
              <select
                value={lfo.wave}
                onChange={(e) =>
                  onUpdateLfo(which, { wave: e.target.value as LfoState['wave'] })
                }
                className="font-studio-mono rounded border border-white/15 bg-black/50 px-1 py-0.5 text-[9px] text-gray-200"
              >
                <option value="sine">SIN</option>
                <option value="triangle">TRI</option>
                <option value="saw">SAW</option>
                <option value="square">SQR</option>
                <option value="sample-hold">S&H</option>
              </select>
              <input
                type="range"
                min={0.05}
                max={12}
                step={0.05}
                value={lfo.rateHz}
                onChange={(e) => onUpdateLfo(which, { rateHz: Number(e.target.value) })}
                className="h-1 w-16 accent-amber-400"
              />
              <span className="font-studio-mono w-10 text-[9px] text-gray-300">
                {lfo.rateHz.toFixed(1)}Hz
              </span>
            </div>
          );
        })}

        {/* Macros */}
        {(['macro1', 'macro2'] as const).map((m) => (
          <label
            key={m}
            className="flex items-center gap-1.5 rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5 text-[9px] font-bold uppercase text-gray-300"
          >
            {m === 'macro1' ? 'M1' : 'M2'}
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={project.macros[m]}
              onChange={(e) => onUpdateMacro(m, Number(e.target.value))}
              className="h-1 w-14 accent-rose-400"
            />
            <span className="font-studio-mono w-7 text-rose-300">
              {Math.round(project.macros[m] * 100)}
            </span>
          </label>
        ))}

        {/* View Toggle & Clear */}
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('patchbay')}
            className={`rounded px-2.5 py-1 text-[10px] font-bold tracking-wider ${
              viewMode === 'patchbay'
                ? 'bg-amber-500 text-black'
                : 'bg-white/5 text-gray-300 hover:bg-white/15'
            }`}
          >
            PATCHBAY
          </button>
          <button
            type="button"
            onClick={() => setViewMode('matrix')}
            className={`rounded px-2.5 py-1 text-[10px] font-bold tracking-wider ${
              viewMode === 'matrix'
                ? 'bg-amber-500 text-black'
                : 'bg-white/5 text-gray-300 hover:bg-white/15'
            }`}
          >
            MATRIX ({project.patchCables.length})
          </button>
          <button
            type="button"
            onClick={onClearCables}
            className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[9px] font-bold text-rose-300 hover:bg-rose-500/25"
          >
            UNPLUG ALL
          </button>
        </div>
      </div>

      {/* Main Content */}
      {viewMode === 'patchbay' ? (
        <div
          ref={boardRef}
          onScroll={recalcLines}
          className="studio-thin-scroll relative flex flex-1 min-h-0 gap-4 overflow-auto rounded-lg border border-white/10 bg-[#0B0F17] p-3"
        >
          {/* Left: CV Source Jacks */}
          <div className="flex w-44 shrink-0 flex-col gap-1.5 rounded-lg border border-amber-500/25 bg-[#121620] p-2.5">
            <div className="font-studio-mono mb-1 text-[10px] font-bold tracking-wider text-amber-400">
              CV SOURCES
            </div>
            <p className="mb-1 text-[9px] text-gray-400">
              {pendingSource
                ? `Now click a destination jack for ${pendingSource.toUpperCase()}`
                : 'Click a source jack, then a destination jack to patch.'}
            </p>
            {SOURCE_META.map((src) => {
              const isSelected = pendingSource === src.id;
              const level = liveLevels[src.id] ?? 0;
              return (
                <div
                  key={src.id}
                  className="flex items-center justify-between rounded border border-white/10 bg-black/35 px-2 py-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: src.color,
                        opacity: 0.25 + ((level + 1) / 2) * 0.75,
                      }}
                    />
                    <span className="font-studio-mono text-[10px] font-semibold text-gray-100">
                      {src.label}
                    </span>
                  </div>
                  <button
                    ref={(el) => {
                      if (el) sourceJackRefs.current.set(src.id, el);
                      else sourceJackRefs.current.delete(src.id);
                    }}
                    type="button"
                    onClick={() =>
                      setPendingSource(isSelected ? null : src.id)
                    }
                    className={`h-5 w-5 rounded-full border-2 transition ${
                      isSelected
                        ? 'scale-110 border-emerald-300 bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]'
                        : 'border-gray-300 bg-[#0A0C12] hover:border-amber-400'
                    }`}
                    title={`Patch from ${src.label}`}
                  />
                </div>
              );
            })}
          </div>

          {/* Right: 8-Track Destination Jack Matrix */}
          <div className="flex flex-1 min-w-[660px] flex-col gap-1.5 rounded-lg border border-sky-500/20 bg-[#121620] p-2.5">
            <div className="mb-1 grid grid-cols-[120px_repeat(11,minmax(44px,1fr))] items-center gap-1">
              <div className="font-studio-mono text-[10px] font-bold tracking-wider text-sky-400">
                DESTINATIONS
              </div>
              {DEST_META.map((d) => (
                <div
                  key={d.id}
                  className={`text-center font-studio-mono text-[9px] font-bold ${
                    d.category === 'VOICE' ? 'text-sky-300' : 'text-purple-300'
                  }`}
                  title={d.label}
                >
                  {d.short}
                </div>
              ))}
            </div>

            {project.tracks.map((track) => (
              <div
                key={track.index}
                className="grid grid-cols-[120px_repeat(11,minmax(44px,1fr))] items-center gap-1 rounded border border-white/5 bg-black/25 px-1.5 py-2"
              >
                <div className="flex items-center gap-1.5 overflow-hidden">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: track.color }}
                  />
                  <span className="font-studio-mono truncate text-[10px] font-bold text-gray-200">
                    T{track.index + 1} {track.name}
                  </span>
                </div>

                {DEST_META.map((d) => {
                  const key = `${track.index}:${d.id}`;
                  const cablesHere = project.patchCables.filter(
                    (c) => c.targetTrack === track.index && c.destination === d.id
                  );
                  const activeCable = cablesHere[cablesHere.length - 1];
                  return (
                    <div key={d.id} className="flex items-center justify-center">
                      <button
                        ref={(el) => {
                          if (el) destJackRefs.current.set(key, el);
                          else destJackRefs.current.delete(key);
                        }}
                        type="button"
                        onClick={() => handleDestJackClick(track.index, d.id)}
                        className={`h-5 w-5 rounded-full border-2 transition ${
                          pendingSource
                            ? 'patch-jack-target-glow'
                            : activeCable
                            ? 'scale-105 border-white shadow-[0_0_8px_rgba(255,255,255,0.45)]'
                            : 'border-gray-500 bg-[#0A0C12] hover:border-sky-400'
                        }`}
                        style={
                          activeCable && !pendingSource
                            ? { backgroundColor: activeCable.color }
                            : undefined
                        }
                        title={
                          pendingSource
                            ? `Plug ${pendingSource} → T${track.index + 1} ${d.label}`
                            : activeCable
                            ? `Patched (${cablesHere.length}). Click to unplug latest.`
                            : `T${track.index + 1} ${d.label}`
                        }
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* SVG Catenary Patch Cable Overlay */}
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            {lines.map(({ cable, x1, y1, x2, y2 }) => {
              const dist = Math.hypot(x2 - x1, y2 - y1);
              const droop = Math.min(130, 32 + dist * 0.22);
              const cx1 = x1 + (x2 - x1) * 0.25;
              const cy1 = y1 + droop;
              const cx2 = x1 + (x2 - x1) * 0.75;
              const cy2 = y2 + droop;
              const d = `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
              return (
                <g key={cable.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke="rgba(0,0,0,0.55)"
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={cable.color}
                    strokeWidth={3.2}
                    strokeOpacity={cable.enabled ? 0.88 : 0.25}
                    strokeLinecap="round"
                    className="pointer-events-auto cursor-pointer hover:stroke-white"
                    onClick={() => onRemoveCable(cable.id)}
                  >
                    <title>
                      {cable.source} → T{cable.targetTrack + 1} {cable.destination} (click to unplug)
                    </title>
                  </path>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        /* Matrix Table Mirror View */
        <div className="studio-thin-scroll flex-1 min-h-0 overflow-auto rounded-lg border border-white/10 bg-[#0E121A] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-studio-mono text-[11px] font-bold text-amber-400">
              MOD MATRIX TABLE
            </span>
            <button
              type="button"
              onClick={() =>
                onAddCable({
                  id: `cable-${Date.now()}`,
                  enabled: true,
                  source: 'lfo1',
                  sourceTrack: 0,
                  destination: 'cutoff',
                  targetTrack: 4,
                  depth: 0.5,
                  curve: 'linear',
                  color: CABLE_COLORS[project.patchCables.length % CABLE_COLORS.length],
                })
              }
              className="rounded bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-black hover:bg-amber-400"
            >
              + ADD SLOT
            </button>
          </div>
          {project.patchCables.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-500">
              No patch cables connected yet. Click + ADD SLOT or switch to PATCHBAY.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {project.patchCables.map((cable) => (
                <div
                  key={cable.id}
                  className="grid grid-cols-[36px_1fr_84px_1fr_1fr_84px_140px_32px] items-center gap-2 rounded border border-white/10 bg-[#141923] px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => onUpdateCable(cable.id, { enabled: !cable.enabled })}
                    className={`rounded py-0.5 text-[9px] font-bold ${
                      cable.enabled ? 'bg-emerald-500 text-black' : 'bg-white/10 text-gray-400'
                    }`}
                  >
                    {cable.enabled ? 'ON' : 'OFF'}
                  </button>
                  <select
                    value={cable.source}
                    onChange={(e) =>
                      onUpdateCable(cable.id, { source: e.target.value as ModSourceId })
                    }
                    className="font-studio-mono rounded border border-white/15 bg-black/50 px-1.5 py-0.5 text-[10px] text-amber-300"
                  >
                    {SOURCE_META.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={cable.sourceTrack ?? 0}
                    onChange={(e) =>
                      onUpdateCable(cable.id, { sourceTrack: Number(e.target.value) })
                    }
                    className="font-studio-mono rounded border border-white/15 bg-black/50 px-1 py-0.5 text-[10px] text-gray-300"
                  >
                    {project.tracks.map((t) => (
                      <option key={t.index} value={t.index}>
                        Src T{t.index + 1}
                      </option>
                    ))}
                  </select>
                  <select
                    value={cable.targetTrack}
                    onChange={(e) =>
                      onUpdateCable(cable.id, { targetTrack: Number(e.target.value) })
                    }
                    className="font-studio-mono rounded border border-white/15 bg-black/50 px-1.5 py-0.5 text-[10px] text-white"
                  >
                    {project.tracks.map((t) => (
                      <option key={t.index} value={t.index}>
                        T{t.index + 1} {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={cable.destination}
                    onChange={(e) =>
                      onUpdateCable(cable.id, { destination: e.target.value as ModDestId })
                    }
                    className="font-studio-mono rounded border border-white/15 bg-black/50 px-1.5 py-0.5 text-[10px] text-sky-300"
                  >
                    {DEST_META.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={cable.curve}
                    onChange={(e) =>
                      onUpdateCable(cable.id, {
                        curve: e.target.value as PatchCable['curve'],
                      })
                    }
                    className="font-studio-mono rounded border border-white/15 bg-black/50 px-1 py-0.5 text-[10px] text-gray-200"
                  >
                    {CURVES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.01}
                      value={cable.depth}
                      onChange={(e) =>
                        onUpdateCable(cable.id, { depth: Number(e.target.value) })
                      }
                      className="h-1 flex-1 accent-amber-400"
                    />
                    <span className="font-studio-mono w-9 text-right text-[9px] text-gray-200">
                      {Math.round(cable.depth * 100)}%
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveCable(cable.id)}
                    className="rounded bg-rose-500/20 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-500/40"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Active Cable Attenuverter Strip */}
      <div className="studio-thin-scroll flex shrink-0 items-center gap-2 overflow-x-auto rounded-lg border border-white/10 bg-[#121620] p-2">
        <span className="font-studio-mono shrink-0 text-[9px] font-bold uppercase tracking-wider text-gray-400">
          CABLES ({project.patchCables.length})
        </span>
        {project.patchCables.length === 0 ? (
          <span className="text-[10px] text-gray-500">
            No cables plugged. Click a source jack then a destination jack above.
          </span>
        ) : (
          project.patchCables.map((cable) => (
            <div
              key={cable.id}
              className="flex shrink-0 items-center gap-2 rounded-md border px-2 py-1"
              style={{ borderColor: cable.color, backgroundColor: 'rgba(0,0,0,0.35)' }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: cable.color }}
              />
              <span className="font-studio-mono text-[9px] font-bold text-white">
                {cable.source.toUpperCase()} → T{cable.targetTrack + 1}{' '}
                {DEST_META.find((d) => d.id === cable.destination)?.short ?? cable.destination}
              </span>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.01}
                value={cable.depth}
                onChange={(e) =>
                  onUpdateCable(cable.id, { depth: Number(e.target.value) })
                }
                className="h-1 w-14 accent-amber-400"
                title="Attenuverter depth (-100% to +100%)"
              />
              <span className="font-studio-mono w-8 text-[9px] text-gray-300">
                {Math.round(cable.depth * 100)}%
              </span>
              <button
                type="button"
                onClick={() => onRemoveCable(cable.id)}
                className="text-[10px] font-bold text-rose-400 hover:text-rose-200"
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
