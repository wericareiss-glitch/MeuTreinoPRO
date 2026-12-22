/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { safeStorage } from './storage';
import type { Language, LanguagePreference, Translations } from './i18nLocales/types';

export type { Language, LanguagePreference, Translations };

export const LANGUAGE_PREF_STORAGE_KEY = 'meutreino_language_pref';

const NESTED_TRANSLATION_SECTIONS = new Set<string>([
  'muscles',
  'splits',
  'common',
  'nav',
  'theme',
  'home',
  'calendar',
  'analytics',
  'volume',
  'workout',
  'active',
  'profile',
  'auth',
  'sync',
  'biometric',
  'notifications',
  'modals',
]);

const EMPTY_MONTHS = Array.from({ length: 12 }, () => '');
const EMPTY_WEEKDAYS = Array.from({ length: 7 }, () => '');

function createSafeSectionProxy(section: string): Record<string, unknown> {
  const paletteProxy = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (typeof prop === 'symbol') return undefined;
        return { label: '', subtitle: '' };
      },
    }
  );

  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (typeof prop === 'symbol') return undefined;
        if (section === 'calendar' && prop === 'months') return EMPTY_MONTHS;
        if ((section === 'calendar' || section === 'notifications') && prop === 'weekdaysShort') {
          return EMPTY_WEEKDAYS;
        }
        if (section === 'theme' && prop === 'palettes') return paletteProxy;
        return '';
      },
    }
  );
}

const FALLBACK_TRANSLATIONS: Translations = new Proxy(
  {},
  {
    get: (_target, prop) => {
      if (typeof prop === 'symbol') return undefined;
      if (NESTED_TRANSLATION_SECTIONS.has(prop)) {
        return createSafeSectionProxy(prop);
      }
      return '';
    },
  }
) as Translations;

// All 3 language dictionaries (PT, EN, ES) are loaded strictly on demand as separate chunks.
const loadedTranslations: Partial<Record<Language, Translations>> = {};
const pendingLoads: Partial<Record<Language, Promise<Translations>>> = {};

function getAnyLoadedTranslations(): Translations | null {
  return loadedTranslations.pt || loadedTranslations.en || loadedTranslations.es || null;
}

export function isLanguageLoaded(lang: Language): boolean {
  return Boolean(loadedTranslations[lang]);
}

export function getLoadedLanguages(): Language[] {
  return (Object.keys(loadedTranslations) as Language[]).filter((k) => Boolean(loadedTranslations[k]));
}

export function _resetLoadedLanguagesForTesting(): void {
  delete loadedTranslations.pt;
  delete loadedTranslations.en;
  delete loadedTranslations.es;
  delete pendingLoads.pt;
  delete pendingLoads.en;
  delete pendingLoads.es;
}

export function ensureLanguageLoaded(lang: Language): Promise<Translations> {
  const cached = loadedTranslations[lang];
  if (cached) return Promise.resolve(cached);
  const existing = pendingLoads[lang];
  if (existing) return existing;

  const loader =
    lang === 'en'
      ? import('./i18nLocales/en').then((m) => m.enTranslations)
      : lang === 'es'
      ? import('./i18nLocales/es').then((m) => m.esTranslations)
      : import('./i18nLocales/pt').then((m) => m.ptTranslations);

  const tracked = loader
    .then((dict) => {
      loadedTranslations[lang] = dict;
      return dict;
    })
    .catch(() => getAnyLoadedTranslations() || FALLBACK_TRANSLATIONS)
    .finally(() => {
      delete pendingLoads[lang];
    });

  pendingLoads[lang] = tracked;
  return tracked;
}

export function getDateLocale(language: Language): string {
  if (language === 'en') return 'en-US';
  if (language === 'es') return 'es-ES';
  return 'pt-BR';
}

export function detectSystemLanguage(): Language {
  if (typeof navigator === 'undefined') return 'pt';
  const navLangs = navigator.languages || [navigator.language || ''];
  for (const l of navLangs) {
    const lower = (l || '').toLowerCase();
    if (lower.startsWith('pt')) return 'pt';
    if (lower.startsWith('es')) return 'es';
    if (lower.startsWith('en')) return 'en';
  }
  const single = (navigator.language || '').toLowerCase();
  if (single.startsWith('es')) return 'es';
  if (single.startsWith('en')) return 'en';
  return 'pt';
}

export function getStoredLanguagePreference(): LanguagePreference {
  try {
    const stored = safeStorage.get<string | null>(LANGUAGE_PREF_STORAGE_KEY, null);
    if (stored === 'pt' || stored === 'en' || stored === 'es' || stored === 'auto') {
      return stored;
    }
  } catch {
    // Fallback to auto
  }
  return 'auto';
}

export function resolveLanguage(pref: LanguagePreference): Language {
  return pref === 'auto' ? detectSystemLanguage() : pref;
}

export function getCurrentLanguage(): Language {
  return resolveLanguage(getStoredLanguagePreference());
}

