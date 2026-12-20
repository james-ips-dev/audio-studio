import React from 'react';
import type { Language } from '../../../core/useTranslation';
import { djT } from '../i18n';
import {
  BEAT_LOOP_OPTIONS,
  DECK_ACCENT,
  HOT_CUE_COLORS,
  type CrossfaderCurve,
  type DeckId,
  type DeckState,
  type DjTrackRecord,
  type MixerPrefs,
  type MixerTelemetry,
  clamp,
  formatTimeWithTenths,
} from '../types';
import { Crossfader } from './Crossfader';
import { DjKnob } from './DjKnob';
import { Platter } from './Platter';
import { VuMeter } from './VuMeter';
import { Waveform } from './Waveform';

export interface ProViewProps {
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
  onSetDeckParam: <K extends keyof DeckState>(
    deckId: DeckId,
    key: K,
    value: DeckState[K]
  ) => void;
  onSetPrefs: <K extends keyof MixerPrefs>(key: K, value: MixerPrefs[K]) => void;
  onCrossfaderReset: () => void;
  onSeek: (deckId: DeckId, timeSec: number) => void;
  onNudge: (deckId: DeckId, mult: number) => void;
  onTriggerHotCue: (deckId: DeckId, slot: number) => void;
  onClearHotCue: (deckId: DeckId, slot: number) => void;
  onToggleBeatLoop: (deckId: DeckId, beats: number) => void;
  onExitLoop: (deckId: DeckId) => void;
  onAdjustBpm: (deckId: DeckId, delta: number) => void;
}

