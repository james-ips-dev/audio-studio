const API_KEY_STORAGE_KEY = 'studio_suite_gemini_api_key';
const MODEL_STORAGE_KEY = 'studio_suite_gemini_model_v2';
const SKIP_SESSION_KEY = 'studio_suite_gemini_onboarding_skipped';

export const FAST_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const BALANCED_GEMINI_MODEL = 'gemini-3.8-flash';
export const DEFAULT_GEMINI_MODEL = FAST_GEMINI_MODEL;

export const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const FALLBACK_TTS_MODEL = 'gemini-3.8-flash-tts';

export interface ModelPresetOption {
  id: string;
  labelEn: string;
  labelJa: string;
  thinkingLevel: 'minimal' | 'low';
}

export const GEMINI_MODEL_PRESETS: ReadonlyArray<ModelPresetOption> = [
  {
    id: FAST_GEMINI_MODEL,
    labelEn: 'Ultra-Low Latency • Default (gemini-3.5-flash-lite)',
    labelJa: '超低遅延・標準 (gemini-3.5-flash-lite)',
    thinkingLevel: 'minimal',
  },
  {
    id: BALANCED_GEMINI_MODEL,
    labelEn: 'Deep Musicality (gemini-3.8-flash)',
    labelJa: '高精度アレンジ (gemini-3.8-flash)',
    thinkingLevel: 'low',
  },
];

export function getSavedApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveApiKey(rawKey: string): string {
  const cleaned = sanitizePastedKey(rawKey);
  try {
    localStorage.setItem(API_KEY_STORAGE_KEY, cleaned);
    sessionStorage.removeItem(SKIP_SESSION_KEY);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  return cleaned;
}

export function clearApiKey(): void {
  try {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function getSavedModel(): string {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE_KEY)?.trim();
    return saved || DEFAULT_GEMINI_MODEL;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function saveModel(modelId: string): void {
  const cleaned = modelId.trim() || DEFAULT_GEMINI_MODEL;
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, cleaned);
  } catch {
    // Ignore
  }
}

export function getThinkingLevelForModel(modelId: string): 'minimal' | 'low' {
  if (modelId.toLowerCase().includes('lite')) {
    return 'minimal';
  }
  return 'low';
}

export function hasSkippedOnboardingThisSession(): boolean {
  try {
    return sessionStorage.getItem(SKIP_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingSkippedThisSession(): void {
  try {
    sessionStorage.setItem(SKIP_SESSION_KEY, '1');
  } catch {
    // Ignore
  }
}

export function sanitizePastedKey(raw: string): string {
  return raw
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .replace(/\s+/g, '');
}

export function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 10) return '••••••';
  return `${key.slice(0, 4)}•••${key.slice(-4)}`;
}

export type KeyFormatCheck =
  | { state: 'empty' }
  | { state: 'url' }
  | { state: 'warn' }
  | { state: 'valid' };

export function validateApiKeyFormat(raw: string): KeyFormatCheck {
  const cleaned = sanitizePastedKey(raw);
  if (!cleaned) return { state: 'empty' };
  if (/^https?:\/\//i.test(cleaned)) return { state: 'url' };
  if (cleaned.length < 20) return { state: 'warn' };
  return { state: 'valid' };
}
