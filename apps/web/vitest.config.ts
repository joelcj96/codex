/**
 * Vitest configuration for apps/web.
 *
 * Key settings:
 * - jsdom environment for React component testing
 * - fast-check global numRuns: 100 configured in setupFiles (design doc testing strategy)
 * - 80% coverage threshold
 * - React plugin for JSX transform
 */
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  // Resolve the @/* path alias to match tsconfig.json
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },

  test: {
    // jsdom simulates a browser environment for React component tests
    environment: 'jsdom',

    // Glob patterns for test files
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'src/**/*.spec.ts', 'src/**/*.spec.tsx'],

    // Global setup — imports jest-dom matchers and configures fast-check numRuns: 100
    setupFiles: ['./src/test/setup.ts'],

    // Make Vitest globals (describe, it, expect) available without imports
    globals: true,

    // Coverage configuration — enforces 80% threshold (Req 11.6)
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.test.tsx',
        'src/**/*.spec.ts',
        'src/**/*.spec.tsx',
        'src/test/**',
        'src/app/layout.tsx',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },

    testTimeout: 10000,
    reporters: ['verbose'],
  },
});
