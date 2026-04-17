/**
 * ESLint configuration for apps/api.
 * Extends the root config with project-specific TypeScript settings.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('eslint').Linter.Config} */
export default {
  extends: ['../../.eslintrc.js'],
  parserOptions: {
    // Enable type-aware linting rules (requires tsconfig)
    project: './tsconfig.json',
    tsconfigRootDir: __dirname,
  },
  rules: {
    // Enforce explicit return types on all API functions for clarity
    '@typescript-eslint/explicit-function-return-type': 'error',
    // Disallow floating promises — all async operations must be awaited or handled
    '@typescript-eslint/no-floating-promises': 'error',
  },
};
