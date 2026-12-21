import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Lang } from '@pb/core';
import { commonEn, commonJa } from './common';
import { editorEn, editorJa } from './editor';
import { guideEn, guideJa } from './guide';
import { roomEn, roomJa } from './room';
import { savedEn, savedJa } from './saved';
import { tutorialEn, tutorialJa } from './tutorial';

// One dictionary per area (common / editor / guide / room / saved / tutorial) so areas can be edited independently.
// Each area's Japanese dictionary must have exactly the English keys (checked by the types).
const en = { ...commonEn, ...editorEn, ...guideEn, ...roomEn, ...savedEn, ...tutorialEn };
const ja: Record<keyof typeof en, string> = { ...commonJa, ...editorJa, ...guideJa, ...roomJa, ...savedJa, ...tutorialJa };

export type MessageKey = keyof typeof en;
export type Vars = Record<string, string | number>;
export type TFn = (key: MessageKey, vars?: Vars) => string;

const DICTS: Record<Lang, Record<MessageKey, string>> = { en, ja };
const STORAGE_KEY = 'pb.lang';

export function translate(lang: Lang, key: MessageKey, vars?: Vars): string {
  let s: string = DICTS[lang][key] ?? en[key] ?? key;
  if (vars) {
    // "{n|member|members}" picks a word by the number in `n` (English plurals; Japanese has none).
    s = s.replace(/\{(\w+)\|([^|}]*)\|([^}]*)\}/g, (m, k: string, one: string, other: string) => (k in vars ? plural(Number(vars[k]), one, other) : m));
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  }
  return s;
}

/** The singular word for exactly one, the plural otherwise. */
export function plural(n: number, one: string, other: string): string {
  return n === 1 ? one : other;
}

/** Translate an API error code, falling back to a generic message with the code. */
export function translateError(lang: Lang, code: string): string {
  const key = `err.${code}` as MessageKey;
  return key in en ? translate(lang, key) : translate(lang, 'err.unknown', { code });
}

function initialLang(): Lang {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s === 'en' || s === 'ja') return s;
  } catch {
    /* storage unavailable */
  }
  return typeof navigator !== 'undefined' && navigator.language.startsWith('ja') ? 'ja' : 'en';
}

interface I18nCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: TFn;
}

const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const l = initialLang();
    if (typeof document !== 'undefined') document.documentElement.lang = l;
    return l;
  });
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = l;
  }, []);
  const t = useCallback<TFn>((key, vars) => translate(lang, key, vars), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('I18nProvider missing');
  return c;
}

export const useT = (): TFn => useI18n().t;
export const useLang = (): Lang => useI18n().lang;