export const ProView: React.FC<ProViewProps> = ({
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
  onSetDeckParam,
  onSetPrefs,
  onCrossfaderReset,
  onSeek,
  onNudge,
  onTriggerHotCue,
  onClearHotCue,
  onToggleBeatLoop,
  onExitLoop,
  onAdjustBpm,
}) => {
  const renderEqStrip = (deckId: DeckId, deck: DeckState) => {
    const accent = DECK_ACCENT[deckId];
    const bands: Array<{
      label: string;
      valKey: 'eqHighDb' | 'eqMidDb' | 'eqLowDb';
      killKey: 'killHigh' | 'killMid' | 'killLow';
    }> = [
      { label: 'HI', valKey: 'eqHighDb', killKey: 'killHigh' },
      { label: 'MID', valKey: 'eqMidDb', killKey: 'killMid' },
      { label: 'LOW', valKey: 'eqLowDb', killKey: 'killLow' },
    ];

    return (
      <div className="flex flex-col items-center gap-1.5 min-w-0">
        <span style={{ color: accent }} className="font-studio-mono text-[10px] font-black">
          CH {deckId}
        </span>

        {/* TRIM + FILTER side-by-side to keep mixer compact */}
        <div className="flex items-center justify-center gap-1.5">
          <DjKnob
            label="TRIM"
            value={deck.trimDb}
            min={-12}
            max={12}
            step={0.5}
            defaultValue={0}
            bipolar
            sizePx={36}
            accentColor={accent}
            formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}`}
            onChange={(val) => onSetDeckParam(deckId, 'trimDb', val)}
          />
          <DjKnob
            label="FLT"
            value={deck.filter}
            min={-1}
            max={1}
            step={0.01}
            defaultValue={0}
            bipolar
            sizePx={36}
            accentColor={accent}
            formatValue={(v) =>
              Math.abs(v) < 0.03 ? 'OFF' : v < 0 ? `L${Math.round(-v * 99)}` : `H${Math.round(v * 99)}`
            }
            onChange={(val) => onSetDeckParam(deckId, 'filter', val)}
          />
        </div>

        {/* 3-Band Kill EQ compact rows */}
        <div className="w-full flex flex-col gap-1">
          {bands.map((b) => {
            const killed = deck[b.killKey];
            return (
              <div key={b.label} className="flex items-center justify-center gap-1.5">
                <DjKnob
                  label={b.label}
                  value={deck[b.valKey]}
                  min={-24}
                  max={6}
                  step={0.5}
                  defaultValue={0}
                  bipolar
                  sizePx={34}
                  accentColor={killed ? '#EF4444' : accent}
                  formatValue={(v) => (killed ? 'KILL' : `${v >= 0 ? '+' : ''}${v.toFixed(0)}`)}
                  onChange={(val) => onSetDeckParam(deckId, b.valKey, val)}
                />
                <button
                  type="button"
                  onClick={() => onSetDeckParam(deckId, b.killKey, !killed)}
                  className={`px-1.5 py-1 rounded font-studio-mono text-[8px] font-black border cursor-pointer transition-colors ${
                    killed
                      ? 'bg-rose-500 border-rose-300 text-white'
                      : 'bg-white/5 border-white/15 text-gray-400 hover:text-white'
                  }`}
                >
                  K
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onSetDeckParam(deckId, 'cueEnabled', !deck.cueEnabled)}
          className={`w-full py-1 rounded font-studio-mono text-[8.5px] font-black border cursor-pointer transition-colors ${
            deck.cueEnabled
              ? 'bg-amber-400 border-amber-200 text-black'
              : 'bg-white/5 border-white/15 text-gray-300 hover:text-white'
          }`}
        >
          CUE
        </button>

        {/* Channel Fader + Live VU */}
        <div className="flex items-center justify-center gap-2 pt-0.5">
          <div className="dj-vfader-wrap">
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={deck.volume}
              aria-label={`Deck ${deckId} Volume`}
              onChange={(e) => onSetDeckParam(deckId, 'volume', parseFloat(e.target.value))}
              className="dj-vfader"
              style={{ height: '84px' }}
            />
          </div>
          <VuMeter
            orientation="vertical"
            active={deck.isPlaying}
            getLevel={() => getTelemetry()[deckId].vuLevel}
            className="h-[84px]"
          />
        </div>
      </div>
    );
  };

  const renderDeckPanel = (
    deckId: DeckId,
    deck: DeckState,
    track: DjTrackRecord | null,
    orderClass: string
  ) => {
    const accent = DECK_ACCENT[deckId];
    const pitchPct = (deck.playbackRate - 1) * 100;
    const minRate = 1 - deck.pitchRange / 100;
    const maxRate = 1 + deck.pitchRange / 100;

    return (
      <div className={`${orderClass} dj-panel rounded-lg p-2 flex flex-col gap-1.5 min-w-0 justify-between`}>
        {/* Track Header & Manual BPM Nudge */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
          <div className="min-w-0">
            <div style={{ color: accent }} className="font-studio-mono text-[9.5px] font-black leading-none">
              DECK {deckId}
            </div>
            <div className="text-[11px] font-semibold text-white truncate leading-tight mt-0.5">
              {track ? track.title : djT(language, 'Empty Deck', '未ロード')}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 font-studio-mono">
            <button
              type="button"
              disabled={!track}
              onClick={() => onAdjustBpm(deckId, -0.5)}
              className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-[9px] text-gray-300 cursor-pointer disabled:opacity-40"
              title="Decrease base BPM"
            >
              -
            </button>
            <span className="px-1.5 py-0.5 rounded bg-black/30 text-amber-300 text-[9.5px] font-bold tabular-nums">
              {track ? `${(track.bpm * deck.playbackRate).toFixed(1)}` : '--.-'}
            </span>
            <button
              type="button"
              disabled={!track}
              onClick={() => onAdjustBpm(deckId, 0.5)}
              className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-[9px] text-gray-300 cursor-pointer disabled:opacity-40"
              title="Increase base BPM"
            >
              +
            </button>
          </div>
        </div>

        {/* Platter + Pitch Fader Row */}
        <div className="flex flex-wrap items-center justify-around gap-1.5 py-0.5">
          <Platter
            deckId={deckId}
            track={track}
            isPlaying={deck.isPlaying}
            isLoading={deck.isLoading}
            playbackRate={deck.playbackRate}
            size="md"
            getDeckTelemetry={() => getTelemetry()[deckId]}
            onNudge={(m) => onNudge(deckId, m)}
            onSeek={(t) => onSeek(deckId, t)}
          />

          <div className="flex flex-col items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                onSetDeckParam(deckId, 'pitchRange', deck.pitchRange === 8 ? 16 : 8)
              }
              className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/15 font-studio-mono text-[8px] font-bold text-gray-300 cursor-pointer"
            >
              ±{deck.pitchRange}%
            </button>

            <div className="dj-vfader-wrap">
              <input
                type="range"
                min={minRate}
                max={maxRate}
                step={0.001}
                value={clamp(deck.playbackRate, minRate, maxRate)}
                aria-label={`Deck ${deckId} Pitch Fader`}
                onChange={(e) =>
                  onSetDeckParam(deckId, 'playbackRate', parseFloat(e.target.value))
                }
                onDoubleClick={() => onSetDeckParam(deckId, 'playbackRate', 1)}
                className="dj-vfader"
                style={{ height: '84px' }}
              />
            </div>

            <span className="font-studio-mono text-[8.5px] font-bold text-gray-300 tabular-nums">
              {pitchPct >= 0 ? '+' : ''}
              {pitchPct.toFixed(1)}%
            </span>

            <button
              type="button"
              onClick={() => onSetDeckParam(deckId, 'keyLock', !deck.keyLock)}
              className={`px-1.5 py-0.5 rounded font-studio-mono text-[8px] font-black border cursor-pointer ${
                deck.keyLock
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                  : 'bg-white/5 border-white/15 text-gray-400'
              }`}
            >
              {djT(language, 'KEY', 'キー')}
            </button>
          </div>
        </div>

        {/* Transport & Nudge */}
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            disabled={!track || deck.isLoading}
            onClick={() => onTogglePlay(deckId)}
            style={{
              backgroundColor: deck.isPlaying ? accent : undefined,
              borderColor: accent,
              color: deck.isPlaying ? '#090C12' : accent,
            }}
            className="py-1.5 rounded border font-studio-mono text-[10px] font-black cursor-pointer disabled:opacity-40"
          >
            {deck.isPlaying ? '⏸' : '▶'}
          </button>
          <button
            type="button"
            disabled={!track}
            onClick={() => onCue(deckId)}
            className="py-1.5 rounded border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-studio-mono text-[9px] font-bold cursor-pointer disabled:opacity-40"
          >
            CUE
          </button>
          <button
            type="button"
            disabled={!trackA || !trackB}
            onClick={() => onSync(deckId)}
            className={`py-1.5 rounded border font-studio-mono text-[9px] font-bold cursor-pointer disabled:opacity-40 ${
              deck.syncLocked
                ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200'
                : 'bg-white/5 hover:bg-white/10 border-white/20 text-gray-200'
            }`}
          >
            SYNC
          </button>
          <button
            type="button"
            onClick={() => onSetDeckParam(deckId, 'repeatTrack', !deck.repeatTrack)}
            className={`py-1.5 rounded border font-studio-mono text-[9px] font-bold cursor-pointer ${
              deck.repeatTrack
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300'
                : 'bg-white/5 border-white/15 text-gray-400'
            }`}
          >
            RPT
          </button>
        </div>

        {/* Pitch Bend */}
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onPointerDown={() => onNudge(deckId, 0.94)}
            onPointerUp={() => onNudge(deckId, 1)}
            onPointerLeave={() => onNudge(deckId, 1)}
            onPointerCancel={() => onNudge(deckId, 1)}
            className="py-1 rounded bg-white/5 hover:bg-white/15 border border-white/10 font-studio-mono text-[8.5px] text-gray-300 cursor-pointer touch-none-control"
          >
            ◀ {djT(language, 'BEND -', '遅く')}
          </button>
          <button
            type="button"
            onPointerDown={() => onNudge(deckId, 1.06)}
            onPointerUp={() => onNudge(deckId, 1)}
            onPointerLeave={() => onNudge(deckId, 1)}
            onPointerCancel={() => onNudge(deckId, 1)}
            className="py-1 rounded bg-white/5 hover:bg-white/15 border border-white/10 font-studio-mono text-[8.5px] text-gray-300 cursor-pointer touch-none-control"
          >
            {djT(language, 'BEND +', '速く')} ▶
          </button>
        </div>

        {/* Hot Cues */}
        <div className="grid grid-cols-4 gap-1">
          {[0, 1, 2, 3].map((idx) => {
            const cueTime = track?.hotCues[idx] ?? null;
            const color = HOT_CUE_COLORS[idx] ?? '#FBBF24';
            return (
              <button
                key={idx}
                type="button"
                disabled={!track}
                title={djT(language, 'Click to set/jump • Right-click to clear', 'クリックで設定/移動 • 右クリックで消去')}
                onClick={() => onTriggerHotCue(deckId, idx)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onClearHotCue(deckId, idx);
                }}
                style={
                  cueTime !== null
                    ? { backgroundColor: `${color}33`, borderColor: color, color }
                    : undefined
                }
                className="py-1 px-0.5 rounded border border-white/15 bg-white/5 font-studio-mono text-[8.5px] font-bold text-gray-400 cursor-pointer disabled:opacity-40 leading-tight"
              >
                <div>C{idx + 1}</div>
                <div className="text-[7px] opacity-80">
                  {cueTime !== null ? formatTimeWithTenths(cueTime) : 'SET'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Beat Loops */}
        <div className="grid grid-cols-5 gap-1">
          {BEAT_LOOP_OPTIONS.map((beats) => {
            const isAct = deck.loop.active && deck.loop.beats === beats;
            return (
              <button
                key={beats}
                type="button"
                disabled={!track}
                onClick={() => onToggleBeatLoop(deckId, beats)}
                className={`py-1 rounded border font-studio-mono text-[9px] font-bold cursor-pointer disabled:opacity-40 ${
                  isAct
                    ? 'bg-emerald-500 border-emerald-200 text-black'
                    : 'bg-white/5 hover:bg-white/10 border-white/15 text-gray-300'
                }`}
              >
                {beats}
              </button>
            );
          })}
          <button
            type="button"
            disabled={!deck.loop.active}
            onClick={() => onExitLoop(deckId)}
            className="py-1 rounded border border-rose-400/50 bg-rose-500/15 hover:bg-rose-500/30 font-studio-mono text-[8px] font-black text-rose-300 cursor-pointer disabled:opacity-30"
          >
            EXIT
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <Waveform
        deckA={deckA}
        deckB={deckB}
        trackA={trackA}
        trackB={trackB}
        getTelemetry={getTelemetry}
        onSeek={onSeek}
        compact
      />

      <div className="grid grid-cols-2 lg:grid-cols-[1fr_248px_1fr] gap-2 items-stretch">
        {renderDeckPanel('A', deckA, trackA, 'order-1')}

        {/* Crossfader placed directly underneath Decks A & B on narrow screens, and below the row on desktop */}
        <div className="order-3 lg:order-4 col-span-2 lg:col-span-3 dj-panel rounded-lg px-3 py-2">
          <Crossfader
            value={prefs.crossfader}
            curve={prefs.crossfaderCurve}
            showCurveToggle
            language={language}
            onChange={(val) => onSetPrefs('crossfader', val)}
            onCurveChange={(c: CrossfaderCurve) => onSetPrefs('crossfaderCurve', c)}
            onReset={onCrossfaderReset}
          />
        </div>

        {/* Compact Center Club Mixer */}
        <div className="order-4 lg:order-2 col-span-2 lg:col-span-1 dj-panel rounded-lg p-2 flex flex-col gap-2 justify-between">
          <div className="grid grid-cols-2 gap-2">
            {renderEqStrip('A', deckA)}
            {renderEqStrip('B', deckB)}
          </div>

          <div className="border-t border-white/10 pt-1.5 flex items-center justify-around gap-2">
            <DjKnob
              label="CUE/MST"
              value={prefs.cueMix}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0.5}
              bipolar
              sizePx={36}
              accentColor="#FBBF24"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={(val) => onSetPrefs('cueMix', val)}
            />
            <button
              type="button"
              onClick={() => onSetPrefs('splitMono', !prefs.splitMono)}
              title={djT(
                language,
                'Split Mono for DJ splitter cables: Left = Master, Right = Cue',
                'スプリットモノ出力（左=マスター / 右=キュー）'
              )}
              className={`px-2 py-1 rounded border font-studio-mono text-[8px] font-black cursor-pointer transition-colors ${
                prefs.splitMono
                  ? 'bg-amber-400 border-amber-200 text-black'
                  : 'bg-white/5 hover:bg-white/10 border-white/15 text-gray-300'
              }`}
            >
              <div>{djT(language, 'SPLIT MONO', 'スプリット')}</div>
              <div className="text-[7px] opacity-80">L=M / R=C</div>
            </button>
          </div>
        </div>

        {renderDeckPanel('B', deckB, trackB, 'order-2 lg:order-3')}
      </div>
    </div>
  );
};
