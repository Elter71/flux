/**
 * Minimal i18n: two typed dictionaries, a persisted language store and a
 * `useT()` hook. English is the default; Polish is optional.
 *
 * Keys are dot paths into the `en` dictionary, e.g. `t('toolbar.start')`,
 * and are type-checked, so a typo or a missing translation fails the build.
 */
import { create } from 'zustand';
import { en, type Messages } from './en';
import { pl } from './pl';

export type Lang = 'en' | 'pl';
export const LANGUAGES: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'pl', label: 'Polski' },
];

const DICTIONARIES: Record<Lang, Messages> = { en, pl };
const STORAGE_KEY = 'flux-plc:lang';

/** All dot-separated paths that end at a string, e.g. "toolbar.start". */
type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
export type MessageKey = Paths<Messages>;
export type TFunction = (key: MessageKey, params?: Record<string, string | number>) => string;

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'pl') return saved;
  } catch {
    /* storage unavailable – fall back to the default */
  }
  return 'en';
}

interface LangStore {
  lang: Lang;
  setLang: (lang: Lang) => void;
}

export const useLangStore = create<LangStore>((set) => ({
  lang: readLang(),
  setLang: (lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = lang;
    set({ lang });
  },
}));

/** Translate a key in a given language (usable outside React). */
export function translate(lang: Lang, key: MessageKey, params?: Record<string, string | number>): string {
  let node: unknown = DICTIONARIES[lang];
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  let text = typeof node === 'string' ? node : key;
  if (params) for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v));
  return text;
}

/** React hook returning `t()` bound to the current language. */
export function useT(): TFunction {
  const lang = useLangStore((s) => s.lang);
  return (key, params) => translate(lang, key, params);
}
