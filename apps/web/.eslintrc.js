/**
 * ESLint configuration for apps/web.
 * Extends the root config and adds Next.js-specific rules.
 */
/** @type {import('eslint').Linter.Config} */
module.exports = {
  extends: [
    // Root monorepo config
    '../../.eslintrc.js',
    // Next.js recommended rules (includes React hooks, accessibility)
    'next/core-web-vitals',
  ],
  rules: {
    // Next.js App Router uses async server components — allow async without await
    '@typescript-eslint/require-await': 'off',
    // React 18 doesn't require React in scope for JSX
    'react/react-in-jsx-scope': 'off',
  },
};
