import React, { useState } from 'react';
import type { Language } from '../../../core/useTranslation';
import { vsT } from '../i18n/translations';
import type { PatchHistoryEntry, SongState } from '../state/types';

export interface StateInspectorDrawerProps {
  songState: SongState;
  history: PatchHistoryEntry[];
  language: Language;
  onClose: () => void;
}

export const StateInspectorDrawer: React.FC<StateInspectorDrawerProps> = ({
  songState,
  history,
  language,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(songState, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <aside className="vs-panel w-80 max-w-[88vw] h-full flex flex-col overflow-hidden shadow-2xl z-20 border-y-0 border-r-0">
      <div className="shrink-0 px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2">
        <span className="font-studio-mono text-[10px] font-black tracking-wider text-lime-400">
          {vsT(language, 'LIVE SONGSTATE & PATCH LOG', 'ライブ状態 & パッチ履歴')}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyJson}
            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 font-studio-mono text-[9px] font-bold cursor-pointer"
          >
            {copied
              ? vsT(language, '✓ COPIED', '✓ コピー済')
              : vsT(language, 'COPY JSON', 'JSONコピー')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-rose-500/30 font-studio-mono text-[10px] cursor-pointer"
            aria-label="Close State Inspector"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Patch & Scene History */}
      <div className="shrink-0 max-h-44 overflow-y-auto studio-thin-scroll p-2.5 border-b border-white/10 flex flex-col gap-1.5">
        <span className="font-studio-mono text-[9px] uppercase tracking-wider text-gray-400">
          {vsT(language, 'Recent Transitions', '最近のシーン変更')} ({history.length})
        </span>
        {history.length === 0 ? (
          <p className="font-studio-mono text-[9px] text-gray-500">
            {vsT(
              language,
              'Switch presets or apply patches to see bar-quantized transitions here.',
              'プリセット切替やパッチ適用の履歴がここに表示されます。'
            )}
          </p>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              className="vs-card rounded px-2 py-1.5 flex flex-col gap-0.5"
            >
              <div className="flex items-center justify-between gap-1 font-studio-mono text-[8.5px] text-gray-400">
                <span className="uppercase font-bold text-lime-400">
                  {item.source}
                </span>
                {item.latencyMs !== null && <span>{item.latencyMs} ms</span>}
              </div>
              <span className="font-studio-mono text-[9.5px] font-semibold">
                {item.summary}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Live SongState JSON */}
      <div className="flex-1 min-h-0 overflow-auto studio-thin-scroll p-2.5">
        <pre className="font-studio-mono text-[9px] leading-relaxed whitespace-pre-wrap break-all opacity-90">
          {JSON.stringify(songState, null, 2)}
        </pre>
      </div>
    </aside>
  );
};
