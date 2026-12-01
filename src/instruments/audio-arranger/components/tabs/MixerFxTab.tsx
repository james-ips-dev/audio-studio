/**
 * src/instruments/audio-arranger/components/tabs/MixerFxTab.tsx
 *
 * Multi-Channel Studio Console, 6-Stage Per-Track Insert FX Rack & Master Bus
 * matching Groovebox v4 / Sampler Box v1.0 hardware visual design:
 * - Tactile Channel Strips with Vertical Volume Faders, Peak VU Bars, BipolarPanSlider,
 *   Reverb/Delay Sends, Mute, Solo & Automation Line toggles
 * - Focused Track FX Rack: 3-Band EQ, Multimode Filter, Compressor, Warm Drive, Chorus, Delay
 * - Master Bus: Reverb Decay/Return, Stereo Delay Return & Brickwall Mastering Limiter
 */

import React, { useEffect, useRef } from 'react';
import { BipolarPanSlider } from '../../../../shared-ui/BipolarPanSlider';
import { RotaryKnob } from '../../../../shared-ui/RotaryKnob';
import {
  gainToDbString,
  type ArrangerMasterConfig,
  type ArrangerProject,
  type ArrangerTrack,
  type TrackInsertFxConfig,
} from '../../types';

export interface MixerFxTabProps {
  project: ArrangerProject;
  focusedTrackId: string;
  isPlaying: boolean;
  getTrackPeakLevel: (trackId: string) => number;
  onSelectTrack: (trackId: string) => void;
  onBeginGesture: () => void;
  onUpdateTrackLive: (
    trackId: string,
    updater: (prev: ArrangerTrack) => ArrangerTrack
  ) => void;
  onUpdateMasterLive: (
    updater: (prev: ArrangerMasterConfig) => ArrangerMasterConfig
  ) => void;
}

