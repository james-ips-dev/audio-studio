import React from 'react';
import {
  MODULIZER_SCALES,
  NOTE_NAMES,
  PATTERN_SLOT_IDS,
  type ModulizerProject,
  type ModulizerScaleId,
  type ModulizerTab,
  type PatternSlotId,
} from '../types';

interface TopBarProps {
  project: ModulizerProject;
  isPlaying: boolean;
  activeTab: ModulizerTab;
  saveStatus: 'idle' | 'saving' | 'saved';
  onTogglePlay: () => void;
  onPanic: () => void;
  onTabChange: (tab: ModulizerTab) => void;
  onBpmChange: (bpm: number) => void;
  onSwingChange: (swing: number) => void;
  onKeyChange: (rootNote: number, scaleId: ModulizerScaleId) => void;
  onMasterVolumeChange: (vol: number) => void;
  onSelectPattern: (id: PatternSlotId) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onOpenLibrary: () => void;
  onResetProject: () => void;
}

const TABS: { id: ModulizerTab; label: string; ready: boolean }[] = [
  { id: 'seq', label: 'SEQ', ready: true },
  { id: 'rack', label: 'RACK', ready: true },
  { id: 'patch', label: 'PATCH', ready: true },
  { id: 'matrix', label: 'MATRIX', ready: true },
  { id: 'mix', label: 'MIX', ready: true },
];

export const TopBar: React.FC<TopBarProps> = ({
  project,
  isPlaying,
  activeTab,
  saveStatus,
  onTogglePlay,
  onPanic,
  onTabChange,
  onBpmChange,
  onSwingChange,
  onKeyChange,
  onMasterVolumeChange,
  onSelectPattern,
  onExportJson,
  onImportJson,
  onOpenLibrary,
  onResetProject,
}) => {
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/10 bg-[#10141D] px-3 py-2">
      {/* Brand Badge */}
      <div className="flex items-center gap-2 pr-2 border-r border-white/10">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.75)]" />
        <span className="font-studio-mono text-xs font-bold tracking-widest text-amber-300">
          MODULIZER
        </span>
      </div>

      {/* Transport */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onTogglePlay}
          className={`rounded-md px-3 py-1 text-[11px] font-bold tracking-wider transition ${
            isPlaying
              ? 'bg-emerald-500 text-black shadow-[0_0_12px_rgba(16,185,129,0.55)]'
              : 'bg-white/10 text-gray-200 hover:bg-white/20'
          }`}
        >
          {isPlaying ? '■ STOP' : '▶ PLAY'}
        </button>
        <button
          type="button"
          onClick={onPanic}
          title="All Notes Off & flush delay feedback"
          className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10px] font-bold tracking-wider text-rose-300 hover:bg-rose-500/30"
        >
          !PANIC
        </button>
      </div>

      {/* Pattern Slot Quick Select */}
      <div className="flex items-center gap-1 border-l border-white/10 pl-2">
        <span className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">
          PAT
        </span>
        <select
          value={project.activePatternId}
          onChange={(e) => onSelectPattern(e.target.value as PatternSlotId)}
          className="font-studio-mono rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] font-bold text-amber-300 focus:outline-none"
        >
          {PATTERN_SLOT_IDS.map((id) => (
            <option key={id} value={id}>
              {id} ({project.patterns[id].bars}B)
            </option>
          ))}
        </select>
      </div>

      {/* BPM & Swing */}
      <div className="flex items-center gap-2 border-l border-white/10 pl-2">
        <label className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">
          BPM
          <input
            type="number"
            min={40}
            max={240}
            value={project.bpm}
            onChange={(e) => onBpmChange(Math.max(40, Math.min(240, Number(e.target.value) || 120)))}
            className="font-studio-mono w-12 rounded border border-white/15 bg-black/40 px-1 py-0.5 text-center text-[11px] text-white focus:outline-none"
          />
        </label>
        <label className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">
          SWG
          <input
            type="range"
            min={0}
            max={75}
            value={project.swing}
            onChange={(e) => onSwingChange(Number(e.target.value))}
            className="studio-thick-slider h-1.5 w-14 accent-amber-400"
          />
          <span className="font-studio-mono w-7 text-[10px] text-gray-300">
            {project.swing}%
          </span>
        </label>
        <div className="flex items-center gap-1 border-l border-white/10 pl-2">
          <span className="text-[9px] font-semibold uppercase tracking-wider text-gray-400">
            KEY
          </span>
          <select
            value={project.rootNote ?? 0}
            onChange={(e) =>
              onKeyChange(Number(e.target.value), project.scaleId ?? 'minor')
            }
            className="font-studio-mono rounded border border-white/15 bg-black/40 px-1 py-0.5 text-[10px] font-bold text-emerald-300 focus:outline-none"
            title="Global Root Key"
          >
            {NOTE_NAMES.map((n, idx) => (
              <option key={n} value={idx}>
                {n}
              </option>
            ))}
          </select>
          <select
            value={project.scaleId ?? 'minor'}
            onChange={(e) =>
              onKeyChange(project.rootNote ?? 0, e.target.value as ModulizerScaleId)
            }
            className="font-studio-mono rounded border border-white/15 bg-black/40 px-1 py-0.5 text-[10px] font-bold text-emerald-300 focus:outline-none"
            title="Global Scale Lock"
          >
            {MODULIZER_SCALES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* View Tabs */}
      <nav className="ml-auto flex items-center gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`rounded-md px-2.5 py-1 text-[10px] font-bold tracking-wider transition ${
              activeTab === tab.id
                ? 'bg-amber-500 text-black shadow-[0_0_10px_rgba(245,158,11,0.4)]'
                : tab.ready
                ? 'bg-white/5 text-gray-300 hover:bg-white/15'
                : 'bg-white/5 text-gray-500 hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Master Vol & Status */}
      <div className="flex items-center gap-2 border-l border-white/10 pl-2">
        <label className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-gray-400">
          MST
          <input
            type="range"
            min={0}
            max={1.25}
            step={0.01}
            value={project.globalFx.masterVolume}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            className="studio-thick-slider h-1.5 w-14 accent-sky-400"
          />
        </label>
        <span className="font-studio-mono w-11 text-right text-[9px] text-gray-500">
          {saveStatus === 'saving' ? 'SYNC...' : saveStatus === 'saved' ? 'SAVED' : ''}
        </span>
        <button
          type="button"
          onClick={onOpenLibrary}
          title="Open Library (Saved Tracks, Sample Songs & Track Patches)"
          className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[9px] font-bold text-amber-300 hover:bg-amber-500/30"
        >
          LIB
        </button>
        <button
          type="button"
          onClick={onExportJson}
          title="Export project JSON"
          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-sky-300 hover:bg-white/15"
        >
          EXP
        </button>
        <label
          title="Import project JSON"
          className="cursor-pointer rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-emerald-300 hover:bg-white/15"
        >
          IMP
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportJson(file);
              e.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          onClick={onResetProject}
          title="Reset to factory starter rig"
          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-gray-400 hover:bg-white/15 hover:text-white"
        >
          INIT
        </button>
      </div>
    </header>
  );
};
