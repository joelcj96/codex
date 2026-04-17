'use client';

/**
 * ThemeToggle — dark / light mode toggle button.
 *
 * Persists the user's preference to localStorage under the key `theme`
 * and applies it by adding/removing the `dark` class on <html>.
 *
 * On first render it reads the stored preference (or falls back to the
 * OS-level `prefers-color-scheme` media query).
 *
 * Requirement 10.3: The Platform SHALL support dark mode and light mode,
 * persisting the user's preference in local storage.
 */

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── Constants ────────────────────────────────────────────────────────────────

/** localStorage key used to persist the theme preference */
const STORAGE_KEY = 'theme';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Read the persisted theme from localStorage.
 * Falls back to the OS preference if nothing is stored.
 * Returns 'dark' or 'light'.
 */
function getInitialTheme(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'dark'; // SSR guard

  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'dark' || stored === 'light') return stored;

  // Fall back to OS preference
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

/**
 * Apply the theme by toggling the `dark` class on <html>.
 * Tailwind's `darkMode: 'class'` strategy reads this class.
 */
function applyTheme(theme: 'dark' | 'light'): void {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

// ─── Component ────────────────────────────────────────────────────────────────

interface ThemeToggleProps {
  /** Additional Tailwind classes for positioning */
  className?: string;
}

/**
 * ThemeToggle renders a small icon button that switches between dark and light
 * mode. The icon animates between a moon (dark) and a sun (light) using
 * Framer Motion's AnimatePresence.
 */
export default function ThemeToggle({ className = '' }: ThemeToggleProps) {
  // Initialize to 'dark' on the server; corrected on the client in useEffect
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // ── Hydration: read stored preference on mount ─────────────────────────────
  useEffect(() => {
    const initial = getInitialTheme();
    setTheme(initial);
    applyTheme(initial);
  }, []);

  // ── Toggle handler ─────────────────────────────────────────────────────────

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    // Persist to localStorage so the preference survives page reloads
    localStorage.setItem(STORAGE_KEY, next);
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <button
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`
        relative flex h-9 w-9 items-center justify-center rounded-full
        border border-white/10 bg-white/5 backdrop-blur-sm
        transition-colors duration-200
        hover:border-[#00f5ff]/40 hover:bg-white/10
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00f5ff]
        ${className}
      `}
    >
      {/* AnimatePresence swaps the icon with a fade+scale animation */}
      <AnimatePresence mode="wait" initial={false}>
        {theme === 'dark' ? (
          /* Moon icon — shown in dark mode */
          <motion.span
            key="moon"
            initial={{ opacity: 0, scale: 0.6, rotate: -30 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.6, rotate: 30 }}
            transition={{ duration: 0.2 }}
            className="text-[#00f5ff] text-base leading-none select-none"
            aria-hidden="true"
          >
            🌙
          </motion.span>
        ) : (
          /* Sun icon — shown in light mode */
          <motion.span
            key="sun"
            initial={{ opacity: 0, scale: 0.6, rotate: 30 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.6, rotate: -30 }}
            transition={{ duration: 0.2 }}
            className="text-amber-400 text-base leading-none select-none"
            aria-hidden="true"
          >
            ☀️
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
