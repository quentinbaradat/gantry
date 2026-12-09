// Lint for the typed code. The legacy JavaScript (src/legacy/*.js) and the dense
// browser specs (tests/e2e) are not linted; tsc checks the specs.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import layers from './scripts/eslint-layers.mjs';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'dist-test/**',
      'reference/**',
      'gantt.html',
      'src/legacy/**/*.js',
      'tests/e2e/**',
      'tests/legacy/**',
      'tests/tools/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['**/*.{ts,mjs}'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      // noUncheckedIndexedAccess makes every index read possibly undefined; `!` is how code
      // states "this one exists" (a regex group that matched, a key just checked).
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // The single-file plugin rewrites the bundle object, which is keyed by file name.
    files: ['scripts/vite/**/*.ts'],
    rules: { '@typescript-eslint/no-dynamic-delete': 'off' },
  },
  {
    files: ['src/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { layers },
    rules: { 'layers/imports': 'error' },
  },
  {
    // core runs anywhere: besides tsc (no DOM lib in src/core/tsconfig.json), name the usual suspects.
    files: ['src/core/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'navigator', 'localStorage', 'globalThis', 'self'].map((name) => ({
          name,
          message: 'src/core has no DOM or host dependency.',
        })),
      ],
    },
  },
);
