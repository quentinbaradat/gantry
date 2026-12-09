// Builds dist/gantt-validate.mjs: the plan validator for documentation repositories
// (src/cli), one ES module for Node 22+, no dependency. Run after the main build.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  publicDir: false,
  build: {
    outDir: path('./dist'),
    emptyOutDir: false,
    target: 'node22',
    ssr: path('./src/cli/run.ts'),
    minify: false,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        entryFileNames: 'gantt-validate.mjs',
        banner:
          '#!/usr/bin/env node\n// gantt-validate: checks .gantt.json plan files. Usage: node gantt-validate.mjs --help',
      },
    },
  },
});
