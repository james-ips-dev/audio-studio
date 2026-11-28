import React, { useEffect, useRef, useState } from 'react';
import { BipolarPanSlider } from '../../../../shared-ui/BipolarPanSlider';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import type { GrooveboxAudioEngine } from '../../audio/GrooveboxAudioEngine';
import type { GrooveboxProject, InsertFxType, TrackConfig } from '../../types';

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

const INSERT_FX_LABELS: {
  type: InsertFxType;
  label: string;
  short: string;
  color: string;
}[] = [
  { type: 'drive', label: '1. ANALOG DRIVE', short: 'DRIVE / TONE', color: '#F43F5E' },
  { type: 'transientShaper', label: '2. TRANSIENT SHAPER', short: 'TRANSIENT', color: '#F59E0B' },
  { type: 'bitcrusher', label: '3. LO-FI CRUSHER', short: 'BITCRUSH', color: '#EC4899' },
  { type: 'chorusTape', label: '4. CHORUS / TAPE', short: 'TAPE CHORUS', color: '#A855F7' },
  { type: 'eq4', label: '5. 4-BAND EQ', short: '4-BAND EQ', color: '#38BDF8' },
  { type: 'sidechainComp', label: '6. SC DUCKER', short: 'SIDECHAIN', color: '#34D399' },
  { type: 'phaser', label: '7. 4-STAGE PHASER', short: 'PHASER', color: '#22D3EE' },
  { type: 'flanger', label: '8. JET FLANGER', short: 'FLANGER', color: '#818CF8' },
  { type: 'multimodeFilter', label: '9. MULTIMODE FILTER', short: 'MM FILTER', color: '#FB923C' },
  { type: 'tapeEcho', label: '10. DUB TAPE ECHO', short: 'TAPE ECHO', color: '#FBBF24' },
  { type: 'pingPongDelay', label: '11. PING-PONG DELAY', short: 'PING-PONG', color: '#2DD4BF' },
];

interface FxKnobDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  bipolar?: boolean;
  accent: string;
  format: (v: number) => string;
}

