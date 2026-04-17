/**
 * Vitest configuration for apps/api.
 *
 * Key settings:
 * - fast-check global numRuns: 100 configured in setupFiles (design doc testing strategy)
 * - 80% coverage threshold across all metrics
 * - Node environment (no DOM needed for API tests)
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Use Node.js environment — no browser globals needed for API tests
    environment: 'node',

    // Glob patterns for test files
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],

    // Global test setup file — configures fast-check numRuns: 100 and env vars
    setupFiles: ['./src/test/setup.ts'],

    // Coverage configuration — enforces 80% threshold (Req 11.6)
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      // Files to include in coverage measurement
      include: ['src/**/*.ts'],
      // Exclude test files, generated code, and entry points from coverage
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.spec.ts',
        'src/test/**',
        'src/generated/**',
        'src/index.ts',
      ],
      // 80% threshold across all coverage metrics (Req 11.6)
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },

    // Timeout for individual tests (ms) — generous for async DB/Redis tests
    testTimeout: 10000,

    // Show verbose output for easier debugging
    reporter: 'verbose',
  },
});
