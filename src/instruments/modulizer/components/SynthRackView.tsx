import React, { useMemo } from 'react';
import {
  createEngineFacadeForPanels,
  getDrumVoiceOptions,
  listSynthModules,
  MODULE_PRESETS,
  mutateModuleParams,
  renderSynthModulePanel,
  toProjectConfigShim,
  toTrackConfigShim,
} from '../audio/grooveboxAdapter';
import type { ModulizerAudioEngine } from '../audio/ModulizerAudioEngine';
import type { GrooveboxAudioEngine } from '../../groovebox/audio/GrooveboxAudioEngine';
import type { SynthEngineId } from '../../groovebox/types';
import type { ModulizerProject } from '../types';
import { ProSynthCompactPanel } from './ProSynthCompactPanel';

interface SynthRackViewProps {
  project: ModulizerProject;
  engine: ModulizerAudioEngine | null;
  selectedTrack: number;
  onSelectTrack: (trackIndex: number) => void;
  onChangeTrackEngine: (trackIndex: number, engineId: SynthEngineId) => void;
  onChangeDrumVoice: (trackIndex: number, voiceId: string) => void;
  onUpdateModuleParams: (
    trackIndex: number,
    engineId: SynthEngineId,
    updater: (prev: Record<string, unknown>) => Record<string, unknown>
  ) => void;
  onQuickSavePatch: (trackIndex: number) => void;
  onAuditionTrack: (trackIndex: number) => void;
}

const ALL_MODULES = listSynthModules();

export const SynthRackView: React.FC<SynthRackViewProps> = ({
  project,
  engine,
  selectedTrack,
  onSelectTrack,
  onChangeTrackEngine,
  onChangeDrumVoice,
  onUpdateModuleParams,
  onQuickSavePatch,
  onAuditionTrack,
}) => {
  const track = project.tracks[selectedTrack];
  const drumVoices = getDrumVoiceOptions(track.engineId);
  const currentParams = track.moduleParams[track.engineId] ?? {};
  const presets = MODULE_PRESETS[track.engineId] ?? [];
  const currentDrumVoice =
    typeof currentParams.voice === 'string'
      ? currentParams.voice
      : drumVoices?.[0]?.id ?? '';

  const projectShim = useMemo(() => toProjectConfigShim(project), [project]);
  const trackShim = useMemo(() => toTrackConfigShim(track), [track]);
  const engineShim = useMemo(
    () =>
      (engine
        ? createEngineFacadeForPanels(engine)
        : { triggerLiveNote: () => {} }) as unknown as GrooveboxAudioEngine,
    [engine]
  );

  const renderedPanel =
    track.engineId !== 'pro-synth'
      ? renderSynthModulePanel(track.engineId, {
          project: projectShim,
          track: trackShim,
          engine: engineShim,
          isExpanded: true,
          pLockLatch: false,
          selectedStep: null,
          params: currentParams,
          onUpdateParams: (updater) =>
            onUpdateModuleParams(track.index, track.engineId, updater),
          onWriteStepPLock: () => {},
          onAuditionHit: (tIdx) => onAuditionTrack(tIdx),
        })
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-2.5">
      {/* 8-Track Skiff Selector */}
      <div className="grid shrink-0 grid-cols-4 gap-1.5 lg:grid-cols-8">
        {project.tracks.map((t) => {
          const isActive = t.index === selectedTrack;
          return (
            <button
              key={t.index}
              type="button"
              onClick={() => onSelectTrack(t.index)}
              className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition ${
                isActive
                  ? 'border-amber-400 bg-white/10 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
                  : 'border-white/10 bg-[#121620] hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span
                  className="font-studio-mono text-[10px] font-bold"
                  style={{ color: t.color }}
                >
                  T{t.index + 1}
                </span>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.color }} />
              </div>
              <span className="truncate text-[10px] font-semibold text-white">
                {t.name}
              </span>
              <span className="font-studio-mono truncate text-[9px] text-gray-400">
                {t.engineId}
              </span>
            </button>
          );
        })}
      </div>

      {/* Unified Module Rack Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#121620] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="font-studio-mono rounded px-2 py-0.5 text-[10px] font-bold text-black"
            style={{ backgroundColor: track.color }}
          >
            T{track.index + 1}
          </span>
          <select
            value={track.engineId}
            onChange={(e) =>
              onChangeTrackEngine(track.index, e.target.value as SynthEngineId)
            }
            className="font-studio-mono rounded border border-white/20 bg-black/50 px-2 py-1 text-[11px] font-semibold text-white focus:outline-none"
          >
            {ALL_MODULES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.shortName})
              </option>
            ))}
          </select>

          {drumVoices && (
            <select
              value={currentDrumVoice}
              onChange={(e) => onChangeDrumVoice(track.index, e.target.value)}
              className="font-studio-mono rounded border border-amber-500/40 bg-black/50 px-2 py-1 text-[11px] font-semibold text-amber-300 focus:outline-none"
            >
              {drumVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.code} — {v.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Presets + Mutate + Audition */}
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() =>
                onUpdateModuleParams(track.index, track.engineId, (prev) => ({
                  ...prev,
                  ...preset.patch,
                }))
              }
              className="rounded border border-white/10 bg-white/5 px-2 py-1 text-[9px] font-semibold text-gray-200 hover:bg-white/15"
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              onUpdateModuleParams(track.index, track.engineId, (prev) =>
                mutateModuleParams(prev)
              )
            }
            className="rounded border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-[10px] font-bold text-purple-300 hover:bg-purple-500/25"
          >
            MUTATE
          </button>
          <button
            type="button"
            onClick={() => onQuickSavePatch(track.index)}
            className="rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30"
            title="Save current track sound to Patch Library"
          >
            SAVE PATCH
          </button>
          <button
            type="button"
            onClick={() => onAuditionTrack(track.index)}
            className="rounded bg-emerald-500 px-3 py-1 text-[10px] font-bold text-black hover:bg-emerald-400"
          >
            ▶ AUDITION
          </button>
        </div>
      </div>

      {/* Mounted Hardware Panel */}
      <div className="studio-thin-scroll flex-1 min-h-0 overflow-auto rounded-lg border border-white/10 bg-[#0D1119] p-3">
        {renderedPanel ?? (
          <ProSynthCompactPanel
            track={track}
            params={currentParams}
            onUpdateParams={(updater) =>
              onUpdateModuleParams(track.index, track.engineId, updater)
            }
            onAudition={() => onAuditionTrack(track.index)}
          />
        )}
      </div>
    </div>
  );
};
