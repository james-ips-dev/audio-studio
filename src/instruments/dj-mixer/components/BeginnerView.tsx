import React from 'react';
import type { Language } from '../../../core/useTranslation';
import { djT } from '../i18n';
import {
  DECK_ACCENT,
  type DeckId,
  type DeckState,
  type DjTrackRecord,
  type MixerPrefs,
  type MixerTelemetry,
} from '../types';
import { Crossfader } from './Crossfader';
import { DjKnob } from './DjKnob';
import { Platter } from './Platter';
import { Waveform } from './Waveform';

export interface BeginnerViewProps {
  deckA: DeckState;
  deckB: DeckState;
  trackA: DjTrackRecord | null;
  trackB: DjTrackRecord | null;
  prefs: MixerPrefs;
  language: Language;
  getTelemetry: () => MixerTelemetry;
  onTogglePlay: (deckId: DeckId) => void;
  onCue: (deckId: DeckId) => void;
  onSync: (deckId: DeckId) => void;
  onFilterChange: (deckId: DeckId, val: number) => void;
  onCrossfaderChange: (val: number) => void;
  onCrossfaderReset: () => void;
  onSeek: (deckId: DeckId, timeSec: number) => void;
  onNudge: (deckId: DeckId, mult: number) => void;
}

export const BeginnerView: React.FC<BeginnerViewProps> = ({
  deckA,
  deckB,
  trackA,
  trackB,
  prefs,
  language,
  getTelemetry,
  onTogglePlay,
  onCue,
  onSync,
  onFilterChange,
  onCrossfaderChange,
  onCrossfaderReset,
  onSeek,
  onNudge,
}) => {
  const renderDeckCard = (
    deckId: DeckId,
    deck: DeckState,
    track: DjTrackRecord | null,
    orderClass: string
  ) => {
    const accent = DECK_ACCENT[deckId];
    return (
      <div className={`${orderClass} dj-panel rounded-lg p-2.5 flex flex-col items-center gap-2 min-w-0`}>
        <div className="w-full flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
          <div className="min-w-0">
            <div className="font-studio-mono text-[11px] font-black" style={{ color: accent }}>
              DECK {deckId}
            </div>
            <div className="text-[11px] font-semibold text-white truncate">
              {track ? track.title : djT(language, 'Empty Deck', '未ロード')}
            </div>
          </div>
          <span className="font-studio-mono text-[10px] font-bold px-2 py-0.5 rounded bg-black/30 text-amber-300 shrink-0">
            {track ? `${(track.bpm * deck.playbackRate).toFixed(1)} BPM` : '--'}
          </span>
        </div>

        <Platter
          deckId={deckId}
          track={track}
          isPlaying={deck.isPlaying}
          isLoading={deck.isLoading}
          playbackRate={deck.playbackRate}
          size="lg"
          getDeckTelemetry={() => getTelemetry()[deckId]}
          onNudge={(m) => onNudge(deckId, m)}
          onSeek={(t) => onSeek(deckId, t)}
        />

        <div className="w-full flex flex-wrap items-center justify-around gap-2">
          <div className="flex flex-col gap-1.5 flex-1 min-w-[110px] max-w-[160px]">
            <button
              type="button"
              disabled={!track || deck.isLoading}
              onClick={() => onTogglePlay(deckId)}
              style={{
                backgroundColor: deck.isPlaying ? accent : undefined,
                borderColor: accent,
                color: deck.isPlaying ? '#090C12' : accent,
              }}
              className="py-2 rounded-md border font-studio-mono text-[11px] font-black cursor-pointer disabled:opacity-40 transition-colors"
            >
              {deck.isPlaying
                ? `⏸ ${djT(language, 'PAUSE', '一時停止')}`
                : `▶ ${djT(language, 'PLAY', '再生')}`}
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!track}
                onClick={() => onCue(deckId)}
                className="py-1.5 rounded border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-studio-mono text-[10px] font-bold cursor-pointer disabled:opacity-40"
              >
                {djT(language, 'CUE', 'キュー')}
              </button>
              <button
                type="button"
                disabled={!trackA || !trackB}
                onClick={() => onSync(deckId)}
                className={`py-1.5 rounded border font-studio-mono text-[10px] font-bold cursor-pointer disabled:opacity-40 ${
                  deck.syncLocked
                    ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200'
                    : 'bg-white/5 hover:bg-white/10 border-white/20 text-gray-200'
                }`}
              >
                {djT(language, 'SYNC', 'シンク')}
              </button>
            </div>
          </div>

          <DjKnob
            label={djT(language, 'FILTER', 'フィルター')}
            value={deck.filter}
            min={-1}
            max={1}
            step={0.01}
            defaultValue={0}
            bipolar
            sizePx={52}
            accentColor={accent}
            formatValue={(v) =>
              Math.abs(v) < 0.03 ? 'OFF' : v < 0 ? `LP ${Math.round(-v * 100)}` : `HP ${Math.round(v * 100)}`
            }
            onChange={(val) => onFilterChange(deckId, val)}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2.5">
      <Waveform
        deckA={deckA}
        deckB={deckB}
        trackA={trackA}
        trackB={trackB}
        getTelemetry={getTelemetry}
        onSeek={onSeek}
      />

      <div className="grid grid-cols-2 gap-2 items-stretch">
        {renderDeckCard('A', deckA, trackA, '')}
        {renderDeckCard('B', deckB, trackB, '')}
      </div>

      <div className="dj-panel rounded-lg px-3 py-2 flex flex-col items-center justify-center gap-1.5">
        <Crossfader
          value={prefs.crossfader}
          curve={prefs.crossfaderCurve}
          language={language}
          onChange={onCrossfaderChange}
          onReset={onCrossfaderReset}
        />
      </div>
    </div>
  );
};
