/**
 * Global test setup for apps/web.
 *
 * Runs before each test file to:
 * - Import jest-dom matchers (toBeInTheDocument, etc.)
 * - Configure fast-check global settings
 * - Set up any browser environment mocks
 */
import '@testing-library/jest-dom';
import fc from 'fast-check';
import { beforeEach } from 'vitest';

// Ensure fast-check runs 100 iterations per property test
fc.configureGlobal({ numRuns: 100 });

// Mock localStorage for theme persistence tests (Req 10.3)
// jsdom provides a basic localStorage implementation, but we ensure it's clean
beforeEach(() => {
  localStorage.clear();
});
