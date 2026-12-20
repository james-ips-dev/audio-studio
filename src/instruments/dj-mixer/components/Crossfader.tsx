import React from 'react';
import type { Language } from '../../../core/useTranslation';
import { djT } from '../i18n';
import type { CrossfaderCurve } from '../types';

export interface CrossfaderProps {
  value: number;
  curve: CrossfaderCurve;
  showCurveToggle?: boolean;
  language: Language;
  onChange: (nextVal: number) => void;
  onCurveChange?: (nextCurve: CrossfaderCurve) => void;
  onReset: () => void;
}

export const Crossfader: React.FC<CrossfaderProps> = ({
  value,
  curve,
  showCurveToggle = false,
  language,
  onChange,
  onCurveChange,
  onReset,
}) => {
  const pctA = Math.round(((1 - value) / 2) * 100);
  const pctB = 100 - pctA;

  return (
    <div className="w-full flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[10px] font-studio-mono font-bold">
        <span className="text-cyan-400">A {pctA}%</span>
        <button
          type="button"
          onClick={onReset}
          title={djT(language, 'Double-click or tap to center', 'タップで中央に戻す')}
          className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[9px] text-gray-300 cursor-pointer"
        >
          {djT(language, 'CENTER', '中央')}
        </button>
        <span className="text-orange-400">{pctB}% B</span>
      </div>

      <div className="relative flex items-center py-2">
        <div
          aria-hidden="true"
          className="absolute left-1/2 top-0.5 bottom-0.5 w-px -translate-x-1/2 bg-white/30 pointer-events-none"
        />
        <input
          type="range"
          min={-1}
          max={1}
          step={0.01}
          value={value}
          aria-label={djT(language, 'Crossfader', 'クロスフェーダー')}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          onDoubleClick={onReset}
          className="dj-crossfader relative z-10"
        />
      </div>

      {showCurveToggle && onCurveChange && (
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => onCurveChange('smooth')}
            className={`px-2 py-0.5 rounded text-[9px] font-studio-mono font-bold border cursor-pointer transition-colors ${
              curve === 'smooth'
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
            }`}
          >
            {djT(language, 'SMOOTH', 'スムース')}
          </button>
          <button
            type="button"
            onClick={() => onCurveChange('cut')}
            className={`px-2 py-0.5 rounded text-[9px] font-studio-mono font-bold border cursor-pointer transition-colors ${
              curve === 'cut'
                ? 'bg-orange-500/20 border-orange-400 text-orange-300'
                : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
            }`}
          >
            {djT(language, 'CUT', 'カット')}
          </button>
        </div>
      )}
    </div>
  );
};
