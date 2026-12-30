'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { demoMode } from '../demo';
import { isLanguage, languageCookie, languages, translate, type Language } from './messages';

// The company demo opens in Japanese; the personal site keeps English as its default.
export const defaultLanguage: Language = demoMode ? 'ja' : 'en';

const LanguageContext = createContext({ language: defaultLanguage as Language, setLanguage: (_language: Language) => {}, t: (message: string, ...values: (string | number | null | undefined)[]) => translate(defaultLanguage, message, ...values) });

const remember = (language: Language) => { document.cookie = `${languageCookie}=${language}; path=/; max-age=31536000; samesite=lax`; };

export function LanguageProvider({ initial = defaultLanguage, children }: { initial?: Language; children: React.ReactNode }) {
  const [language, updateLanguage] = useState<Language>(initial);
  useEffect(() => {
    try { const saved = localStorage.getItem('weave-language'); if (isLanguage(saved)) { updateLanguage(saved); remember(saved); } } catch { /* Storage can be disabled; switching still works in memory. */ }
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const setLanguage = useCallback((next: Language) => {
    updateLanguage(next); remember(next);
    try { localStorage.setItem('weave-language', next); } catch { /* Keep the in-memory preference. */ }
  }, []);
  const t = useCallback((message: string, ...values: (string | number | null | undefined)[]) => translate(language, message, ...values), [language]);
  return <LanguageContext.Provider value={{ language, setLanguage, t }}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);

const names: Record<Language, { short: string; label: string }> = {
  en: { short: 'EN', label: 'English' },
  'zh-CN': { short: '中文', label: '中文' },
  ja: { short: '日本語', label: '日本語' },
};

export function LanguageSwitcher() {
  const { language, setLanguage, t } = useLanguage();
  return <div role="group" aria-label={t('界面语言')} className="inline-flex h-9 md:h-8 shrink-0 items-center rounded-md border border-input bg-background p-0.5 text-sm">
    {languages.map(option => <button key={option} type="button" lang={option} aria-pressed={language === option} aria-label={names[option].label}
      className={`h-full whitespace-nowrap rounded px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${language === option ? 'bg-accent font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
      onClick={() => setLanguage(option)}>{names[option].short}</button>)}
  </div>;
}
