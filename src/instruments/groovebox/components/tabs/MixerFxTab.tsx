/**
 * src/instruments/groovebox/components/tabs/MixerFxTab.tsx
 *
 * 8-Channel Studio Mixer updated to match Sampler Groovebox's right-panel layout 1:1:
 * - Left 8 Cols: 8 Vertical Hardware Channel Strips (`VerticalFader`, Peak VU, `BipolarPanSlider`, M/S).
 * - Right 4 Cols: Identical Per-Track 11 Insert FX Rack (split `short` + `ON/○` pills + parameter sliders)
 *   above the Global Bus & Master section (`DLY` division selector + 5 `RotaryKnob`s).
 */

import React, { useEffect, useRef, useState } from 'react';
import { BipolarPanSlider } from '../../../../shared-ui/BipolarPanSlider';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { GrooveboxAudioEngine } from '../../audio/GrooveboxAudioEngine';
import type {
  GrooveboxProject,
  InsertFxType,
  Subdivision,
  TrackConfig,
} from '../../types';

export interface MixerFxTabProps {
  project: GrooveboxProject;
  focusedTrackIndex: number;
  engine: GrooveboxAudioEngine;
  isExpanded?: boolean;
  onSelectTrack: (trackIndex: number) => void;
  onUpdateTrackMixer: (
    trackIndex: number,
    updater: (prev: TrackConfig['mixer']) => TrackConfig['mixer']
  ) => void;
  onToggleInsertFx: (trackIndex: number, fxType: InsertFxType) => void;
  onUpdateInsertFxParam?: (
    trackIndex: number,
    fxType: InsertFxType,
    paramKey: string,
    value: number
  ) => void;
  onUpdateGlobalFx: (
    updater: (prev: GrooveboxProject['globalFx']) => GrooveboxProject['globalFx']
  ) => void;
}

const INSERT_FX_LIST: {
  type: InsertFxType;
  short: string;
  color: string;
  defaults: Record<string, number>;
}[] = [
  { type: 'drive', short: 'DRIVE', color: '#F43F5E', defaults: { drive: 0.3, tone: 8500, mix: 0.6 } },
  { type: 'transientShaper', short: 'TRANSIENT', color: '#F59E0B', defaults: { attack: 0.35, sustain: 0 } },
  { type: 'bitcrusher', short: 'BITCRUSH', color: '#EC4899', defaults: { bits: 12, downsample: 2, tone: 7500, mix: 0.5 } },
  { type: 'chorusTape', short: 'CHORUS', color: '#A855F7', defaults: { rate: 0.8, depth: 0.35, wow: 0.15, mix: 0.35 } },
  { type: 'eq4', short: 'TONE EQ', color: '#38BDF8', defaults: { low: 0, high: 0 } },
  { type: 'sidechainComp', short: 'SC DUCK', color: '#34D399', defaults: { depth: 0.55, release: 0.18 } },
  { type: 'phaser', short: 'PHASER', color: '#22D3EE', defaults: { rate: 0.6, depth: 0.5, feedback: 0.35, mix: 0.4 } },
  { type: 'flanger', short: 'FLANGER', color: '#818CF8', defaults: { rate: 0.45, depth: 0.5, feedback: 0.4, mix: 0.35 } },
  { type: 'multimodeFilter', short: 'MM FILT', color: '#FB923C', defaults: { cutoff: 10000, resonance: 1.2, lfoDepth: 0, mode: 0 } },
  { type: 'tapeEcho', short: 'TAPE ECHO', color: '#FBBF24', defaults: { time: 0.32, feedback: 0.42, tone: 3400, wow: 0.15, mix: 0.3 } },
  { type: 'pingPongDelay', short: 'PING-PONG', color: '#2DD4BF', defaults: { time: 0.25, feedback: 0.38, tone: 5200, mix: 0.28 } },
];

const DELAY_DIVS: Subdivision[] = ['1/4', '1/8', '1/8D', '1/8T', '1/16', '1/16D'];

export interface VerticalFaderProps {
  label: string;
  value: number;
  defaultValue: number;
  accentColor: string;
  displayValue: string;
  thick?: boolean;
  onChange: (nextVal: number) => void;
}

