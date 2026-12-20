import React, { useEffect, useRef, useState } from 'react';
import type { Language } from '../../../core/useTranslation';
import { vsT } from '../i18n/translations';

export type HumTargetTrack = 'melody' | 'bassline' | 'chords';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const QUICK_CHIPS: ReadonlyArray<{ en: string; ja: string; prompt: string }> = [
  {
    en: '303 Acid + 909 Drop',
    ja: '303アシッド + 909',
    prompt:
      'Switch drums to tr-909, bassline to tb-303 with high resonance and acid slides at 136 BPM, add overdrive and red cyber sphere visuals',
  },
  {
    en: '🎤 Vocal Chop Hook',
    ja: '🎤 AIボーカルチョップ',
    prompt:
      'Add a sliced vocal chop saying "Welcome to the cyber horizon" with voice Kore on steps 0, 3, 6, 8, 12, 14 and unmute vocals',
  },
  {
    en: 'Juno + OB-Xa 2-Oct Arp',
    ja: 'Juno + OB-Xa アルペジオ',
    prompt:
      'Set chords to oberheim-obxa, lead to juno-106, enable a 2-octave 16n upDown arpeggiator on chords with phaser and star tunnel visuals',
  },
  {
    en: '808 Cowbell + Minimoog',
    ja: '808カウベル + Minimoog',
    prompt:
      'Switch drums to tr-808 with percVoice cb cowbell melody, fat minimoog-d bassline, and tapeEcho delay',
  },
  {
    en: 'Crushed MS-20 Industrial',
    ja: 'MS-20 ビットクラッシュ',
    prompt:
      'Switch bassline and lead to korg-ms20, add 35% bitcrush and 45% drive, dark phrygian riff, and kaleidoscope camera',
  },
];

export interface PromptCommandBarProps {
  language: Language;
  isGenerating: boolean;
  hasApiKey: boolean;
  isHumming: boolean;
  onSubmitPrompt: (prompt: string, source?: 'text' | 'voice') => void;
  onStartHum: () => void;
  onStopHum: (targetTrack: HumTargetTrack) => void;
  onOpenKeyModal: () => void;
}

