'use client';

/**
 * LanguageSwitcher Component (Task 33)
 * =====================================
 * A dropdown component that allows users to switch between supported languages.
 *
 * Supported language:
 *   - English (en)
 *
 * When the user selects a language:
 *   1. The locale is updated in the I18nContext (triggers re-render with new translations)
 *   2. The locale is persisted to localStorage
 *   3. If the user is authenticated, the locale is synced to the server via
 *      PUT /api/v1/users/me/locale
 *
 * Usage:
 *   <LanguageSwitcher />
 *
 * The component reads the current locale from I18nContext and highlights
 * the active language in the dropdown.
 */

import React, { useState, useRef, useEffect } from 'react';
import { useTranslation, type Locale } from '../contexts/I18nContext';
import api from '../lib/api';

// ---------------------------------------------------------------------------
// Language configuration
// ---------------------------------------------------------------------------

/** Configuration for each supported language */
const LANGUAGES: Array<{
  code: Locale;
  label: string;
  nativeLabel: string;
  flag: string;
}> = [
  { code: 'en', label: 'English', nativeLabel: 'English', flag: '🇬🇧' },
];

// ---------------------------------------------------------------------------
// LanguageSwitcher component
// ---------------------------------------------------------------------------

/**
 * Props for the LanguageSwitcher component.
 */
interface LanguageSwitcherProps {
  /** Whether to show the language label next to the flag (default: true) */
  showLabel?: boolean;
  /** Additional CSS classes to apply to the container */
  className?: string;
}

/**
 * A dropdown language switcher that allows users to change the UI language.
 *
 * The component uses the I18nContext to read and update the current locale.
 * When authenticated, it also syncs the preference to the server.
 */
export function LanguageSwitcher({ showLabel = true, className = '' }: LanguageSwitcherProps) {
  const { locale, setLocale } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Find the current language config
  const currentLanguage = LANGUAGES.find((lang) => lang.code === locale) ?? LANGUAGES[0]!;

  /**
   * Handles language selection.
   * Updates the locale in context, persists to localStorage, and syncs to server.
   */
  const handleLanguageSelect = async (newLocale: Locale) => {
    setIsOpen(false);

    // Update the locale in context (also persists to localStorage)
    setLocale(newLocale);

    // Sync to server if the user is authenticated
    // We use a fire-and-forget approach — locale sync failure is non-critical
    try {
      await api.put('/users/me/locale', { locale: newLocale });
    } catch {
      // Silently ignore — the locale is already updated locally
      // The server will be synced on the next authenticated request
    }
  };

  // Close the dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close dropdown on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div ref={dropdownRef} className={`relative inline-block ${className}`}>
      {/* Trigger button — shows current language */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-sm font-medium"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Current language: ${currentLanguage.label}. Click to change.`}
      >
        {/* Flag emoji */}
        <span role="img" aria-hidden="true">{currentLanguage.flag}</span>
        {/* Language label (optional) */}
        {showLabel && (
          <span className="hidden sm:inline">{currentLanguage.nativeLabel}</span>
        )}
        {/* Dropdown chevron */}
        <svg
          className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown menu */}
      {isOpen && (
        <div
          role="listbox"
          aria-label="Select language"
          className="absolute right-0 mt-2 w-48 rounded-xl bg-gray-900 border border-white/10 shadow-xl z-50 overflow-hidden"
        >
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              role="option"
              aria-selected={lang.code === locale}
              onClick={() => handleLanguageSelect(lang.code)}
              className={`
                w-full flex items-center gap-3 px-4 py-3 text-sm text-left transition-colors
                ${lang.code === locale
                  ? 'bg-purple-600/30 text-purple-300 font-medium'
                  : 'text-gray-300 hover:bg-white/10'
                }
              `}
            >
              {/* Flag */}
              <span role="img" aria-hidden="true" className="text-lg">{lang.flag}</span>
              {/* Language names */}
              <div>
                <div className="font-medium">{lang.nativeLabel}</div>
                {lang.nativeLabel !== lang.label && (
                  <div className="text-xs text-gray-500">{lang.label}</div>
                )}
              </div>
              {/* Active indicator */}
              {lang.code === locale && (
                <svg
                  className="ml-auto w-4 h-4 text-purple-400"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                    clipRule="evenodd"
                  />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default LanguageSwitcher;