/** Tactile vertical hardware fader supporting drag, Shift fine adjust, and double-click reset. */
export const VerticalFader: React.FC<VerticalFaderProps> = ({
  label,
  value,
  defaultValue,
  accentColor,
  displayValue,
  thick = false,
  onChange,
}) => {
  const dragRef = useRef<{ lastY: number; val: number } | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const clampVal = (v: number) => Math.min(1, Math.max(0, Number(v.toFixed(3))));

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 0.006 : 0.03;
      const dir = e.deltaY < 0 ? 1 : -1;
      onChange(clampVal(value + dir * step));
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [value, onChange]);

  return (
    <div
      className="flex flex-col items-center h-full flex-1 min-w-0 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="font-studio-mono text-[8px] font-bold text-gray-400 uppercase leading-none mb-0.5">
        {label}
      </span>
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          if (!e.shiftKey && trackRef.current) {
            const rect = trackRef.current.getBoundingClientRect();
            const rel = 1 - (e.clientY - rect.top) / Math.max(1, rect.height);
            const clicked = clampVal(rel);
            dragRef.current = { lastY: e.clientY, val: clicked };
            onChange(clicked);
          } else {
            dragRef.current = { lastY: e.clientY, val: value };
          }
        }}
        onPointerMove={(e) => {
          if (!dragRef.current || !trackRef.current) return;
          e.preventDefault();
          const rect = trackRef.current.getBoundingClientRect();
          const dy = dragRef.current.lastY - e.clientY;
          dragRef.current.lastY = e.clientY;
          const rangePx = e.shiftKey ? Math.max(300, rect.height * 6) : Math.max(40, rect.height);
          const next = clampVal(dragRef.current.val + dy / rangePx);
          dragRef.current.val = next;
          onChange(next);
        }}
        onPointerUp={(e) => {
          dragRef.current = null;
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // Ignore
          }
        }}
        onDoubleClick={() => onChange(defaultValue)}
        title={`${label}: ${displayValue} (Drag vertically, Shift+Drag for fine adjust, Double-click to reset)`}
        className={`relative flex-1 min-h-[28px] rounded-md bg-black/55 border border-white/15 cursor-ns-resize touch-none flex flex-col justify-end overflow-hidden ${
          thick ? 'w-6' : 'w-4'
        }`}
      >
        <div
          style={{
            height: `${Math.round(value * 100)}%`,
            backgroundColor: accentColor,
            opacity: 0.78,
          }}
          className="w-full transition-none pointer-events-none"
        />
        <div
          style={{
            bottom: `calc(${Math.round(value * 100)}% - 3px)`,
          }}
          className="absolute left-0 right-0 h-1.5 bg-white/95 border-y border-black/50 pointer-events-none shadow"
        />
      </div>
      <span className="font-studio-mono text-[8px] text-gray-300 font-bold mt-0.5 leading-none">
        {displayValue}
      </span>
    </div>
  );
};