export const PromptCommandBar: React.FC<PromptCommandBarProps> = ({
  language,
  isGenerating,
  hasApiKey,
  isHumming,
  onSubmitPrompt,
  onStartHum,
  onStopHum,
  onOpenKeyModal,
}) => {
  const [prompt, setPrompt] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [humTarget, setHumTarget] = useState<HumTargetTrack>('melody');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTranscriptRef = useRef('');
  const interimTextRef = useRef('');

  const speechSupported = getSpeechRecognitionCtor() !== null;

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    };
  }, []);

  const handleToggleVoice = () => {
    if (!hasApiKey) {
      onOpenKeyModal();
      return;
    }

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    finalTranscriptRef.current = '';
    interimTextRef.current = '';
    setInterimText('');
    setSpeechError(null);

    const rec = new Ctor();
    rec.lang = language === 'ja' ? 'ja-JP' : 'en-US';
    rec.interimResults = true;
    rec.continuous = false;

    rec.onresult = (event) => {
      let interim = '';
      let finalStr = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalStr += txt;
        } else {
          interim += txt;
        }
      }
      finalTranscriptRef.current = finalStr.trim();
      const combined = (finalStr + ' ' + interim).trim();
      interimTextRef.current = combined;
      setInterimText(combined);
    };

    rec.onerror = (event) => {
      setIsListening(false);
      interimTextRef.current = '';
      setInterimText('');
      setSpeechError(
        event.error === 'no-speech'
          ? vsT(language, 'No speech heard — check mic or RDP audio input.', '音声が検出されませんでした（マイク設定を確認してください）。')
          : event.error === 'audio-capture' || event.error === 'not-allowed'
            ? vsT(language, `Mic error (${event.error}) — allow mic & enable RDP mic redirection.`, `マイクエラー (${event.error})`)
            : vsT(language, `Speech error: ${event.error}`, `音声認識エラー: ${event.error}`)
      );
    };

    rec.onend = () => {
      setIsListening(false);
      const spoken = (finalTranscriptRef.current || interimTextRef.current).trim();
      finalTranscriptRef.current = '';
      interimTextRef.current = '';
      setInterimText('');
      recognitionRef.current = null;
      if (spoken) {
        onSubmitPrompt(spoken, 'voice');
      }
    };

    recognitionRef.current = rec;
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleToggleHum = () => {
    if (!hasApiKey) {
      onOpenKeyModal();
      return;
    }
    if (isHumming) {
      onStopHum(humTarget);
    } else {
      onStartHum();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isGenerating) return;
    if (!hasApiKey) {
      onOpenKeyModal();
      return;
    }
    onSubmitPrompt(trimmed, 'text');
    setPrompt('');
  };

  return (
    <div className="vs-stage-hud-pill absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(95%,820px)] rounded-xl p-2 flex flex-col gap-1.5 shadow-2xl">
      {/* Quick Inspiration Chips + Hum Status */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto studio-thin-scroll pb-0.5">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-studio-mono text-[8.5px] uppercase tracking-wider opacity-65 shrink-0">
            {vsT(language, 'TRY:', '例:')}
          </span>
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip.en}
              type="button"
              disabled={isGenerating || isHumming}
              onClick={() => {
                if (!hasApiKey) {
                  onOpenKeyModal();
                  return;
                }
                onSubmitPrompt(chip.prompt, 'text');
              }}
              className="shrink-0 px-2 py-0.5 rounded-full bg-white/10 hover:bg-lime-500/25 border border-white/15 hover:border-lime-400/50 font-studio-mono text-[9px] font-semibold cursor-pointer disabled:opacity-40 transition-colors"
            >
              {language === 'ja' ? chip.ja : chip.en}
            </button>
          ))}
        </div>

        {isHumming && (
          <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/60 font-studio-mono text-[8.5px] font-bold text-amber-200">
            🎧 {vsT(language, 'Headphones recommended • -14dB duck', 'ヘッドホン推奨・-14dB減衰中')}
          </span>
        )}
      </div>

      {/* Live Voice Transcript Preview / Error */}
      {isListening && (
        <div className="rounded-md bg-rose-500/15 border border-rose-400/40 px-2.5 py-1 font-studio-mono text-[10px] text-rose-200 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse shrink-0" />
          <span className="truncate">
            {interimText ||
              vsT(language, 'Listening... speak your command', '聞き取り中…コマンドを話してください')}
          </span>
        </div>
      )}
      {!isListening && speechError && (
        <div className="rounded-md bg-amber-500/15 border border-amber-400/40 px-2.5 py-1 font-studio-mono text-[10px] text-amber-200 flex items-center justify-between gap-2">
          <span className="truncate">⚠️ {speechError}</span>
          <button
            type="button"
            onClick={() => setSpeechError(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Prompt Input + Voice + Hum Controls */}
      <form onSubmit={handleSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
        {/* Voice Command Button */}
        <button
          type="button"
          disabled={!speechSupported || isGenerating || isHumming}
          onClick={handleToggleVoice}
          title={
            speechSupported
              ? vsT(language, 'Click to speak a command', 'クリックして音声コマンドを入力')
              : vsT(
                  language,
                  'Speech recognition is unsupported in this browser (try Chrome/Edge)',
                  'このブラウザは音声認識に非対応です（Chrome/Edge推奨）'
                )
          }
          className={`shrink-0 px-2.5 py-1.5 rounded-lg border font-studio-mono text-[10px] font-black cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
            isListening
              ? 'bg-rose-500 text-white border-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.6)]'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
          }`}
        >
          {isListening
            ? vsT(language, '■ STOP MIC', '■ 停止')
            : vsT(language, '🎤 SPEAK', '🎤 音声')}
        </button>

        {/* Hum-to-Melody Button + Target Track */}
        <div className="shrink-0 flex items-center gap-1">
          <button
            type="button"
            disabled={isGenerating || isListening}
            onClick={handleToggleHum}
            title={vsT(
              language,
              'Hum a melody for 1-2 bars, then click again to quantize & send to Gemini',
              '1〜2小節ハミングして、もう一度押すと音階に揃えてGeminiへ送信します'
            )}
            className={`px-2.5 py-1.5 rounded-lg border font-studio-mono text-[10px] font-black cursor-pointer disabled:opacity-40 transition-colors ${
              isHumming
                ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.6)]'
                : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
            }`}
          >
            {isHumming
              ? vsT(language, '■ SEND HUM', '■ 送信')
              : vsT(language, '🎵 HUM', '🎵 ハミング')}
          </button>
          <select
            value={humTarget}
            disabled={isHumming || isGenerating}
            onChange={(e) => setHumTarget(e.target.value as HumTargetTrack)}
            aria-label="Hum target track"
            className="bg-black/50 border border-white/15 rounded-lg px-1.5 py-1.5 font-studio-mono text-[9px] text-slate-200 cursor-pointer disabled:opacity-50"
          >
            <option value="melody" className="bg-slate-900 text-white">
              {vsT(language, 'Lead', 'リード')}
            </option>
            <option value="bassline" className="bg-slate-900 text-white">
              {vsT(language, 'Bass', 'ベース')}
            </option>
            <option value="chords" className="bg-slate-900 text-white">
              {vsT(language, 'Chords', 'コード')}
            </option>
          </select>
        </div>

        {/* Text Prompt Input */}
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={isGenerating || isHumming}
          placeholder={
            hasApiKey
              ? vsT(
                  language,
                  'Describe a beat, chord change, synth, or 3D scene...',
                  'ビート・コード・音色・3D演出を入力…'
                )
              : vsT(
                  language,
                  'Setup Free AI Key above to unlock live-coding...',
                  '上の「無料AIキー設定」で有効化...'
                )
          }
          className="flex-1 min-w-[140px] rounded-lg bg-black/55 border border-white/20 focus:border-lime-400 px-3 py-1.5 font-studio-mono text-[10.5px] text-white outline-none disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={isGenerating || isHumming || (hasApiKey && !prompt.trim())}
          className="shrink-0 px-3.5 py-1.5 rounded-lg bg-lime-500 hover:bg-lime-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-studio-mono text-[10px] font-black cursor-pointer transition-colors"
        >
          {isGenerating
            ? vsT(language, '⏳ PATCHING...', '⏳ 生成中...')
            : hasApiKey
              ? vsT(language, '✨ APPLY', '✨ 適用')
              : vsT(language, '🔑 KEY', '🔑 設定')}
        </button>
      </form>
    </div>
  );
};