const INSERT_FX_KNOBS: Record<InsertFxType, FxKnobDef[]> = {
  drive: [
    { key: 'drive', label: 'DRIVE', min: 0, max: 1, step: 0.01, defaultValue: 0.3, accent: '#F43F5E', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'tone', label: 'TONE LP', min: 600, max: 18000, step: 100, defaultValue: 8500, accent: '#FB923C', format: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}` },
    { key: 'mix', label: 'WET MIX', min: 0, max: 1, step: 0.01, defaultValue: 0.6, accent: '#FB7185', format: (v) => `${Math.round(v * 100)}%` },
  ],
  transientShaper: [
    { key: 'attack', label: 'ATTACK', min: -1, max: 1, step: 0.02, defaultValue: 0.35, bipolar: true, accent: '#F59E0B', format: (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%` },
    { key: 'sustain', label: 'SUSTAIN', min: -1, max: 1, step: 0.02, defaultValue: 0, bipolar: true, accent: '#FBBF24', format: (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%` },
  ],
  bitcrusher: [
    { key: 'bits', label: 'BIT DEPTH', min: 2, max: 16, step: 1, defaultValue: 12, accent: '#EC4899', format: (v) => `${Math.round(v)}b` },
    { key: 'downsample', label: 'RATE DIV', min: 1, max: 16, step: 1, defaultValue: 2, accent: '#F472B6', format: (v) => `${Math.round(v)}×` },
    { key: 'tone', label: 'TONE LP', min: 600, max: 16000, step: 100, defaultValue: 7500, accent: '#38BDF8', format: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}` },
    { key: 'mix', label: 'CRUSH MIX', min: 0, max: 1, step: 0.01, defaultValue: 0.5, accent: '#A855F7', format: (v) => `${Math.round(v * 100)}%` },
  ],
  chorusTape: [
    { key: 'rate', label: 'LFO RATE', min: 0.1, max: 6, step: 0.05, defaultValue: 0.8, accent: '#A855F7', format: (v) => `${v.toFixed(1)}Hz` },
    { key: 'depth', label: 'CHORUS', min: 0, max: 1, step: 0.01, defaultValue: 0.35, accent: '#C084FC', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'wow', label: 'TAPE WOW', min: 0, max: 1, step: 0.01, defaultValue: 0.15, accent: '#F59E0B', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'mix', label: 'WET MIX', min: 0, max: 1, step: 0.01, defaultValue: 0.35, accent: '#38BDF8', format: (v) => `${Math.round(v * 100)}%` },
  ],
  eq4: [
    { key: 'lowGain', label: 'LOW SHELF', min: -12, max: 12, step: 0.5, defaultValue: 1.5, bipolar: true, accent: '#38BDF8', format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB` },
    { key: 'mid1Gain', label: 'LO MID', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, accent: '#34D399', format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB` },
    { key: 'mid2Gain', label: 'HI MID', min: -12, max: 12, step: 0.5, defaultValue: 0, bipolar: true, accent: '#FBBF24', format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB` },
    { key: 'highGain', label: 'HI SHELF', min: -12, max: 12, step: 0.5, defaultValue: 1.0, bipolar: true, accent: '#F43F5E', format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB` },
  ],
  sidechainComp: [
    { key: 'threshold', label: 'THRESH', min: -40, max: 0, step: 1, defaultValue: -22, accent: '#34D399', format: (v) => `${Math.round(v)}dB` },
    { key: 'ratio', label: 'RATIO', min: 1, max: 16, step: 0.5, defaultValue: 4.5, accent: '#10B981', format: (v) => `${v.toFixed(1)}:1` },
    { key: 'release', label: 'RELEASE', min: 0.06, max: 0.6, step: 0.01, defaultValue: 0.18, accent: '#38BDF8', format: (v) => `${Math.round(v * 1000)}ms` },
    { key: 'depth', label: 'DUCK AMT', min: 0, max: 0.92, step: 0.01, defaultValue: 0.55, accent: '#F43F5E', format: (v) => `${Math.round(v * 100)}%` },
  ],
  phaser: [
    { key: 'rate', label: 'LFO RATE', min: 0.05, max: 8, step: 0.05, defaultValue: 0.6, accent: '#22D3EE', format: (v) => `${v.toFixed(2)}Hz` },
    { key: 'depth', label: 'DEPTH', min: 0, max: 1, step: 0.01, defaultValue: 0.65, accent: '#38BDF8', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'centerFreq', label: 'CENTER', min: 200, max: 4000, step: 20, defaultValue: 900, accent: '#A855F7', format: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}` },
    { key: 'feedback', label: 'FEEDBACK', min: -0.85, max: 0.85, step: 0.02, defaultValue: 0.45, bipolar: true, accent: '#F59E0B', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'mix', label: 'WET MIX', min: 0, max: 1, step: 0.01, defaultValue: 0.5, accent: '#34D399', format: (v) => `${Math.round(v * 100)}%` },
  ],
  flanger: [
    { key: 'rate', label: 'LFO RATE', min: 0.05, max: 6, step: 0.05, defaultValue: 0.45, accent: '#818CF8', format: (v) => `${v.toFixed(2)}Hz` },
    { key: 'depth', label: 'DEPTH', min: 0, max: 1, step: 0.01, defaultValue: 0.6, accent: '#A78BFA', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'delayMs', label: 'DELAY MS', min: 0.4, max: 12, step: 0.1, defaultValue: 2.8, accent: '#38BDF8', format: (v) => `${v.toFixed(1)}ms` },
    { key: 'feedback', label: 'JET RESO', min: -0.88, max: 0.88, step: 0.02, defaultValue: 0.55, bipolar: true, accent: '#F43F5E', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'mix', label: 'WET MIX', min: 0, max: 1, step: 0.01, defaultValue: 0.5, accent: '#34D399', format: (v) => `${Math.round(v * 100)}%` },
  ],
  multimodeFilter: [
    { key: 'cutoff', label: 'CUTOFF', min: 40, max: 16000, step: 20, defaultValue: 3200, accent: '#FB923C', format: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz` },
    { key: 'resonance', label: 'RESO Q', min: 0.5, max: 18, step: 0.1, defaultValue: 3.5, accent: '#F43F5E', format: (v) => `${v.toFixed(1)}Q` },
    { key: 'lfoRate', label: 'LFO RATE', min: 0.05, max: 12, step: 0.05, defaultValue: 0.8, accent: '#38BDF8', format: (v) => `${v.toFixed(2)}Hz` },
    { key: 'lfoAmt', label: 'LFO MOD', min: 0, max: 1, step: 0.01, defaultValue: 0, accent: '#A855F7', format: (v) => `${Math.round(v * 100)}%` },
  ],
  tapeEcho: [
    { key: 'timeMs', label: 'TIME', min: 40, max: 1400, step: 10, defaultValue: 320, accent: '#FBBF24', format: (v) => `${Math.round(v)}ms` },
    { key: 'feedback', label: 'FEEDBACK', min: 0, max: 0.88, step: 0.01, defaultValue: 0.48, accent: '#F59E0B', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'tone', label: 'DAMP LP', min: 400, max: 12000, step: 100, defaultValue: 3400, accent: '#FB923C', format: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}` },
    { key: 'wow', label: 'TAPE WOW', min: 0, max: 1, step: 0.01, defaultValue: 0.25, accent: '#EC4899', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'mix', label: 'ECHO MIX', min: 0, max: 1, step: 0.01, defaultValue: 0.4, accent: '#34D399', format: (v) => `${Math.round(v * 100)}%` },
  ],
  pingPongDelay: [
    { key: 'leftMs', label: 'LEFT MS', min: 30, max: 1500, step: 5, defaultValue: 250, accent: '#2DD4BF', format: (v) => `${Math.round(v)}ms` },
    { key: 'rightMs', label: 'RIGHT MS', min: 30, max: 1500, step: 5, defaultValue: 375, accent: '#38BDF8', format: (v) => `${Math.round(v)}ms` },
    { key: 'feedback', label: 'FEEDBACK', min: 0, max: 0.88, step: 0.01, defaultValue: 0.45, accent: '#A855F7', format: (v) => `${Math.round(v * 100)}%` },
    { key: 'hiCut', label: 'HI CUT', min: 600, max: 14000, step: 100, defaultValue: 5200, accent: '#FBBF24', format: (v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}` },
    { key: 'mix', label: 'WET MIX', min: 0, max: 1, step: 0.01, defaultValue: 0.4, accent: '#34D399', format: (v) => `${Math.round(v * 100)}%` },
  ],
};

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
        className={`relative flex-1 min-h-[54px] rounded-md bg-black/55 border border-white/15 cursor-ns-resize touch-none-control flex flex-col justify-end overflow-hidden ${
          thick ? 'w-6' : 'w-4'
        }`}
      >
        {/* Filled level bar */}
        <div
          style={{
            height: `${Math.round(value * 100)}%`,
            backgroundColor: accentColor,
            opacity: 0.78,
          }}
          className="w-full transition-none pointer-events-none"
        />
        {/* Hardware fader cap indicator */}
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
  const [fxBankView, setFxBankView] = useState<'insert' | 'master'>('insert');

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

  const focusedTrack = project.tracks[focusedTrackIndex];
  const isPro = project.mode === 'pro';
  const showInsertControls = isPro && fxBankView === 'insert';

  const activeInsertUnit = focusedTrack.insertFx.find(
    (u) => u.type === selectedFxType
  );
  const activeInsertMeta =
    INSERT_FX_LABELS.find((m) => m.type === selectedFxType) ?? INSERT_FX_LABELS[0];
  const activeInsertKnobs = INSERT_FX_KNOBS[selectedFxType] ?? [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 h-full">
      {/* Left: 8 Thicker Vertical Hardware Channel Strips */}
      <div className="studio-module-synth lg:col-span-8 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between h-full">
        <div className="grid grid-cols-8 gap-1.5 h-full">
          {project.tracks.map((trk, idx) => {
            const isSelected = focusedTrackIndex === idx;
            const vu = vuLevels[idx] || 0;

            return (
              <div
                key={trk.index}
                onClick={() => onSelectTrack(idx)}
                className={`rounded-lg p-1.5 flex flex-col justify-between border transition-colors cursor-pointer h-full gap-1.5 ${
                  isSelected
                    ? 'bg-[#1C2130] border-white/30 shadow-sm'
                    : 'bg-black/35 border-white/10 hover:border-white/20'
                }`}
              >
                {/* Top: Instrument Title + Full-Width Vertical VU Meter Underneath */}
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
                      isExpanded ? 'flex-1 min-h-[48px]' : 'h-7'
                    }`}
                    title={`Track ${idx + 1} Peak VU Meter`}
                  >
                    {/* Subtle horizontal scale ticks inside vertical meter */}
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

                {/* Middle: Vertical Faders (60% height allocation when expanded) */}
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

                {/* Between Vertical Sliders & Mute/Solo: Horizontal Pan Slider */}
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
                    className={`h-6 rounded text-[9.5px] font-studio-mono font-bold cursor-pointer transition-colors ${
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
                    className={`h-6 rounded text-[9.5px] font-studio-mono font-bold cursor-pointer transition-colors ${
                      trk.mixer.solo
                        ? 'bg-amber-400 text-black shadow'
                        : 'bg-white/10 text-gray-300 hover:bg-white/20'
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Per-Channel 6-Unit Insert FX Rack + Context-Switching FX Controls / Master Bus */}
      <div className="studio-module-fx lg:col-span-4 rounded-xl border border-white/10 bg-[#151821] p-2.5 flex flex-col justify-between gap-2 h-full">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between border-b border-white/10 pb-1">
            <span
              className="font-studio-mono text-[10px] font-bold uppercase truncate"
              style={{ color: focusedTrack.color }}
            >
              {isPro
                ? `${focusedTrack.name} // 6-UNIT INSERT FX`
                : 'GLOBAL SPACE & MASTER BUS'}
            </span>
            <span className="font-studio-mono text-[9px] text-emerald-400 shrink-0">
              -0.3 dBFS LIMITER
            </span>
          </div>

          {isPro && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-1 overflow-y-auto studio-thin-scroll pr-0.5">
              {INSERT_FX_LABELS.map((item) => {
                const unit = focusedTrack.insertFx.find(
                  (u) => u.type === item.type
                );
                const enabled = Boolean(unit?.enabled);
                const isSelectedFx =
                  selectedFxType === item.type && fxBankView === 'insert';

                return (
                  <div
                    key={item.type}
                    onClick={() => {
                      setSelectedFxType(item.type);
                      setFxBankView('insert');
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedFxType(item.type);
                        setFxBankView('insert');
                      }
                    }}
                    style={{
                      borderColor: isSelectedFx
                        ? item.color
                        : enabled
                          ? `${item.color}66`
                          : 'rgba(255,255,255,0.1)',
                    }}
                    className={`px-2 rounded border font-studio-mono text-[9px] font-bold flex items-center justify-between gap-1 cursor-pointer transition-all ${
                      isExpanded ? 'py-1.5' : 'py-1'
                    } ${
                      isSelectedFx
                        ? 'bg-white/15 text-white shadow'
                        : enabled
                          ? 'bg-black/45 text-gray-200 hover:bg-white/10'
                          : 'bg-black/35 text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleInsertFx(focusedTrackIndex, item.type);
                        setSelectedFxType(item.type);
                        setFxBankView('insert');
                      }}
                      title={enabled ? 'Bypass effect' : 'Enable effect'}
                      className={`px-1.5 py-0.5 rounded text-[8px] font-bold shrink-0 cursor-pointer ${
                        enabled
                          ? 'bg-emerald-400 text-black'
                          : 'bg-white/10 text-gray-400 hover:bg-white/20'
                      }`}
                    >
                      {enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Dynamic Bottom Parameter Bank (Selected Insert FX Parameters OR Master Bus) */}
        <div className="bg-black/30 rounded-lg p-2 border border-white/10 flex flex-col justify-between flex-1 min-h-0">
          {isPro && (
            <div className="flex items-center justify-between gap-1 mb-1.5 pb-1 border-b border-white/10 font-studio-mono text-[9px]">
              <button
                type="button"
                onClick={() => setFxBankView('insert')}
                className={`flex-1 py-1 rounded font-bold cursor-pointer transition-colors ${
                  showInsertControls
                    ? 'bg-sky-400 text-black'
                    : 'bg-white/5 text-gray-300 hover:bg-white/10'
                }`}
              >
                🎛️ {activeInsertMeta.short} PARAMS
              </button>
              <button
                type="button"
                onClick={() => setFxBankView('master')}
                className={`flex-1 py-1 rounded font-bold cursor-pointer transition-colors ${
                  !showInsertControls
                    ? 'bg-amber-400 text-black'
                    : 'bg-white/5 text-gray-300 hover:bg-white/10'
                }`}
              >
                🔊 MASTER BUS FX
              </button>
            </div>
          )}

          {showInsertControls ? (
            <div className="flex flex-col justify-center flex-1 gap-1.5">
              <div className="flex items-center justify-between font-studio-mono text-[9px]">
                <span style={{ color: activeInsertMeta.color }} className="font-bold">
                  {activeInsertMeta.label} — {focusedTrack.name}
                </span>
                {!activeInsertUnit?.enabled && (
                  <button
                    type="button"
                    onClick={() => onToggleInsertFx(focusedTrackIndex, selectedFxType)}
                    className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 font-bold cursor-pointer"
                  >
                    ENABLE FX
                  </button>
                )}
              </div>

              {selectedFxType === 'multimodeFilter' && (
                <div className="flex items-center gap-1 font-studio-mono text-[9px]">
                  <span className="text-gray-400 font-bold mr-1">MODE:</span>
                  {['LP', 'BP', 'HP', 'NOTCH'].map((mLabel, mIdx) => {
                    const curMode = Math.round(activeInsertUnit?.params.mode ?? 0);
                    return (
                      <button
                        key={mLabel}
                        type="button"
                        onClick={() => {
                          if (!activeInsertUnit?.enabled) {
                            onToggleInsertFx(focusedTrackIndex, 'multimodeFilter');
                          }
                          onUpdateInsertFxParam?.(
                            focusedTrackIndex,
                            'multimodeFilter',
                            'mode',
                            mIdx
                          );
                        }}
                        className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
                          curMode === mIdx
                            ? 'bg-orange-400 text-black'
                            : 'bg-white/5 text-gray-300 hover:bg-white/15'
                        }`}
                      >
                        {mLabel}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                className={`grid gap-2 place-items-center my-auto ${
                  activeInsertKnobs.length === 2
                    ? 'grid-cols-2'
                    : activeInsertKnobs.length === 3
                      ? 'grid-cols-3'
                      : activeInsertKnobs.length === 5
                        ? 'grid-cols-5'
                        : 'grid-cols-4'
                }`}
              >
                {activeInsertKnobs.map((kDef) => {
                  const val =
                    activeInsertUnit?.params[kDef.key] ?? kDef.defaultValue;
                  return (
                    <RotaryKnob
                      key={`${selectedFxType}-${kDef.key}`}
                      label={kDef.label}
                      size={isExpanded ? 'md' : 'sm'}
                      value={val}
                      min={kDef.min}
                      max={kDef.max}
                      step={kDef.step}
                      defaultValue={kDef.defaultValue}
                      bipolar={kDef.bipolar}
                      accentColor={kDef.accent}
                      formatValue={kDef.format}
                      onChange={(nextV) => {
                        if (!activeInsertUnit?.enabled) {
                          onToggleInsertFx(focusedTrackIndex, selectedFxType);
                        }
                        onUpdateInsertFxParam?.(
                          focusedTrackIndex,
                          selectedFxType,
                          kDef.key,
                          nextV
                        );
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 place-items-center my-auto py-1">
              <RotaryKnob
                label="SPACE REV"
                size={isExpanded ? 'md' : 'sm'}
                value={project.globalFx.reverbReturn}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.28}
                accentColor="#A855F7"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(reverbReturn) =>
                  onUpdateGlobalFx((prev) => ({ ...prev, reverbReturn }))
                }
              />
              <RotaryKnob
                label="DUB DELAY"
                size={isExpanded ? 'md' : 'sm'}
                value={project.globalFx.delayReturn}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0.24}
                accentColor="#38BDF8"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(delayReturn) =>
                  onUpdateGlobalFx((prev) => ({ ...prev, delayReturn }))
                }
              />
              <RotaryKnob
                label="GLUE COMP"
                size={isExpanded ? 'md' : 'sm'}
                value={project.globalFx.masterCompressorRatio}
                min={1}
                max={12}
                step={0.2}
                defaultValue={3.2}
                accentColor="#F59E0B"
                formatValue={(v) => `${v.toFixed(1)}:1`}
                onChange={(masterCompressorRatio) =>
                  onUpdateGlobalFx((prev) => ({
                    ...prev,
                    masterCompressorRatio,
                  }))
                }
              />
              <RotaryKnob
                label="TILT EQ"
                size={isExpanded ? 'md' : 'sm'}
                value={project.globalFx.masterTiltEq}
                min={-1}
                max={1}
                step={0.05}
                defaultValue={0.1}
                bipolar
                accentColor="#34D399"
                formatValue={(v) =>
                  `${v >= 0 ? '+' : ''}${Math.round(v * 6)}dB`
                }
                onChange={(masterTiltEq) =>
                  onUpdateGlobalFx((prev) => ({ ...prev, masterTiltEq }))
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
