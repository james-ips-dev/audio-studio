import React, { useEffect, useRef, useState } from 'react';
import type { Language } from '../../../core/useTranslation';
import { verifyGeminiApiKey } from '../ai/geminiClient';
import {
  clearApiKey,
  GEMINI_MODEL_PRESETS,
  getSavedApiKey,
  getSavedModel,
  maskApiKey,
  sanitizePastedKey,
  saveApiKey,
  saveModel,
  validateApiKeyFormat,
} from '../ai/keyStorage';
import { vsT } from '../i18n/translations';

export interface ApiKeyOnboardingModalProps {
  isOpen: boolean;
  language: Language;
  initialError?: string | null;
  onClose: (skipped?: boolean) => void;
  onKeySaved: (maskedKey: string, modelId: string) => void;
  onKeyCleared: () => void;
}

export const ApiKeyOnboardingModal: React.FC<ApiKeyOnboardingModalProps> = ({
  isOpen,
  language,
  initialError,
  onClose,
  onKeySaved,
  onKeyCleared,
}) => {
  const [keyInput, setKeyInput] = useState<string>(() => getSavedApiKey());
  const [modelId, setModelId] = useState<string>(() => getSavedModel());
  const [showKey, setShowKey] = useState<boolean>(false);
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
    allowSaveAnyway?: boolean;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    queueMicrotask(() => {
      setKeyInput(getSavedApiKey());
      setModelId(getSavedModel());
      setFeedback(initialError ? { type: 'error', text: initialError } : null);
    });
  }, [isOpen, initialError]);

  // Global Ctrl+V / Cmd+V listener while modal is open so pasting anywhere drops the key right in
  useEffect(() => {
    if (!isOpen) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      const text = e.clipboardData?.getData('text') ?? '';
      if (text.trim()) {
        e.preventDefault();
        const cleaned = sanitizePastedKey(text);
        setKeyInput(cleaned);
        setFeedback({
          type: 'info',
          text: vsT(
            language,
            'Key pasted! Click "Verify & Start Jamming" to connect.',
            'キーを貼り付けました。「接続して始める」を押してください。'
          ),
        });
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [isOpen, language]);

  if (!isOpen) return null;

  const formatCheck = validateApiKeyFormat(keyInput);
  const hasSavedKey = Boolean(getSavedApiKey());

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = sanitizePastedKey(text);
      if (!cleaned) {
        setFeedback({
          type: 'info',
          text: vsT(
            language,
            'Clipboard is empty. Copy your key from Google AI Studio first.',
            'クリップボードが空です。先にGoogle AI Studioでキーをコピーしてください。'
          ),
        });
        return;
      }
      setKeyInput(cleaned);
      setFeedback({
        type: 'info',
        text: vsT(
          language,
          'Pasted from clipboard! Click "Verify & Start Jamming".',
          'クリップボードから貼り付けました！'
        ),
      });
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setFeedback({
        type: 'info',
        text: vsT(
          language,
          'Clipboard access blocked—press Ctrl+V / ⌘V to paste into the box.',
          '自動貼り付けがブロックされました。Ctrl+V / ⌘V で貼り付けてください。'
        ),
      });
    }
  };

  const handleVerifyAndSave = async () => {
    const cleaned = sanitizePastedKey(keyInput);
    if (!cleaned) {
      setFeedback({
        type: 'error',
        text: vsT(
          language,
          'Please paste your free Gemini API key first.',
          '先にGemini APIキーを入力してください。'
        ),
      });
      inputRef.current?.focus();
      return;
    }

    setVerifying(true);
    setFeedback({
      type: 'info',
      text: vsT(
        language,
        'Verifying key with Gemini...',
        'Gemini APIと接続確認中...'
      ),
    });

    const result = await verifyGeminiApiKey(cleaned, modelId);
    setVerifying(false);

    if (result.ok) {
      const saved = saveApiKey(cleaned);
      saveModel(modelId);
      setFeedback({
        type: 'success',
        text: vsT(
          language,
          'Connected! Ready for live text & voice jamming.',
          '接続成功！テキスト＆音声ライブコーディングの準備完了です。'
        ),
      });
      window.setTimeout(() => {
        onKeySaved(maskApiKey(saved), modelId);
        onClose(false);
      }, 450);
    } else {
      const isAuth = result.error.kind === 'auth';
      setFeedback({
        type: 'error',
        text: result.error.message,
        allowSaveAnyway: !isAuth,
      });
    }
  };

  const handleSaveAnyway = () => {
    const saved = saveApiKey(keyInput);
    saveModel(modelId);
    onKeySaved(maskApiKey(saved), modelId);
    onClose(false);
  };

  const handleClearKey = () => {
    clearApiKey();
    setKeyInput('');
    setFeedback({
      type: 'info',
      text: vsT(
        language,
        'Saved API key removed from this browser.',
        'このブラウザに保存されていたAPIキーを削除しました。'
      ),
    });
    onKeyCleared();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Gemini API Key Setup"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto studio-thin-scroll rounded-2xl border border-lime-400/35 bg-[#0f141e] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col">
        {/* Header */}
        <div className="px-5 pt-5 pb-3 border-b border-white/10 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-lime-400 shadow-[0_0_10px_#84CC16]" />
              <span className="font-studio-mono text-[10px] font-black tracking-widest uppercase text-lime-400">
                VOICE 3D STUDIO • BYOK SETUP
              </span>
            </div>
            <h2 className="text-lg font-bold tracking-tight text-white">
              {vsT(
                language,
                'Connect Your Free Gemini API Key',
                '無料のGemini APIキーを接続'
              )}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {vsT(
                language,
                'Takes ~30 seconds • $0 free tier • No credit card needed.',
                '所要時間約30秒・無料枠あり・クレジットカード不要'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose(true)}
            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-studio-mono cursor-pointer text-slate-200"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* 3-Step Visual Guide */}
        <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Step 1 */}
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex flex-col justify-between gap-2">
              <div>
                <span className="inline-block px-1.5 py-0.5 rounded bg-lime-500/20 text-lime-300 font-studio-mono text-[9px] font-black mb-1.5">
                  STEP 1
                </span>
                <p className="text-xs font-semibold text-white">
                  {vsT(language, 'Open Google AI Studio', 'Google AI Studioを開く')}
                </p>
                <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                  {vsT(
                    language,
                    'Sign in with any Google account. Free tier requires no billing.',
                    '通常のGoogleアカウントでログインできます。'
                  )}
                </p>
              </div>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg bg-lime-500 hover:bg-lime-400 text-slate-950 font-studio-mono text-[10px] font-black transition-colors"
              >
                {vsT(language, 'Open AI Studio ↗', 'AI Studioを開く ↗')}
              </a>
            </div>

            {/* Step 2 */}
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex flex-col gap-1">
              <span className="inline-block w-fit px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-studio-mono text-[9px] font-black mb-1">
                STEP 2
              </span>
              <p className="text-xs font-semibold text-white">
                {vsT(language, 'Create & Copy Key', 'キーを作成＆コピー')}
              </p>
              <p className="text-[11px] text-slate-400 leading-snug">
                {vsT(
                  language,
                  'Click "Create API key" (top right), then click "Copy" to copy your generated key.',
                  '右上の「APIキーを作成」を押し、「コピー」をクリックしてキーをコピーします。'
                )}
              </p>
            </div>

            {/* Step 3 */}
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex flex-col gap-1">
              <span className="inline-block w-fit px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-studio-mono text-[9px] font-black mb-1">
                STEP 3
              </span>
              <p className="text-xs font-semibold text-white">
                {vsT(language, 'Paste & Verify', '貼り付けて接続')}
              </p>
              <p className="text-[11px] text-slate-400 leading-snug">
                {vsT(
                  language,
                  'Return here and click Paste below (or press Ctrl+V / ⌘V anywhere).',
                  'この画面に戻り、下の貼り付けボタン（またはCtrl+V）を押してください。'
                )}
              </p>
            </div>
          </div>

          {/* Frictionless Key Input Area */}
          <div className="rounded-xl bg-black/40 border border-white/15 p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="vs-gemini-key-input"
                className="font-studio-mono text-[10px] font-bold uppercase tracking-wider text-slate-300"
              >
                {vsT(language, 'Your Gemini API Key', 'Gemini APIキー')}
              </label>
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="px-2.5 py-1 rounded-md bg-lime-500/20 hover:bg-lime-500/30 border border-lime-400/50 text-lime-200 font-studio-mono text-[9.5px] font-bold cursor-pointer"
              >
                📋 {vsT(language, 'Paste from Clipboard', 'クリップボードから貼付')}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                id="vs-gemini-key-input"
                type={showKey ? 'text' : 'password'}
                value={keyInput}
                onChange={(e) => {
                  setKeyInput(e.target.value);
                  setFeedback(null);
                }}
                placeholder="AIzaSy..."
                autoComplete="off"
                spellCheck={false}
                className="flex-1 min-w-0 rounded-lg bg-[#090d14] border border-white/20 focus:border-lime-400 px-3 py-2 font-studio-mono text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-studio-mono text-xs cursor-pointer"
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? '🙈' : '👁️'}
              </button>
            </div>

            {/* Instant Client-Side Format Validation */}
            {formatCheck.state === 'url' && (
              <p className="font-studio-mono text-[10px] text-amber-300">
                ⚠️{' '}
                {vsT(
                  language,
                  'That looks like a web link — copy the API key string instead.',
                  'URLのようです。APIキーの文字列をコピーしてください。'
                )}
              </p>
            )}
            {formatCheck.state === 'warn' && (
              <p className="font-studio-mono text-[10px] text-amber-300">
                ⚠️{' '}
                {vsT(
                  language,
                  'That key looks unusually short. Double-check your copy, then click Verify.',
                  'キーが短すぎるようです。コピー内容を確認してから接続を押してください。'
                )}
              </p>
            )}
            {formatCheck.state === 'valid' && (
              <p className="font-studio-mono text-[10px] text-lime-300">
                ✅ {vsT(language, 'Key format looks valid!', 'キーの形式は正常です！')}
              </p>
            )}

            {/* Status Feedback */}
            {feedback && (
              <div
                className={`rounded-lg px-3 py-2 font-studio-mono text-[10.5px] border flex flex-wrap items-center justify-between gap-2 ${
                  feedback.type === 'success'
                    ? 'bg-lime-500/15 border-lime-400/50 text-lime-200'
                    : feedback.type === 'error'
                      ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                      : 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                }`}
              >
                <span>{feedback.text}</span>
                {feedback.allowSaveAnyway && (
                  <button
                    type="button"
                    onClick={handleSaveAnyway}
                    className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white font-bold cursor-pointer"
                  >
                    {vsT(language, 'Save Anyway', 'このまま保存')}
                  </button>
                )}
              </div>
            )}

            {/* Collapsible Model Selector */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="font-studio-mono text-[9.5px] text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {advancedOpen ? '▾' : '▸'}{' '}
                {vsT(language, 'Model Speed Settings', 'モデル速度設定')} ({modelId})
              </button>
              {advancedOpen && (
                <div className="mt-2 flex flex-col gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {GEMINI_MODEL_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setModelId(preset.id)}
                        className={`px-2 py-1 rounded border font-studio-mono text-[9.5px] cursor-pointer ${
                          modelId === preset.id
                            ? 'bg-lime-500/20 border-lime-400/60 text-lime-200'
                            : 'bg-white/5 border-white/10 text-slate-300'
                        }`}
                      >
                        {language === 'ja' ? preset.labelJa : preset.labelEn}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    placeholder="gemini-3.8-flash"
                    className="rounded-md bg-[#090d14] border border-white/15 px-2.5 py-1 font-studio-mono text-[10px] text-slate-200 outline-none focus:border-lime-400"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Privacy Banner */}
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 text-[10.5px] text-emerald-200 leading-snug">
            🔒{' '}
            {vsT(
              language,
              'Your key stays solely in your browser (localStorage), connects directly to Google over HTTPS, and is never included in exported JSON patches.',
              'キーはこのブラウザのlocalStorageのみに保存され、HTTPSでGoogleへ直接送信されます。JSON書き出しにも含まれません。'
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 bg-black/25">
          <div className="flex items-center gap-2">
            {hasSavedKey && (
              <button
                type="button"
                onClick={handleClearKey}
                className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 font-studio-mono text-[10px] font-bold cursor-pointer"
              >
                🗑️ {vsT(language, 'Clear Saved Key', 'キーを削除')}
              </button>
            )}
            <button
              type="button"
              onClick={() => onClose(true)}
              className="px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 text-slate-200 font-studio-mono text-[10px] font-bold cursor-pointer"
            >
              {vsT(
                language,
                'Play Starter Groove Without AI',
                'AIなしでこのまま遊ぶ'
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={verifying || !keyInput.trim()}
            onClick={() => void handleVerifyAndSave()}
            className="px-4 py-1.5 rounded-lg bg-lime-500 hover:bg-lime-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-studio-mono text-[10.5px] font-black cursor-pointer shadow-[0_0_16px_rgba(132,204,22,0.35)]"
          >
            {verifying
              ? vsT(language, 'Verifying...', '確認中...')
              : vsT(language, 'Verify & Start Jamming', '接続して始める')}
          </button>
        </div>
      </div>
    </div>
  );
};
