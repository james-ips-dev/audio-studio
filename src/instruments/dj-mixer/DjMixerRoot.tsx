import React, { useState } from 'react';
import type { InstrumentComponentProps } from '../../core/types';
import { useTranslation } from '../../core/useTranslation';
import { BeginnerView } from './components/BeginnerView';
import { Crate } from './components/Crate';
import { ProView } from './components/ProView';
import { VuMeter } from './components/VuMeter';
import './dj-mixer.css';
import { useDjMixer } from './hooks/useDjMixer';
import { djT } from './i18n';

export const DjMixerRoot: React.FC<InstrumentComponentProps> = ({
  registerHandle,
  storageNamespace,
}) => {
  const { language } = useTranslation();
  const [crateOpen, setCrateOpen] = useState(true);

  const mixer = useDjMixer(registerHandle, storageNamespace);
  const trackA = mixer.tracks.find((t) => t.id === mixer.deckA.trackId) ?? null;
  const trackB = mixer.tracks.find((t) => t.id === mixer.deckB.trackId) ?? null;

  return (
    <div className="inst-djmixer h-full w-full flex flex-col overflow-hidden">
      {/* Compact Instrument Toolbar */}
      <div className="dj-panel shrink-0 px-3 py-1.5 border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22D3EE]" />
          <span className="font-studio-mono text-[11px] font-black tracking-wider text-cyan-300">
            DJ MIXER
          </span>

          {/* Beginner / Pro Mode Toggle */}
          <div className="flex items-center rounded-md bg-black/35 p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => mixer.setPrefs('mode', 'beginner')}
              className={`px-2.5 py-0.5 rounded font-studio-mono text-[10px] font-bold cursor-pointer transition-colors ${
                mixer.prefs.mode === 'beginner'
                  ? 'bg-cyan-500 text-black'
                  : 'text-gray-300 hover:text-white'
              }`}
            >
              {djT(language, 'BEGINNER', 'ビギナー')}
            </button>
            <button
              type="button"
              onClick={() => mixer.setPrefs('mode', 'pro')}
              className={`px-2.5 py-0.5 rounded font-studio-mono text-[10px] font-bold cursor-pointer transition-colors ${
                mixer.prefs.mode === 'pro'
                  ? 'bg-orange-500 text-black'
                  : 'text-gray-300 hover:text-white'
              }`}
            >
              {djT(language, 'PRO', 'プロ')}
            </button>
          </div>
        </div>

        {/* Right Controls: Master Volume + Master VU + Crate Toggle + Panic */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <span className="font-studio-mono text-[9px] text-gray-400">
              {djT(language, 'MST', 'MST')}
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={mixer.prefs.masterVolume}
              aria-label={djT(language, 'Master Volume', 'マスター音量')}
              onChange={(e) => mixer.setPrefs('masterVolume', parseFloat(e.target.value))}
              className="w-16 accent-cyan-400 cursor-pointer"
            />
            <VuMeter
              orientation="horizontal"
              active={mixer.deckA.isPlaying || mixer.deckB.isPlaying}
              getLevel={() => mixer.getTelemetry().masterVu}
            />
          </div>

          <button
            type="button"
            onClick={() => setCrateOpen((v) => !v)}
            className={`px-2 py-1 rounded border font-studio-mono text-[9px] font-bold cursor-pointer ${
              crateOpen
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                : 'bg-white/5 border-white/15 text-gray-300'
            }`}
          >
            {djT(language, 'CRATE', 'クレート')} ({mixer.tracks.length})
          </button>

          <button
            type="button"
            onClick={mixer.panic}
            title={djT(language, 'Stop both decks immediately', '両デッキ即時停止')}
            className="px-2 py-1 rounded border border-rose-500/60 bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-studio-mono text-[9px] font-black cursor-pointer"
          >
            !PANIC
          </button>
        </div>
      </div>

      {/* Optional Error Banner */}
      {mixer.errorBanner && (
        <div className="shrink-0 bg-rose-500/20 border-b border-rose-400/40 px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-studio-mono text-rose-200">
          <span>{mixer.errorBanner}</span>
          <button
            type="button"
            onClick={mixer.clearError}
            className="text-rose-200 hover:text-white cursor-pointer px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Scrollable Workspace Body */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-thin-scroll p-2.5 flex flex-col gap-2.5">
        {mixer.prefs.mode === 'beginner' ? (
          <BeginnerView
            deckA={mixer.deckA}
            deckB={mixer.deckB}
            trackA={trackA}
            trackB={trackB}
            prefs={mixer.prefs}
            language={language}
            getTelemetry={mixer.getTelemetry}
            onTogglePlay={(id) => void mixer.togglePlay(id)}
            onCue={mixer.cueDeck}
            onSync={mixer.syncDeck}
            onFilterChange={(id, val) => mixer.setDeckParam(id, 'filter', val)}
            onCrossfaderChange={(val) => mixer.setPrefs('crossfader', val)}
            onCrossfaderReset={mixer.resetCrossfader}
            onSeek={mixer.seekDeck}
            onNudge={mixer.nudgeDeck}
          />
        ) : (
          <ProView
            deckA={mixer.deckA}
            deckB={mixer.deckB}
            trackA={trackA}
            trackB={trackB}
            prefs={mixer.prefs}
            language={language}
            getTelemetry={mixer.getTelemetry}
            onTogglePlay={(id) => void mixer.togglePlay(id)}
            onCue={mixer.cueDeck}
            onSync={mixer.syncDeck}
            onSetDeckParam={mixer.setDeckParam}
            onSetPrefs={mixer.setPrefs}
            onCrossfaderReset={mixer.resetCrossfader}
            onSeek={mixer.seekDeck}
            onNudge={mixer.nudgeDeck}
            onTriggerHotCue={mixer.triggerHotCue}
            onClearHotCue={mixer.clearHotCue}
            onToggleBeatLoop={mixer.toggleBeatLoop}
            onExitLoop={mixer.exitLoop}
            onAdjustBpm={mixer.adjustDeckBpm}
          />
        )}

        {crateOpen && (
          <Crate
            tracks={mixer.tracks}
            loadedDeckA={mixer.deckA.trackId}
            loadedDeckB={mixer.deckB.trackId}
            importingCount={mixer.importingCount}
            language={language}
            onLoad={(id, deckId) => void mixer.loadTrackToDeck(id, deckId)}
            onImportFiles={(files) => void mixer.importFiles(files)}
            onDeleteTrack={(id) => void mixer.deleteUserTrack(id)}
          />
        )}
      </div>
    </div>
  );
};
