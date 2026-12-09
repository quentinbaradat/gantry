// Builds dist/gantt-viewer.js: the read-only viewer as one classic script (window.GanttViewer),
// minified. Run after the main build (which empties dist/). See docs/ARCHITECTURE.md
// ("Build output") for why this one is minified and dist/gantt.html is not.
import { defineConfig } from 'vite';
import { define, licenseLine } from './scripts/vite/version.ts';
import { fileURLToPath } from 'node:url';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const minify = process.env.GANTT_VIEWER_MINIFY !== '0';

export default defineConfig({
  define,
  publicDir: false,
  build: {
    outDir: path('./dist'),
    emptyOutDir: false,
    target: 'esnext',
    minify,
    cssMinify: minify,
    reportCompressedSize: false,
    lib: {
      entry: path('./src/embed/bundle.ts'),
      name: 'GanttViewer',
      formats: ['iife'],
      fileName: () => 'gantt-viewer.js',
    },
    rollupOptions: { output: { postBanner: `/*! ${licenseLine('gantt-viewer.js')} */` } },
  },
});