export const MixerFxTab: React.FC<MixerFxTabProps> = ({
  project,
  focusedTrackIndex,
  engine,
  isExpanded = false,
  onSelectTrack,
  onUpdateTrackMixer,
  onToggleInsertFx,
  onUpdateInsertFxParam,
  onUpdateGlobalFx,
}) => {
  const [vuLevels, setVuLevels] = useState<number[]>(Array(8).fill(0));
  const [selectedFxType, setSelectedFxType] = useState<InsertFxType>('drive');

  useEffect(() => {
    const buf = new Float32Array(8);
    const interval = window.setInterval(
      () => {
        engine.getTrackLevels(buf);
        setVuLevels(Array.from(buf));
      },
      project.ecoMode ? 80 : 45
    );
    return () => window.clearInterval(interval);
  }, [engine, project.ecoMode]);

  const focusedTrack = project.tracks[focusedTrackIndex] ?? project.tracks[0];
  const isPro = project.mode === 'pro';
  const selectedMeta =
    INSERT_FX_LIST.find((f) => f.type === selectedFxType) ?? INSERT_FX_LIST[0];
  const activeFxUnit = focusedTrack.insertFx.find((u) => u.type === selectedFxType);
  const mergedParams = {
    ...selectedMeta.defaults,
    ...(activeFxUnit?.params ?? {}),
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 h-full min-h-0 overflow-hidden">
      {/* Left 8 Cols: 8 Thicker Vertical Hardware Channel Strips */}
      <div className="studio-module-synth md:col-span-8 rounded-xl border border-white/10 bg-[#151821] p-1.5 flex flex-col justify-between h-full min-h-0 overflow-hidden">
        <div className="grid grid-cols-8 gap-1 h-full min-h-0">
          {project.tracks.map((trk, idx) => {
            const isSelected = focusedTrackIndex === idx;
            const vu = vuLevels[idx] || 0;

            return (
              <div
                key={trk.index}
                onClick={() => onSelectTrack(idx)}
                className={`rounded-lg p-1 flex flex-col justify-between border transition-colors cursor-pointer h-full min-h-0 gap-1 ${
                  isSelected
                    ? 'bg-[#1C2130] border-white/30 shadow-sm'
                    : 'bg-black/35 border-white/10 hover:border-white/20'
                }`}
              >
                {/* Top: Track Title + Full-Width Vertical Peak VU Meter */}
                <div
                  className={`w-full flex flex-col gap-1 ${
                    isExpanded ? 'flex-[0.36] min-h-[72px]' : 'shrink-0'
                  }`}
                >
                  <div
                    className="font-studio-mono text-[10px] font-bold truncate text-center shrink-0"
                    style={{ color: trk.color }}
                  >
                    {idx + 1}.{trk.name}
                  </div>
                  <div
                    className={`w-full bg-black/65 rounded-md overflow-hidden border border-white/15 flex flex-col justify-end p-0.5 relative ${
                      isExpanded ? 'flex-1 min-h-[48px]' : 'h-5'
                    }`}
                    title={`Track ${idx + 1} Peak VU Meter`}
                  >
                    <div className="pointer-events-none absolute inset-x-0 top-1/4 border-t border-white/10" />
                    <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-white/10" />
                    <div className="pointer-events-none absolute inset-x-0 top-3/4 border-t border-white/10" />
                    <div
                      style={{
                        height: `${Math.min(100, Math.round(vu * 100))}%`,
                        background:
                          vu > 0.85
                            ? 'linear-gradient(to top, #22C55E 0%, #F59E0B 65%, #F43F5E 100%)'
                            : `linear-gradient(to top, ${trk.color}88 0%, ${trk.color} 100%)`,
                      }}
                      className="w-full rounded-xs transition-all duration-75"
                    />
                  </div>
                </div>

                {/* Middle: Vertical Hardware Faders */}
                <div
                  className={`w-full flex items-stretch justify-center gap-1.5 px-0.5 ${
                    isExpanded ? 'flex-[0.58] min-h-[110px]' : 'flex-1 min-h-0'
                  }`}
                >
                  <VerticalFader
                    label="VOL"
                    thick
                    value={trk.mixer.volume}
                    defaultValue={0.78}
                    accentColor={trk.color}
                    displayValue={`${Math.round(trk.mixer.volume * 100)}`}
                    onChange={(volume) =>
                      onUpdateTrackMixer(idx, (m) => ({
                        ...m,
                        volume,
                      }))
                    }
                  />
                  <VerticalFader
                    label="REV"
                    value={trk.mixer.reverbSend}
                    defaultValue={0.15}
                    accentColor="#A855F7"
                    displayValue={`${Math.round(trk.mixer.reverbSend * 100)}`}
                    onChange={(reverbSend) =>
                      onUpdateTrackMixer(idx, (m) => ({
                        ...m,
                        reverbSend,
                      }))
                    }
                  />
                  {isPro && (
                    <VerticalFader
                      label="DLY"
                      value={trk.mixer.delaySend}
                      defaultValue={0.1}
                      accentColor="#38BDF8"
                      displayValue={`${Math.round(trk.mixer.delaySend * 100)}`}
                      onChange={(delaySend) =>
                        onUpdateTrackMixer(idx, (m) => ({
                          ...m,
                          delaySend,
                        }))
                      }
                    />
                  )}
                </div>

                {/* Pan Slider */}
                <div
                  className="w-full shrink-0 pt-1 border-t border-white/10"
                  onClick={(e) => e.stopPropagation()}
                >
                  <BipolarPanSlider
                    value={trk.mixer.pan}
                    accentColor={trk.color}
                    compact
                    onChange={(pan) =>
                      onUpdateTrackMixer(idx, (m) => ({
                        ...m,
                        pan,
                      }))
                    }
                  />
                </div>

                {/* Bottom: Mute & Solo Buttons */}
                <div className="w-full grid grid-cols-2 gap-1 pt-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrackMixer(idx, (m) => ({
                        ...m,
                        mute: !m.mute,
                      }));
                    }}
                    className={`h-5 rounded text-[9.5px] font-studio-mono font-bold cursor-pointer transition-colors ${
                      trk.mixer.mute
                        ? 'bg-rose-500 text-black shadow'
                        : 'bg-white/10 text-gray-300 hover:bg-white/20'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrackMixer(idx, (m) => ({
                        ...m,
                        solo: !m.solo,
                      }));
                    }}
                    className={`h-5 rounded text-[9.5px] font-studio-mono font-bold cursor-pointer transition-colors ${
                      trk.mixer.solo
                        ? 'bg-amber-400 text-black shadow'
                        : 'bg-white/10 text-gray-300 hover:bg-white/20'
                    }`}
                  >
                    S
                  </button>
                </div>

                {/* Quick Low-Cut HPF Toggle (uses track TONE EQ lowGain) */}
                {(() => {
                  const eqUnit = trk.insertFx.find((u) => u.type === 'eq4');
                  const hpfOn = Boolean(eqUnit?.enabled && (eqUnit.params.lowGain ?? 0) <= -6);
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!hpfOn) {
                          if (!eqUnit?.enabled) onToggleInsertFx(idx, 'eq4');
                          onUpdateInsertFxParam?.(idx, 'eq4', 'lowGain', -12);
                        } else {
                          onUpdateInsertFxParam?.(idx, 'eq4', 'lowGain', 0);
                          if (eqUnit?.enabled) onToggleInsertFx(idx, 'eq4');
                        }
                      }}
                      title="Toggle Low-Cut HPF (-12dB Low Shelf) to clean up mud"
                      className={`w-full h-5 rounded text-[8.5px] font-studio-mono font-bold cursor-pointer border transition-colors shrink-0 ${
                        hpfOn
                          ? 'bg-sky-400 text-black border-sky-300'
                          : 'bg-white/5 text-gray-400 border-white/10 hover:text-white'
                      }`}
                    >
                      HPF
                    </button>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right 4 Cols: Per-Track 11 Insert FX Rack + Global Master Bus FX (Matches Sampler 1:1) */}
      <div className="studio-module-fx md:col-span-4 rounded-xl border border-white/10 bg-[#151821] p-1.5 flex flex-col justify-between gap-1 h-full min-h-0 overflow-hidden">
        <div className="rounded-lg bg-black/35 border border-white/8 p-1 flex flex-col gap-0.5 flex-1 min-h-0 overflow-y-auto studio-thin-scroll">
          <div className="flex items-center justify-between font-studio-mono text-[10px]">
            <span className="font-bold text-white truncate">
              {focusedTrack.index + 1}.{focusedTrack.name} INSERT FX
            </span>
            <span className="text-emerald-400 text-[9px] shrink-0">11 UNITS</span>
          </div>

          <div className="flex flex-wrap gap-0.5 font-studio-mono text-[8px]">
            {INSERT_FX_LIST.map((fx) => {
              const unit = focusedTrack.insertFx.find((u) => u.type === fx.type);
              const enabled = Boolean(unit?.enabled);
              const selected = selectedFxType === fx.type;
              return (
                <div
                  key={fx.type}
                  style={{
                    borderColor: selected ? fx.color : 'rgba(255,255,255,0.1)',
                    backgroundColor: enabled
                      ? `${fx.color}28`
                      : 'rgba(255,255,255,0.04)',
                  }}
                  className="h-[18px] px-1 rounded border flex items-center gap-1"
                >
                  <button
                    type="button"
                    onClick={() => onToggleInsertFx(focusedTrack.index, fx.type)}
                    title={enabled ? 'Disable effect' : 'Enable effect'}
                    className="w-3.5 h-3.5 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full border border-black/50 transition-colors ${
                        enabled
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                          : 'bg-rose-500'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedFxType(fx.type)}
                    onDoubleClick={() =>
                      onToggleInsertFx(focusedTrack.index, fx.type)
                    }
                    className={`h-full font-bold cursor-pointer ${
                      enabled ? 'text-white' : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {fx.short}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1 pt-0.5 border-t border-white/10 font-studio-mono text-[8.5px]">
            {Object.entries(mergedParams).map(([pKey, pVal]) => {
              const max =
                pKey === 'tone' || pKey === 'cutoff'
                  ? 18000
                  : pKey === 'bits' || pKey === 'downsample'
                    ? 16
                    : pKey === 'resonance'
                      ? 12
                      : pKey === 'rate'
                        ? 6
                        : pKey === 'low' || pKey === 'high'
                          ? 12
                          : 1;
              const min =
                pKey === 'tone' || pKey === 'cutoff'
                  ? 200
                  : pKey === 'bits'
                    ? 2
                    : pKey === 'downsample'
                      ? 1
                      : pKey === 'low' || pKey === 'high'
                        ? -12
                        : pKey === 'attack' || pKey === 'sustain'
                          ? -1
                          : 0;
              return (
                <label key={pKey} className="flex flex-col gap-0.5">
                  <span className="text-gray-300 uppercase">
                    {pKey}: {Number(pVal).toFixed(pVal >= 10 ? 0 : 2)}
                  </span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={(max - min) / 100}
                    value={pVal}
                    onChange={(e) =>
                      onUpdateInsertFxParam?.(
                        focusedTrack.index,
                        selectedFxType,
                        pKey,
                        Number(e.target.value)
                      )
                    }
                    className="w-full h-3.5 accent-emerald-400 cursor-pointer"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Global Space & Master Bus */}
        <div className="rounded-lg bg-black/35 border border-white/8 p-1 shrink-0">
          <div className="flex items-center justify-between mb-0.5 font-studio-mono text-[9.5px]">
            <span className="font-bold text-white">GLOBAL BUS & MASTER</span>
            <select
              value={project.globalFx.delayDiv}
              onChange={(e) =>
                onUpdateGlobalFx((g) => ({
                  ...g,
                  delayDiv: e.target.value as Subdivision,
                }))
              }
              className="h-5 rounded border border-white/15 px-1 cursor-pointer"
            >
              {DELAY_DIVS.map((d) => (
                <option key={d} value={d}>
                  DLY {d}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-5 gap-1 justify-items-center">
            <RotaryKnob
              label="REV RET"
              value={project.globalFx.reverbReturn}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.28}
              size="sm"
              accentColor="#38BDF8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) =>
                onUpdateGlobalFx((g) => ({ ...g, reverbReturn: v }))
              }
            />
            <RotaryKnob
              label="DLY FB"
              value={project.globalFx.delayFeedback}
              min={0}
              max={0.88}
              step={0.02}
              defaultValue={0.38}
              size="sm"
              accentColor="#FBBF24"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) =>
                onUpdateGlobalFx((g) => ({ ...g, delayFeedback: v }))
              }
            />
            <RotaryKnob
              label="DLY RET"
              value={project.globalFx.delayReturn}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.24}
              size="sm"
              accentColor="#F59E0B"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(v) =>
                onUpdateGlobalFx((g) => ({ ...g, delayReturn: v }))
              }
            />
            <RotaryKnob
              label="DJ FILT"
              value={project.globalFx.masterFilterCutoff}
              min={80}
              max={19500}
              step={50}
              defaultValue={19000}
              size="sm"
              accentColor="#10B981"
              formatValue={(v) =>
                v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`
              }
              onChange={(v) =>
                onUpdateGlobalFx((g) => ({ ...g, masterFilterCutoff: v }))
              }
            />
            <RotaryKnob
              label="TILT EQ"
              value={project.globalFx.masterTiltEq}
              min={-1}
              max={1}
              step={0.05}
              defaultValue={0}
              bipolar
              size="sm"
              accentColor="#A78BFA"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 6)}dB`}
              onChange={(v) =>
                onUpdateGlobalFx((g) => ({ ...g, masterTiltEq: v }))
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
};
