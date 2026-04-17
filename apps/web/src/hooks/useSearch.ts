'use client';

/**
 * useSearch — debounced search hook with filter state management.
 *
 * Manages:
 * - A text search query, debounced by 400ms to avoid excessive API calls (Req 3.2)
 * - Filter state: category, difficulty, minCertPrice, maxCertPrice, language
 * - Current page number for pagination (Req 3.5)
 *
 * Returns the debounced query + filters so callers can wire them to
 * GET /api/v1/courses without triggering a fetch on every keystroke.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.5
 */

import { useState, useEffect, useRef, useCallback } from 'react';
type Difficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

// ─── Types ────────────────────────────────────────────────────────────────────

/** Filter parameters supported by the search API (Req 3.3) */
export interface SearchFilters {
  /** Category free-text filter */
  category: string;
  /** Difficulty level — empty string means "any" */
  difficulty: Difficulty | '';
  /** Minimum certificate price in USD (null = no lower bound) */
  minCertPrice: number | null;
  /** Maximum certificate price in USD (null = no upper bound) */
  maxCertPrice: number | null;
  /** Language code filter (e.g. "en") — empty string means "any" */
  language: string;
}

/** Default filter state — no filters applied */
const DEFAULT_FILTERS: SearchFilters = {
  category: '',
  difficulty: '',
  minCertPrice: null,
  maxCertPrice: null,
  language: '',
};

/** Value returned by the useSearch hook */
export interface UseSearchReturn {
  /** Raw query string (bound to the input element) */
  query: string;
  /** Debounced query — use this for API calls */
  debouncedQuery: string;
  /** Current filter state */
  filters: SearchFilters;
  /** Current page number (1-indexed) */
  page: number;
  /** Update the raw query (triggers debounce timer) */
  setQuery: (q: string) => void;
  /** Update a single filter field */
  setFilter: <K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) => void;
  /** Reset all filters to defaults */
  resetFilters: () => void;
  /** Navigate to a specific page */
  setPage: (p: number) => void;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * useSearch manages search query + filter state for the course discovery page.
 *
 * The search query is debounced by 400ms so the API is only called after the
 * user stops typing, not on every keystroke (Req 3.2).
 *
 * @param debounceMs — debounce delay in milliseconds (default: 400)
 *
 * @example
 * const { query, debouncedQuery, filters, setQuery, setFilter } = useSearch();
 * // Bind `query` to the input value, use `debouncedQuery` for API calls
 */
export function useSearch(debounceMs = 400): UseSearchReturn {
  // Raw query — bound directly to the search input
  const [query, setQueryRaw] = useState('');

  // Debounced query — only updates after the user stops typing
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Active filter state
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);

  // Current page (reset to 1 whenever query or filters change)
  const [page, setPage] = useState(1);

  // Ref to hold the debounce timer so we can clear it on each keystroke
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Debounce the query ─────────────────────────────────────────────────────

  useEffect(() => {
    // Clear any pending timer from the previous keystroke
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    // Schedule the debounced update
    debounceTimer.current = setTimeout(() => {
      setDebouncedQuery(query);
      // Reset to page 1 whenever the search query changes
      setPage(1);
    }, debounceMs);

    // Cleanup: cancel the timer if the component unmounts or query changes again
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [query, debounceMs]);

  // ── Handlers ───────────────────────────────────────────────────────────────

  /** Update the raw query string (debounce timer resets on each call) */
  const setQuery = useCallback((q: string) => {
    setQueryRaw(q);
  }, []);

  /**
   * Update a single filter field.
   * Resets to page 1 so the user sees results from the beginning.
   */
  const setFilter = useCallback(
    <K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
      setPage(1);
    },
    []
  );

  /** Reset all filters to their default (empty) state */
  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  }, []);

  return {
    query,
    debouncedQuery,
    filters,
    page,
    setQuery,
    setFilter,
    resetFilters,
    setPage,
  };
}
