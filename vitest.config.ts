// Unit tests: Node, no DOM. The browser suite is Playwright (playwright.config.ts).
import { defineConfig } from 'vitest/config';
import { define } from './scripts/vite/version.ts';

export default defineConfig({
  define,
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