export const MixerFxTab: React.FC<MixerFxTabProps> = ({
  project,
  focusedTrackId,
  isPlaying,
  getTrackPeakLevel,
  onSelectTrack,
  onBeginGesture,
  onUpdateTrackLive,
  onUpdateMasterLive,
}) => {
  const meterRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      for (const trk of project.tracks) {
        const el = meterRefs.current.get(trk.id);
        if (!el) continue;
        const pk = isPlaying ? getTrackPeakLevel(trk.id) : 0;
        el.style.height = `${Math.round(Math.min(100, pk * 100))}%`;
        el.style.backgroundColor =
          pk > 0.9 ? '#F43F5E' : pk > 0.68 ? '#FBBF24' : trk.color;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [project.tracks, isPlaying, getTrackPeakLevel]);

  const focusedTrack =
    project.tracks.find((t) => t.id === focusedTrackId) ?? project.tracks[0];

  const updateFx = (
    updater: (fx: TrackInsertFxConfig) => TrackInsertFxConfig
  ) => {
    if (!focusedTrack) return;
    onUpdateTrackLive(focusedTrack.id, (t) => ({
      ...t,
      fx: updater(t.fx),
    }));
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 h-full min-h-0">
      {/* Left 5 Cols: Multi-Track Channel Fader Console */}
      <div className="xl:col-span-5 rounded-xl border border-white/10 studio-module-synth p-2 flex flex-col gap-1.5 overflow-x-auto min-h-0">
        <div className="flex items-center justify-between font-studio-mono text-[9.5px] border-b border-white/10 pb-1">
          <span className="font-bold text-sky-200 uppercase">
            🎚️ TRACK MIXER CONSOLE
          </span>
          <span className="text-gray-400">
            Click strip to edit Insert FX →
          </span>
        </div>

        <div className="flex items-stretch gap-1.5 min-h-[164px] overflow-x-auto pb-1">
          {project.tracks.map((trk, idx) => {
            const isFocused = focusedTrack?.id === trk.id;
            return (
              <div
                key={trk.id}
                onClick={() => onSelectTrack(trk.id)}
                style={{
                  borderColor: isFocused ? trk.color : 'rgba(255,255,255,0.1)',
                }}
                className={`w-[86px] shrink-0 rounded-lg border p-1.5 flex flex-col justify-between gap-1.5 cursor-pointer transition-colors ${
                  isFocused ? 'bg-[#1A2030]' : 'bg-black/40 hover:bg-black/55'
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-studio-mono text-[8.5px]">
                  <span
                    className="px-1 rounded text-black font-bold"
                    style={{ backgroundColor: trk.color }}
                  >
                    {idx + 1}
                  </span>
                  <span className="text-white font-bold truncate flex-1">
                    {trk.name}
                  </span>
                </div>

                {/* Vertical Volume Slider + Peak VU Meter */}
                <div
                  className="flex items-center justify-center gap-2 h-20 px-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="range"
                    aria-label={`${trk.name} Fader`}
                    min={0}
                    max={1}
                    step={0.01}
                    value={trk.volume}
                    onPointerDown={() => onBeginGesture()}
                    onChange={(e) =>
                      onUpdateTrackLive(trk.id, (t) => ({
                        ...t,
                        volume: Number(e.target.value),
                      }))
                    }
                    style={{
                      writingMode: 'vertical-lr',
                      direction: 'rtl',
                      accentColor: trk.color,
                    }}
                    className="h-full w-4 cursor-pointer"
                  />
                  <div className="w-2 h-full rounded-full bg-black/70 border border-white/10 overflow-hidden flex items-end">
                    <div
                      ref={(el) => {
                        if (el) meterRefs.current.set(trk.id, el);
                        else meterRefs.current.delete(trk.id);
                      }}
                      className="w-full transition-[height] duration-75"
                      style={{ height: '0%', backgroundColor: trk.color }}
                    />
                  </div>
                </div>

                <div className="text-center font-studio-mono text-[8px] text-gray-300">
                  {gainToDbString(Math.pow(trk.volume, 1.6))}
                </div>

                <BipolarPanSlider
                  value={trk.pan}
                  accentColor={trk.color}
                  compact
                  showHeader={false}
                  onChange={(pan) =>
                    onUpdateTrackLive(trk.id, (t) => ({ ...t, pan }))
                  }
                />

                {/* Reverb & Delay Sends */}
                <div
                  className="grid grid-cols-2 gap-1 font-studio-mono text-[7.5px] text-gray-400"
                  onClick={(e) => e.stopPropagation()}
                >
                  <label className="flex flex-col items-center">
                    <span>REV</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={trk.reverbSend}
                      onChange={(e) =>
                        onUpdateTrackLive(trk.id, (t) => ({
                          ...t,
                          reverbSend: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-purple-400 cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col items-center">
                    <span>DLY</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={trk.delaySend}
                      onChange={(e) =>
                        onUpdateTrackLive(trk.id, (t) => ({
                          ...t,
                          delaySend: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </label>
                </div>

                {/* M / S / LINE */}
                <div
                  className="grid grid-cols-3 gap-0.5 font-studio-mono text-[8px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackLive(trk.id, (t) => ({
                        ...t,
                        mute: !t.mute,
                      }))
                    }
                    className={`py-0.5 rounded font-bold border cursor-pointer ${
                      trk.mute
                        ? 'bg-rose-500 text-black border-rose-300'
                        : 'bg-white/5 text-gray-300 border-white/10'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackLive(trk.id, (t) => ({
                        ...t,
                        solo: !t.solo,
                      }))
                    }
                    className={`py-0.5 rounded font-bold border cursor-pointer ${
                      trk.solo
                        ? 'bg-amber-400 text-black border-amber-200'
                        : 'bg-white/5 text-gray-300 border-white/10'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTrackLive(trk.id, (t) => ({
                        ...t,
                        automationVisible: !t.automationVisible,
                      }))
                    }
                    title="Toggle Volume Automation Line"
                    className={`py-0.5 rounded font-bold border cursor-pointer ${
                      trk.automationVisible
                        ? 'bg-yellow-400 text-black border-yellow-200'
                        : 'bg-white/5 text-gray-300 border-white/10'
                    }`}
                  >
                    📈
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Center 5 Cols: Focused Track 6-Unit Insert FX Chain */}
      {focusedTrack && (
        <div
          onPointerDown={() => onBeginGesture()}
          className="xl:col-span-5 rounded-xl border border-white/10 studio-module-filter p-2.5 flex flex-col justify-between gap-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-1 border-b border-white/10 pb-1 font-studio-mono text-[9.5px]">
            <span className="font-bold text-emerald-200 uppercase">
              ⚡ INSERT FX CHAIN — {focusedTrack.name}
            </span>
            <div className="flex flex-wrap gap-1 text-[8px]">
              {(
                [
                  { key: 'eqEnabled', label: 'EQ' },
                  { key: 'filterEnabled', label: 'FILTER' },
                  { key: 'compEnabled', label: 'COMP' },
                  { key: 'driveEnabled', label: 'DRIVE' },
                  { key: 'chorusEnabled', label: 'CHORUS' },
                  { key: 'delayEnabled', label: 'DELAY' },
                ] as const
              ).map((u) => {
                const active = focusedTrack.fx[u.key];
                return (
                  <button
                    key={u.key}
                    type="button"
                    onClick={() =>
                      updateFx((fx) => ({ ...fx, [u.key]: !fx[u.key] }))
                    }
                    className={`px-1.5 py-0.5 rounded font-bold border cursor-pointer ${
                      active
                        ? 'bg-emerald-400 text-black border-emerald-200'
                        : 'bg-black/45 text-gray-400 border-white/10'
                    }`}
                  >
                    {u.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 items-center justify-items-center">
            <RotaryKnob
              size="sm"
              label="EQ LOW"
              bipolar
              value={focusedTrack.fx.eqLowDb}
              min={-15}
              max={15}
              step={0.5}
              defaultValue={0}
              accentColor="#38BDF8"
              disabled={!focusedTrack.fx.eqEnabled}
              formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}dB`}
              onChange={(eqLowDb) => updateFx((fx) => ({ ...fx, eqLowDb }))}
            />
            <RotaryKnob
              size="sm"
              label="EQ MID"
              bipolar
              value={focusedTrack.fx.eqMidDb}
              min={-15}
              max={15}
              step={0.5}
              defaultValue={0}
              accentColor="#38BDF8"
              disabled={!focusedTrack.fx.eqEnabled}
              formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}dB`}
              onChange={(eqMidDb) => updateFx((fx) => ({ ...fx, eqMidDb }))}
            />
            <RotaryKnob
              size="sm"
              label="EQ HIGH"
              bipolar
              value={focusedTrack.fx.eqHighDb}
              min={-15}
              max={15}
              step={0.5}
              defaultValue={0}
              accentColor="#38BDF8"
              disabled={!focusedTrack.fx.eqEnabled}
              formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}dB`}
              onChange={(eqHighDb) => updateFx((fx) => ({ ...fx, eqHighDb }))}
            />
            <RotaryKnob
              size="sm"
              label="CUTOFF"
              value={focusedTrack.fx.filterCutoff}
              min={60}
              max={18000}
              step={20}
              defaultValue={18000}
              accentColor="#FB923C"
              disabled={!focusedTrack.fx.filterEnabled}
              formatValue={(v) =>
                v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`
              }
              onChange={(filterCutoff) =>
                updateFx((fx) => ({ ...fx, filterCutoff }))
              }
            />
            <RotaryKnob
              size="sm"
              label="COMP THR"
              value={focusedTrack.fx.compThresholdDb}
              min={-42}
              max={0}
              step={1}
              defaultValue={-18}
              accentColor="#34D399"
              disabled={!focusedTrack.fx.compEnabled}
              formatValue={(v) => `${Math.round(v)}dB`}
              onChange={(compThresholdDb) =>
                updateFx((fx) => ({ ...fx, compThresholdDb }))
              }
            />
            <RotaryKnob
              size="sm"
              label="DRIVE"
              value={focusedTrack.fx.driveAmount}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.25}
              accentColor="#F43F5E"
              disabled={!focusedTrack.fx.driveEnabled}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(driveAmount) =>
                updateFx((fx) => ({ ...fx, driveAmount }))
              }
            />
            <RotaryKnob
              size="sm"
              label="CHORUS"
              value={focusedTrack.fx.chorusMix}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.32}
              accentColor="#A855F7"
              disabled={!focusedTrack.fx.chorusEnabled}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(chorusMix) => updateFx((fx) => ({ ...fx, chorusMix }))}
            />
            <RotaryKnob
              size="sm"
              label="DLY MIX"
              value={focusedTrack.fx.delayMix}
              min={0}
              max={0.9}
              step={0.02}
              defaultValue={0.25}
              accentColor="#22D3EE"
              disabled={!focusedTrack.fx.delayEnabled}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(delayMix) => updateFx((fx) => ({ ...fx, delayMix }))}
            />
          </div>

          <div className="flex items-center justify-between font-studio-mono text-[8.5px] text-gray-400 pt-1 border-t border-white/10">
            <div className="flex items-center gap-1.5">
              <span>FILTER MODE:</span>
              {(['lowpass', 'highpass', 'bandpass'] as const).map((ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() =>
                    updateFx((fx) => ({
                      ...fx,
                      filterEnabled: true,
                      filterType: ft,
                    }))
                  }
                  className={`px-1.5 py-0.5 rounded uppercase font-bold border cursor-pointer ${
                    focusedTrack.fx.filterType === ft &&
                    focusedTrack.fx.filterEnabled
                      ? 'bg-orange-400 text-black border-orange-200'
                      : 'bg-black/40 text-gray-300 border-white/10'
                  }`}
                >
                  {ft.slice(0, 2)}
                </button>
              ))}
            </div>
            <span>
              AUTO POINTS: {focusedTrack.automationPoints.length}
            </span>
          </div>
        </div>
      )}

      {/* Right 2 Cols: Master Bus & Send Returns */}
      <div
        onPointerDown={() => onBeginGesture()}
        className="xl:col-span-2 rounded-xl border border-white/10 studio-module-fx p-2.5 flex flex-col justify-between gap-2"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-1 font-studio-mono text-[9.5px]">
          <span className="font-bold text-purple-200 uppercase">MASTER BUS</span>
          <button
            type="button"
            onClick={() =>
              onUpdateMasterLive((m) => ({
                ...m,
                limiterEnabled: !m.limiterEnabled,
              }))
            }
            className={`px-1.5 py-0.5 rounded text-[8px] font-bold border cursor-pointer ${
              project.master.limiterEnabled
                ? 'bg-purple-400 text-black border-purple-200'
                : 'bg-black/40 text-gray-400 border-white/10'
            }`}
          >
            LIM {project.master.limiterEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 justify-items-center items-center">
          <RotaryKnob
            size="sm"
            label="REV RET"
            value={project.master.reverbReturn}
            min={0}
            max={1}
            step={0.02}
            defaultValue={0.26}
            accentColor="#A855F7"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(reverbReturn) =>
              onUpdateMasterLive((m) => ({ ...m, reverbReturn }))
            }
          />
          <RotaryKnob
            size="sm"
            label="REV SIZE"
            value={project.master.reverbDecay}
            min={0.3}
            max={4.5}
            step={0.1}
            defaultValue={1.8}
            accentColor="#C084FC"
            formatValue={(v) => `${v.toFixed(1)}s`}
            onChange={(reverbDecay) =>
              onUpdateMasterLive((m) => ({ ...m, reverbDecay }))
            }
          />
          <RotaryKnob
            size="sm"
            label="DLY RET"
            value={project.master.delayReturn}
            min={0}
            max={1}
            step={0.02}
            defaultValue={0.22}
            accentColor="#38BDF8"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(delayReturn) =>
              onUpdateMasterLive((m) => ({ ...m, delayReturn }))
            }
          />
          <RotaryKnob
            size="sm"
            label="MASTER"
            value={project.master.volume}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.86}
            accentColor="#34D399"
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(volume) => onUpdateMasterLive((m) => ({ ...m, volume }))}
          />
        </div>
      </div>
    </div>
  );
};
