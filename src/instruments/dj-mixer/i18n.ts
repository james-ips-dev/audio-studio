import type { Language } from '../../core/useTranslation';

export function djT(language: Language, en: string, ja: string): string {
  return language === 'ja' ? ja : en;
}
