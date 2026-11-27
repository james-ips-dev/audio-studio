import { createContext, useContext } from 'react';

export type StudioTheme = 'light' | 'soft-light' | 'soft-dark' | 'dark';

export interface StudioHostContextValue {
  theme: StudioTheme;
  setTheme: (theme: StudioTheme) => void;
  language: 'en' | 'ja';
  toggleLanguage: () => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  audioRunningCount: number;
  audioSampleRate: number | null;
  isSwitching: boolean;
}

export const StudioHostContext = createContext<StudioHostContextValue | null>(
  null
);

export function useStudioHost(): StudioHostContextValue | null {
  return useContext(StudioHostContext);
}
