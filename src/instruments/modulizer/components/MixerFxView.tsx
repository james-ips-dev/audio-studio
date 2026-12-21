import React, { useEffect, useRef, useState } from 'react';
import { getInsertFxMeta, INSERT_FX_CATALOG } from '../audio/insertFx';
import type { ModulizerAudioEngine } from '../audio/ModulizerAudioEngine';
import type {
  GlobalFxState,
  ModulizerInsertFxType,
  ModulizerProject,
  TrackMixerState,
} from '../types';

interface MixerFxViewProps {
  project: ModulizerProject;
  engine: ModulizerAudioEngine | null;
  selectedTrack: number;
  onSelectTrack: (trackIndex: number) => void;
  onUpdateMixer: (trackIndex: number, patch: Partial<TrackMixerState>) => void;
  onUpdateGlobalFx: (patch: Partial<GlobalFxState>) => void;
  onAddInsertFx: (trackIndex: number, type: ModulizerInsertFxType) => void;
  onRemoveInsertFx: (trackIndex: number, fxIndex: number) => void;
  onToggleInsertFx: (trackIndex: number, fxIndex: number) => void;
  onUpdateInsertFxParam: (
    trackIndex: number,
    fxIndex: number,
    key: string,
    value: number
  ) => void;
  onUpdateSidechainSource: (
    trackIndex: number,
    fxIndex: number,
    sourceTrack: number
  ) => void;
}

interface RotaryDialProps {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue?: number;
  color: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}

const RotaryDial: React.FC<RotaryDialProps> = ({
  label,
  value,
  min,
  max,
  defaultValue = 0,
  color,
  format,
  onChange,
}) => {
  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const angleDeg = -135 + norm * 270;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startVal = value;
    const range = max - min;

    const onMove = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      const next = Math.max(min, Math.min(max, startVal + (dy / 110) * range));
      onChange(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className="touch-none-control flex cursor-ns-resize flex-col items-center gap-0.5 select-none"
      onPointerDown={handlePointerDown}
      onDoubleClick={() => onChange(defaultValue)}
      title={`${label}: drag up/down, double-click to reset`}
    >
      <div
        className="relative flex h-7 w-7 items-center justify-center rounded-full border"
        style={{
          backgroundColor: 'var(--knob-cap-bg, #161A24)',
          borderColor: 'var(--knob-cap-border, rgba(255,255,255,0.2))',
          boxShadow: `inset 0 1px 2px rgba(0,0,0,0.45), 0 0 0 1px rgba(0,0,0,0.3)`,
        }}
      >
        <div
          className="absolute inset-0 flex items-start justify-center"
          style={{ transform: `rotate(${angleDeg}deg)` }}
        >
          <span
            className="mt-0.5 h-2.5 w-0.5 rounded-full"
            style={{ backgroundColor: color }}
          />
        </div>
      </div>
      <span className="text-[7px] font-bold uppercase tracking-wider text-gray-400">
        {label}
      </span>
      <span className="font-studio-mono text-[8px] text-gray-300">
        {format ? format(value) : value.toFixed(1)}
      </span>
    </div>
  );
};

