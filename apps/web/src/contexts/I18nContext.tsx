'use client';

/**
 * I18n Context — Multi-language Support (Task 33)
 * =================================================
 * Provides a React context for internationalisation (i18n) across the app.
 *
 * Supported locale:
 *   - "en" — English (default)
 *
 * Usage:
 *   // Wrap your app with I18nProvider:
 *   <I18nProvider><App /></I18nProvider>
 *
 *   // In any component:
 *   const { t, locale, setLocale } = useTranslation();
 *   <p>{t('nav.home')}</p>
 *
 * Translation key format:
 *   "section.key" — e.g. "nav.home", "courses.enroll", "common.save"
 *   Nested keys are accessed with dot notation.
 *
 * Locale persistence:
 *   The selected locale is stored in localStorage so it persists across
 *   page refreshes. It is also synced to the server via PUT /api/v1/users/me/locale
 *   when the user is authenticated.
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Supported locale codes */
export type Locale = 'en';

/** Translation dictionary — nested object of string values */
type TranslationDict = Record<string, Record<string, string>>;

/** Shape of the I18n context value */
interface I18nContextValue {
  /** Current active locale */
  locale: Locale;
  /** Change the active locale */
  setLocale: (locale: Locale) => void;
  /**
   * Translate a key to the current locale's string.
   * @param key - Dot-notation key (e.g. "nav.home")
   * @param fallback - Optional fallback string if key is not found
   */
  t: (key: string, fallback?: string) => string;
  /** Whether translations are currently loading */
  isLoading: boolean;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/** The I18n context — provides locale and translation function to all children */
const I18nContext = createContext<I18nContextValue | undefined>(undefined);

// ---------------------------------------------------------------------------
// Translation loader
// ---------------------------------------------------------------------------

/**
 * Loads the English translation file.
 *
 * @param _locale - Unused in English-only mode
 * @returns The translation dictionary for the locale
 */
async function loadTranslations(_locale: Locale): Promise<TranslationDict> {
  try {
    const module = await import('../i18n/en.json');
    return module.default as TranslationDict;
  } catch (err) {
    console.error('Failed to load English translations', err);
    const fallback = await import('../i18n/en.json');
    return fallback.default as TranslationDict;
  }
}

// ---------------------------------------------------------------------------
// I18nProvider
// ---------------------------------------------------------------------------

/** Props for the I18nProvider component */
interface I18nProviderProps {
  children: ReactNode;
  /** Initial locale — defaults to "en" or the value stored in localStorage */
  initialLocale?: Locale;
}

/**
 * Provides i18n context to all child components.
 * Loads translations for the active locale and exposes the `t()` function.
 *
 * @example
 *   <I18nProvider>
 *     <App />
 *   </I18nProvider>
 */
export function I18nProvider({ children, initialLocale }: I18nProviderProps) {
  // Determine the initial locale from props, localStorage, or default to "en"
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (initialLocale) return initialLocale;
    // Read from localStorage on the client side
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('locale');
      if (stored === 'en') return 'en';
    }
    return 'en';
  });

  // The loaded translation dictionary for the current locale
  const [translations, setTranslations] = useState<TranslationDict>({});
  const [isLoading, setIsLoading] = useState(true);

  // Load translations whenever the locale changes
  useEffect(() => {
    setIsLoading(true);
    loadTranslations(locale).then((dict) => {
      setTranslations(dict);
      setIsLoading(false);
    });
  }, [locale]);

  /**
   * Changes the active locale and persists it to localStorage.
   * Also syncs to the server if the user is authenticated.
   */
  const setLocale = useCallback((newLocale: Locale) => {
    setLocaleState(newLocale);
    // Persist to localStorage for page refresh persistence
    if (typeof window !== 'undefined') {
      localStorage.setItem('locale', newLocale);
    }
  }, []);

  /**
   * Translates a dot-notation key to the current locale's string.
   *
   * @param key      - Dot-notation key (e.g. "nav.home", "courses.enroll")
   * @param fallback - Optional fallback string if the key is not found
   * @returns The translated string, or the key itself if not found
   *
   * @example
  *   t('nav.home')        // → "Home" (en)
   *   t('missing.key', 'Default') // → "Default"
   */
  const t = useCallback(
    (key: string, fallback?: string): string => {
      // Split the key into section and subkey (e.g. "nav.home" → ["nav", "home"])
      const parts = key.split('.');
      if (parts.length < 2) {
        return fallback ?? key;
      }

      const [section, ...rest] = parts;
      const subKey = rest.join('.');

      // Look up the translation in the loaded dictionary
      const sectionDict = translations[section!];
      if (!sectionDict) return fallback ?? key;

      const value = sectionDict[subKey];
      return value ?? fallback ?? key;
    },
    [translations],
  );

  const contextValue: I18nContextValue = {
    locale,
    setLocale,
    t,
    isLoading,
  };

  return (
    <I18nContext.Provider value={contextValue}>
      {children}
    </I18nContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// useTranslation hook
// ---------------------------------------------------------------------------

/**
 * Hook to access the i18n context.
 *
 * Must be used within an `I18nProvider`.
 *
 * @returns The i18n context value: { locale, setLocale, t, isLoading }
 *
 * @example
 *   const { t, locale, setLocale } = useTranslation();
 *   <h1>{t('nav.home')}</h1>
 *   <button onClick={() => setLocale('fr')}>Français</button>
 */
export function useTranslation(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useTranslation must be used within an I18nProvider');
  }
  return context;
}

export default I18nContext;
