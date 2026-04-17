// Root ESLint configuration shared across all workspaces.
// Each workspace can extend or override these rules in its own .eslintrc.
/** @type {import('eslint').Linter.Config} */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    // Disables ESLint rules that conflict with Prettier formatting
    'prettier',
  ],
  rules: {
    // Enforce explicit return types on functions for clarity
    '@typescript-eslint/explicit-function-return-type': 'warn',
    // Disallow unused variables (prefix with _ to intentionally ignore)
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    // Disallow the `any` type — use `unknown` instead
    '@typescript-eslint/no-explicit-any': 'warn',
    // Require await in async functions
    '@typescript-eslint/require-await': 'warn',
    // Consistent type imports for better tree-shaking
    '@typescript-eslint/consistent-type-imports': 'error',
  },
  env: {
    node: true,
    es2022: true,
  },
  ignorePatterns: ['dist/', 'node_modules/', '.next/', 'coverage/'],
};