export const MixerFxView: React.FC<MixerFxViewProps> = ({
  project,
  engine,
  selectedTrack,
  onSelectTrack,
  onUpdateMixer,
  onUpdateGlobalFx,
  onAddInsertFx,
  onRemoveInsertFx,
  onToggleInsertFx,
  onUpdateInsertFxParam,
  onUpdateSidechainSource,
}) => {
  const [levels, setLevels] = useState<number[]>(() => Array(8).fill(0));
  const [masterLevel, setMasterLevel] = useState(0);
  const [newFxType, setNewFxType] = useState<ModulizerInsertFxType>('drive');
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live meters + master oscilloscope loop
  useEffect(() => {
    let rafId = 0;
    const waveBuf = new Uint8Array(512);

    const tick = () => {
      if (engine) {
        setLevels(engine.getTrackLevels());

        const canvas = scopeCanvasRef.current;
        const analyser = engine.getMasterAnalyser();
        if (analyser) {
          analyser.getByteTimeDomainData(waveBuf);
          let peak = 0;
          for (let i = 0; i < waveBuf.length; i++) {
            const amp = Math.abs(waveBuf[i] - 128) / 128;
            if (amp > peak) peak = amp;
          }
          setMasterLevel(Math.min(1, peak * 1.4));

          if (canvas) {
            const ctx2d = canvas.getContext('2d');
            if (ctx2d) {
              const w = canvas.width;
              const h = canvas.height;
              ctx2d.fillStyle = '#0B0F17';
              ctx2d.fillRect(0, 0, w, h);

              ctx2d.strokeStyle = 'rgba(255,255,255,0.08)';
              ctx2d.beginPath();
              ctx2d.moveTo(0, h / 2);
              ctx2d.lineTo(w, h / 2);
              ctx2d.stroke();

              ctx2d.strokeStyle = '#F59E0B';
              ctx2d.lineWidth = 2;
              ctx2d.beginPath();
              for (let i = 0; i < waveBuf.length; i++) {
                const x = (i / (waveBuf.length - 1)) * w;
                const y = (waveBuf[i] / 255) * h;
                if (i === 0) ctx2d.moveTo(x, y);
                else ctx2d.lineTo(x, y);
              }
              ctx2d.stroke();
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [engine]);

  const activeTrack = project.tracks[selectedTrack];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-2.5">
      {/* Top: 8 Channel Strips + Master Bus */}
      <div className="studio-thin-scroll grid flex-1 min-h-0 grid-cols-9 gap-1.5 overflow-x-auto rounded-lg border border-white/10 bg-[#0E121A] p-2">
        {project.tracks.map((track) => {
          const isSelected = track.index === selectedTrack;
          const level = Math.min(1, levels[track.index] ?? 0);
          return (
            <div
              key={track.index}
              onClick={() => onSelectTrack(track.index)}
              className={`flex min-w-[92px] cursor-pointer flex-col justify-between rounded-lg border p-2 transition ${
                isSelected
                  ? 'border-amber-400/70 bg-white/[0.06]'
                  : 'border-white/10 bg-[#141923] hover:bg-white/[0.04]'
              }`}
            >
              {/* Header */}
              <div>
                <div className="flex items-center justify-between">
                  <span
                    className="font-studio-mono rounded px-1.5 py-0.5 text-[9px] font-bold text-black"
                    style={{ backgroundColor: track.color }}
                  >
                    T{track.index + 1}
                  </span>
                  <span className="font-studio-mono text-[9px] text-gray-400">
                    {track.insertFx.filter((f) => f.enabled).length} FX
                  </span>
                </div>
                <div className="mt-1 truncate text-[10px] font-bold text-white">
                  {track.name}
                </div>
              </div>

              {/* EQ & Sends as Rotary Dials */}
              <div className="my-1.5 flex flex-col gap-1.5">
                <div className="grid grid-cols-3 gap-0.5">
                  <RotaryDial
                    label="HI"
                    value={track.mixer.eqHigh}
                    min={-12}
                    max={12}
                    defaultValue={0}
                    color="#34D399"
                    format={(v) => (Math.round(v) > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`)}
                    onChange={(v) => onUpdateMixer(track.index, { eqHigh: Math.round(v) })}
                  />
                  <RotaryDial
                    label="MID"
                    value={track.mixer.eqMid}
                    min={-12}
                    max={12}
                    defaultValue={0}
                    color="#34D399"
                    format={(v) => (Math.round(v) > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`)}
                    onChange={(v) => onUpdateMixer(track.index, { eqMid: Math.round(v) })}
                  />
                  <RotaryDial
                    label="LO"
                    value={track.mixer.eqLow}
                    min={-12}
                    max={12}
                    defaultValue={0}
                    color="#34D399"
                    format={(v) => (Math.round(v) > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`)}
                    onChange={(v) => onUpdateMixer(track.index, { eqLow: Math.round(v) })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-0.5 border-t border-white/10 pt-1">
                  <RotaryDial
                    label="REV"
                    value={track.mixer.reverbSend}
                    min={0}
                    max={1}
                    defaultValue={0}
                    color="#38BDF8"
                    format={(v) => `${Math.round(v * 100)}`}
                    onChange={(v) => onUpdateMixer(track.index, { reverbSend: v })}
                  />
                  <RotaryDial
                    label="DLY"
                    value={track.mixer.delaySend}
                    min={0}
                    max={1}
                    defaultValue={0}
                    color="#C084FC"
                    format={(v) => `${Math.round(v * 100)}`}
                    onChange={(v) => onUpdateMixer(track.index, { delaySend: v })}
                  />
                </div>

                {/* Bipolar Center-Outward Pan Slider (no fill at center) */}
                <div className="border-t border-white/10 pt-1">
                  <div className="mb-0.5 flex justify-between text-[8px] text-gray-300">
                    <span>PAN</span>
                    <span className="font-studio-mono">
                      {Math.abs(track.mixer.pan) < 0.01
                        ? 'C'
                        : track.mixer.pan < 0
                        ? `L${Math.round(Math.abs(track.mixer.pan) * 100)}`
                        : `R${Math.round(track.mixer.pan * 100)}`}
                    </span>
                  </div>
                  <div className="relative flex h-3 w-full items-center">
                    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-black/60">
                      {/* Center tick */}
                      <div className="absolute bottom-0 left-1/2 top-0 w-px -translate-x-1/2 bg-white/35" />
                      {/* Center-outward fill */}
                      {Math.abs(track.mixer.pan) >= 0.01 && (
                        <div
                          className="absolute bottom-0 top-0 bg-amber-400"
                          style={
                            track.mixer.pan < 0
                              ? {
                                  left: `${50 + track.mixer.pan * 50}%`,
                                  width: `${Math.abs(track.mixer.pan) * 50}%`,
                                }
                              : {
                                  left: '50%',
                                  width: `${track.mixer.pan * 50}%`,
                                }
                          }
                        />
                      )}
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.01}
                      value={track.mixer.pan}
                      onChange={(e) =>
                        onUpdateMixer(track.index, { pan: Number(e.target.value) })
                      }
                      onDoubleClick={() => onUpdateMixer(track.index, { pan: 0 })}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      title="Pan (double-click to center)"
                    />
                  </div>
                </div>
              </div>

              {/* Centered Vertical Volume Fader + Per-Channel VU Meter */}
              <div className="flex flex-1 min-h-[112px] items-center justify-center gap-2.5 py-1">
                <div className="relative h-24 w-2.5 overflow-hidden rounded-full bg-black/60">
                  <div
                    className="absolute bottom-0 left-0 right-0 transition-all duration-75"
                    style={{
                      height: `${Math.round(level * 100)}%`,
                      background:
                        level > 0.85
                          ? '#F43F5E'
                          : level > 0.6
                          ? '#F59E0B'
                          : '#10B981',
                    }}
                  />
                </div>
                <div className="relative flex h-24 w-6 items-center justify-center">
                  <input
                    type="range"
                    min={0}
                    max={1.4}
                    step={0.01}
                    value={track.mixer.volume}
                    onChange={(e) =>
                      onUpdateMixer(track.index, { volume: Number(e.target.value) })
                    }
                    className="studio-thick-slider h-1.5 w-24 -rotate-90 accent-amber-400"
                  />
                </div>
              </div>

              <div className="font-studio-mono mb-1 text-center text-[9px] text-gray-300">
                {Math.round(track.mixer.volume * 100)}%
              </div>

              {/* Mute / Solo */}
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateMixer(track.index, { mute: !track.mixer.mute });
                  }}
                  className={`flex-1 rounded py-1 text-[9px] font-bold ${
                    track.mixer.mute
                      ? 'bg-rose-500 text-black'
                      : 'bg-white/10 text-gray-300 hover:bg-white/20'
                  }`}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateMixer(track.index, { solo: !track.mixer.solo });
                  }}
                  className={`flex-1 rounded py-1 text-[9px] font-bold ${
                    track.mixer.solo
                      ? 'bg-amber-400 text-black'
                      : 'bg-white/10 text-gray-300 hover:bg-white/20'
                  }`}
                >
                  S
                </button>
              </div>
            </div>
          );
        })}

        {/* Master Bus Column */}
        <div className="flex min-w-[130px] flex-col justify-between rounded-lg border border-amber-500/40 bg-[#181512] p-2">
          <div>
            <div className="font-studio-mono text-[10px] font-bold tracking-wider text-amber-400">
              MASTER BUS
            </div>
            <canvas
              ref={scopeCanvasRef}
              width={180}
              height={56}
              className="mt-1.5 h-14 w-full rounded border border-white/10"
            />
          </div>

          <div className="my-1.5 flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-1">
              <RotaryDial
                label="CUT"
                value={project.globalFx.masterFilterCutoff}
                min={200}
                max={20000}
                defaultValue={19500}
                color="#F59E0B"
                format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
                onChange={(v) => onUpdateGlobalFx({ masterFilterCutoff: v })}
              />
              <RotaryDial
                label="REV"
                value={project.globalFx.reverbReturn}
                min={0}
                max={1}
                defaultValue={0.28}
                color="#38BDF8"
                format={(v) => `${Math.round(v * 100)}`}
                onChange={(v) => onUpdateGlobalFx({ reverbReturn: v })}
              />
            </div>

            <div className="grid grid-cols-3 gap-0.5 border-t border-white/10 pt-1">
              <RotaryDial
                label="TIME"
                value={project.globalFx.delayTimeSec}
                min={0.05}
                max={1.2}
                defaultValue={0.36}
                color="#C084FC"
                format={(v) => `${v.toFixed(2)}`}
                onChange={(v) => onUpdateGlobalFx({ delayTimeSec: v })}
              />
              <RotaryDial
                label="FB"
                value={project.globalFx.delayFeedback}
                min={0}
                max={0.88}
                defaultValue={0.42}
                color="#C084FC"
                format={(v) => `${Math.round(v * 100)}`}
                onChange={(v) => onUpdateGlobalFx({ delayFeedback: v })}
              />
              <RotaryDial
                label="DLY"
                value={project.globalFx.delayReturn}
                min={0}
                max={1}
                defaultValue={0.3}
                color="#C084FC"
                format={(v) => `${Math.round(v * 100)}`}
                onChange={(v) => onUpdateGlobalFx({ delayReturn: v })}
              />
            </div>
          </div>

          {/* Centered Master Vertical Fader + Master VU Meter */}
          <div className="flex flex-1 min-h-[112px] items-center justify-center gap-2.5 border-t border-white/10 py-1.5">
            <div className="relative h-24 w-3 overflow-hidden rounded-full bg-black/60">
              <div
                className="absolute bottom-0 left-0 right-0 transition-all duration-75"
                style={{
                  height: `${Math.round(masterLevel * 100)}%`,
                  background:
                    masterLevel > 0.85
                      ? '#F43F5E'
                      : masterLevel > 0.6
                      ? '#F59E0B'
                      : '#10B981',
                }}
              />
            </div>
            <div className="relative flex h-24 w-6 items-center justify-center">
              <input
                type="range"
                min={0}
                max={1.25}
                step={0.01}
                value={project.globalFx.masterVolume}
                onChange={(e) =>
                  onUpdateGlobalFx({ masterVolume: Number(e.target.value) })
                }
                className="studio-thick-slider h-1.5 w-24 -rotate-90 accent-amber-400"
              />
            </div>
          </div>
          <div className="font-studio-mono text-center text-[9px] font-bold text-amber-300">
            MST {Math.round(project.globalFx.masterVolume * 100)}%
          </div>
        </div>
      </div>

      {/* Bottom: Per-Channel Insert FX Chain for Selected Track */}
      <div className="shrink-0 rounded-lg border border-white/10 bg-[#121620] p-2.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="font-studio-mono rounded px-2 py-0.5 text-[10px] font-bold text-black"
              style={{ backgroundColor: activeTrack.color }}
            >
              T{activeTrack.index + 1}
            </span>
            <span className="text-[11px] font-bold text-white">
              {activeTrack.name} — Insert FX Chain ({activeTrack.insertFx.length}/4)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={newFxType}
              onChange={(e) => setNewFxType(e.target.value as ModulizerInsertFxType)}
              className="font-studio-mono rounded border border-white/15 bg-black/50 px-2 py-1 text-[10px] text-white"
            >
              {INSERT_FX_CATALOG.map((m) => (
                <option key={m.type} value={m.type}>
                  {m.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={activeTrack.insertFx.length >= 4}
              onClick={() => onAddInsertFx(selectedTrack, newFxType)}
              className="rounded bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-black hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              + ADD FX
            </button>
          </div>
        </div>

        {activeTrack.insertFx.length === 0 ? (
          <div className="rounded border border-dashed border-white/10 py-4 text-center text-[11px] text-gray-500">
            No insert FX on T{activeTrack.index + 1}. Choose an effect above and click + ADD FX.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {activeTrack.insertFx.map((unit, fxIdx) => {
              const meta = getInsertFxMeta(unit.type);
              return (
                <div
                  key={`${unit.type}-${fxIdx}`}
                  className={`rounded-lg border p-2.5 transition ${
                    unit.enabled
                      ? 'border-purple-500/40 bg-[#191423]'
                      : 'border-white/10 bg-black/25 opacity-60'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-studio-mono text-[10px] font-bold text-purple-300">
                      {fxIdx + 1}. {meta.shortLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleInsertFx(selectedTrack, fxIdx)}
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                          unit.enabled
                            ? 'bg-emerald-500 text-black'
                            : 'bg-white/10 text-gray-400'
                        }`}
                      >
                        {unit.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveInsertFx(selectedTrack, fxIdx)}
                        className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-300 hover:bg-rose-500/40"
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {meta.controls.map((ctrl) => {
                      const val = unit.params[ctrl.key] ?? meta.defaultParams[ctrl.key] ?? 0;
                      return (
                        <label key={ctrl.key} className="flex flex-col gap-0.5">
                          <div className="flex justify-between text-[9px] text-gray-300">
                            <span>{ctrl.label}</span>
                            <span className="font-studio-mono text-purple-200">
                              {ctrl.max > 100 ? Math.round(val) : val.toFixed(ctrl.step >= 1 ? 0 : 2)}
                              {ctrl.unit ?? ''}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={ctrl.min}
                            max={ctrl.max}
                            step={ctrl.step}
                            value={val}
                            onChange={(e) =>
                              onUpdateInsertFxParam(
                                selectedTrack,
                                fxIdx,
                                ctrl.key,
                                Number(e.target.value)
                              )
                            }
                            className="h-1 w-full accent-purple-400"
                          />
                        </label>
                      );
                    })}

                    {unit.type === 'sidechainComp' && (
                      <label className="mt-1 flex items-center justify-between text-[9px] text-gray-300">
                        <span>SOURCE</span>
                        <select
                          value={unit.sidechainSourceTrack ?? 0}
                          onChange={(e) =>
                            onUpdateSidechainSource(
                              selectedTrack,
                              fxIdx,
                              Number(e.target.value)
                            )
                          }
                          className="font-studio-mono rounded border border-white/15 bg-black/50 px-1 py-0.5 text-[9px] text-amber-300"
                        >
                          {project.tracks.map((t) => (
                            <option key={t.index} value={t.index}>
                              T{t.index + 1} {t.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