export function getTranslations(lang?: Language): Translations {
  const resolved = lang || getCurrentLanguage();
  return loadedTranslations[resolved] || getAnyLoadedTranslations() || FALLBACK_TRANSLATIONS;
}

export function pickLang(lang: Language, pt: string, en: string, es: string): string {
  if (lang === 'en') return en;
  if (lang === 'es') return es;
  return pt;
}

interface I18nContextType {
  language: Language;
  languagePreference: LanguagePreference;
  dateLocale: string;
  setLanguage: (lang: Language) => void;
  setLanguagePreference: (pref: LanguagePreference) => void;
  isAutoDetect: boolean;
  setIsAutoDetect: (auto: boolean) => void;
  isLoadingLanguage: boolean;
  t: Translations;
  tr: (pt: string, en: string, es: string) => string;
}

const I18nContext = createContext<I18nContextType | null>(null);

export const I18nProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [languagePreference, setLanguagePreferenceState] = useState<LanguagePreference>(() =>
    getStoredLanguagePreference()
  );
  const [systemLanguage, setSystemLanguage] = useState<Language>(() => detectSystemLanguage());
  const [, setLocaleLoadTick] = useState(0);
  const [isLoadingLanguage, setIsLoadingLanguage] = useState<boolean>(() => {
    const initialLang = resolveLanguage(getStoredLanguagePreference());
    return !loadedTranslations[initialLang];
  });

  const language: Language = languagePreference === 'auto' ? systemLanguage : languagePreference;
  const isAutoDetect = languagePreference === 'auto';
  const dateLocale = getDateLocale(language);

  const lastReadyDictionaryRef = useRef<Translations | null>(
    loadedTranslations[language] || getAnyLoadedTranslations()
  );

  if (loadedTranslations[language]) {
    lastReadyDictionaryRef.current = loadedTranslations[language]!;
  }

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language === 'pt' ? 'pt-BR' : language;
    }
    if (!loadedTranslations[language]) {
      let active = true;
      setIsLoadingLanguage(true);
      ensureLanguageLoaded(language).then((dict) => {
        if (active) {
          lastReadyDictionaryRef.current = dict;
          setIsLoadingLanguage(false);
          setLocaleLoadTick((prev) => prev + 1);
        }
      });
      return () => {
        active = false;
      };
    }
    setIsLoadingLanguage(false);
  }, [language]);

  useEffect(() => {
    const handleLanguageChange = () => {
      setSystemLanguage(detectSystemLanguage());
    };
    const handleHydrated = () => {
      setLanguagePreferenceState(getStoredLanguagePreference());
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('languagechange', handleLanguageChange);
      window.addEventListener('meutreino:idb-hydrated', handleHydrated);
      return () => {
        window.removeEventListener('languagechange', handleLanguageChange);
        window.removeEventListener('meutreino:idb-hydrated', handleHydrated);
      };
    }
  }, []);

  const setLanguagePreference = useCallback((pref: LanguagePreference) => {
    setLanguagePreferenceState(pref);
    safeStorage.set(LANGUAGE_PREF_STORAGE_KEY, pref);
  }, []);

  const setLanguage = useCallback(
    (newLang: Language) => {
      setLanguagePreference(newLang);
    },
    [setLanguagePreference]
  );

  const setIsAutoDetect = useCallback(
    (auto: boolean) => {
      if (auto) {
        setLanguagePreference('auto');
      } else {
        setLanguagePreference(language);
      }
    },
    [language, setLanguagePreference]
  );

  const tr = useCallback(
    (pt: string, en: string, es: string) => pickLang(language, pt, en, es),
    [language]
  );

  const activeDictionary =
    loadedTranslations[language] ||
    lastReadyDictionaryRef.current ||
    getAnyLoadedTranslations() ||
    FALLBACK_TRANSLATIONS;

  const contextValue = useMemo<I18nContextType>(
    () => ({
      language,
      languagePreference,
      dateLocale,
      setLanguage,
      setLanguagePreference,
      isAutoDetect,
      setIsAutoDetect,
      isLoadingLanguage,
      t: activeDictionary,
      tr,
    }),
    [
      language,
      languagePreference,
      dateLocale,
      setLanguage,
      setLanguagePreference,
      isAutoDetect,
      setIsAutoDetect,
      isLoadingLanguage,
      activeDictionary,
      tr,
    ]
  );

  return (
    <I18nContext.Provider value={contextValue}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    const fallbackLang: Language = 'pt';
    return {
      language: fallbackLang,
      languagePreference: 'auto' as LanguagePreference,
      dateLocale: getDateLocale(fallbackLang),
      setLanguage: () => {},
      setLanguagePreference: () => {},
      isAutoDetect: true,
      setIsAutoDetect: () => {},
      isLoadingLanguage: false,
      t: getTranslations(fallbackLang),
      tr: (pt: string, _en: string, _es: string) => pt,
    };
  }
  return ctx;
}
