/**
 * src/instruments/audio-arranger/components/tabs/ExportBounceTab.tsx
 *
 * Offline Mastering Bounce & Stem Export Desk:
 * - Faster-than-realtime `OfflineAudioContext` stereo bounce via `src/shared-ui/WavExporter.ts`
 * - Supports Full Arrangement, Loop Region Only, and Selected Single Clip (Audacity workflow)
 * - Individual Track Stems export + Live Real-Time Stereo WAV Session Recorder
 * - Clean `AudioExportFormat` selector (`wav` active; `mp3` slot cleanly architected)
 */

import React, { useState } from 'react';
import {
  formatMinutesSecondsMs,
  getArrangementEndSec,
  type ArrangerClip,
  type ArrangerProject,
  type AudioExportOptions,
  type ExportScopeMode,
} from '../../types';

export interface ExportBounceTabProps {
  project: ArrangerProject;
  selectedClip: ArrangerClip | null;
  isExporting: boolean;
  isLiveWavRecording: boolean;
  onRunOfflineExport: (options: AudioExportOptions) => void;
  onExportStems: () => void;
  onToggleLiveWavRecord: () => void;
  onExportProjectJson: () => void;
}

export const ExportBounceTab: React.FC<ExportBounceTabProps> = ({
  project,
  selectedClip,
  isExporting,
  isLiveWavRecording,
  onRunOfflineExport,
  onExportStems,
  onToggleLiveWavRecord,
  onExportProjectJson,
}) => {
  const [scope, setScope] = useState<ExportScopeMode>('arrangement');
  const [sampleRate, setSampleRate] = useState<48000 | 44100>(48000);
  const [tailSec, setTailSec] = useState<number>(0.35);

  const arrangementDur = getArrangementEndSec(project);
  const loopDur = Math.max(0.25, project.loopEndSec - project.loopStartSec);
  const activeScopeDur =
    scope === 'loop'
      ? loopDur
      : scope === 'selectedClip' && selectedClip
        ? selectedClip.durationSec
        : arrangementDur;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 h-full min-h-0">
      {/* Left 7 Cols: Offline Mastering Render Configuration */}
      <div className="lg:col-span-7 rounded-xl border border-white/10 studio-module-fx p-3 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between border-b border-white/10 pb-1.5 font-studio-mono text-[10px]">
          <span className="font-bold text-purple-200 uppercase">
            💾 OFFLINE MASTER BOUNCE (WAV / MP3 ARCHITECTURE)
          </span>
          <span className="text-gray-400">
            Render Span: {formatMinutesSecondsMs(activeScopeDur + tailSec)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-studio-mono text-[9.5px]">
          {/* Render Scope */}
          <div className="bg-black/40 rounded-lg border border-white/10 p-2 space-y-1">
            <div className="text-[8.5px] text-gray-400 font-bold uppercase">
              1. RENDER SCOPE
            </div>
            <select
              value={
                scope === 'selectedClip' && !selectedClip ? 'arrangement' : scope
              }
              onChange={(e) => setScope(e.target.value as ExportScopeMode)}
              className="w-full h-7 rounded px-1.5 font-bold border border-white/15 cursor-pointer"
            >
              <option value="arrangement">
                Full Song ({arrangementDur.toFixed(1)}s)
              </option>
              <option value="loop">
                Loop Region ({loopDur.toFixed(1)}s)
              </option>
              <option value="selectedClip" disabled={!selectedClip}>
                {selectedClip
                  ? `Selected Clip: ${selectedClip.name}`
                  : 'Selected Clip (Select one first)'}
              </option>
            </select>
          </div>

          {/* Sample Rate & Format */}
          <div className="bg-black/40 rounded-lg border border-white/10 p-2 space-y-1">
            <div className="text-[8.5px] text-gray-400 font-bold uppercase">
              2. FORMAT & SAMPLE RATE
            </div>
            <select
              value={sampleRate}
              onChange={(e) =>
                setSampleRate(Number(e.target.value) as 48000 | 44100)
              }
              className="w-full h-7 rounded px-1.5 font-bold border border-white/15 cursor-pointer"
            >
              <option value={48000}>WAV 16-bit • 48.0 kHz</option>
              <option value={44100}>WAV 16-bit • 44.1 kHz</option>
            </select>
          </div>

          {/* FX / Reverb Tail */}
          <div className="bg-black/40 rounded-lg border border-white/10 p-2 space-y-1">
            <div className="text-[8.5px] text-gray-400 font-bold uppercase">
              3. REVERB / FX TAIL
            </div>
            <select
              value={tailSec}
              onChange={(e) => setTailSec(Number(e.target.value))}
              className="w-full h-7 rounded px-1.5 font-bold border border-white/15 cursor-pointer"
            >
              <option value={0}>0.0s (Exact Cut — Seamless Loops)</option>
              <option value={0.35}>+0.35s (Natural Release)</option>
              <option value={1.5}>+1.50s (Full Reverb Tail)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-studio-mono text-[10px]">
          <button
            type="button"
            disabled={isExporting}
            onClick={() =>
              onRunOfflineExport({
                format: 'wav',
                scope:
                  scope === 'selectedClip' && !selectedClip
                    ? 'arrangement'
                    : scope,
                sampleRate,
                selectedClipId: selectedClip?.id ?? null,
                includeTailSec: tailSec,
              })
            }
            className="h-9 px-4 rounded-lg bg-purple-500 hover:bg-purple-400 text-black font-bold shadow cursor-pointer disabled:opacity-50 transition-all"
          >
            {isExporting
              ? '⏳ RENDERING AUDIO...'
              : '💾 BOUNCE & DOWNLOAD STEREO .WAV'}
          </button>

          <span className="px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/10 text-[9px] text-gray-400">
            Includes all Fades, Insert FX & Volume Automation Lines
          </span>
        </div>
      </div>

      {/* Right 5 Cols: Multi-Track Stems, Live WAV Capture & Portable Project JSON */}
      <div className="lg:col-span-5 rounded-xl border border-white/10 studio-module-mod p-3 flex flex-col justify-between gap-2 font-studio-mono">
        <div className="text-[10px] font-bold text-amber-200 uppercase border-b border-white/10 pb-1.5">
          🎛️ STEMS, LIVE CAPTURE & PROJECT ARCHIVE
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[9.5px]">
          <button
            type="button"
            disabled={isExporting}
            onClick={onExportStems}
            className="py-2.5 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-sky-200 font-bold text-left cursor-pointer disabled:opacity-50"
          >
            <div>🎚️ EXPORT ALL STEMS</div>
            <div className="text-[8px] text-gray-400 mt-0.5">
              Individual 48kHz WAV per track
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleLiveWavRecord}
            className={`py-2.5 px-3 rounded-lg border font-bold text-left cursor-pointer ${
              isLiveWavRecording
                ? 'bg-red-600 text-white border-red-400 animate-pulse'
                : 'bg-rose-500/15 hover:bg-rose-500/30 border-rose-400/40 text-rose-200'
            }`}
          >
            <div>
              {isLiveWavRecording ? '■ STOP LIVE WAV REC' : '● LIVE MASTER REC'}
            </div>
            <div className="text-[8px] text-gray-300 mt-0.5">
              Real-time stereo bus capture
            </div>
          </button>
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-white/10 text-[9px]">
          <span className="text-gray-400">
            Save arrangement layout as `.json`:
          </span>
          <button
            type="button"
            onClick={onExportProjectJson}
            className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold cursor-pointer"
          >
            📦 EXPORT PROJECT .JSON
          </button>
        </div>
      </div>
    </div>
  );
};
