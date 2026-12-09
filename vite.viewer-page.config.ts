// Builds dist/gantt-viewer.html: the standalone read-only page (src/app/viewer.html), one
// self-contained file like dist/gantt.html, minified like dist/gantt-viewer.js (it is
// served by wikis and documentation sites). Run after the main build (which empties dist/).
import { defineConfig } from 'vite';
import { define, licenseLine } from './scripts/vite/version.ts';
import { fileURLToPath } from 'node:url';
import { singleFile } from './scripts/vite/single-file.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  define,
  root: path('./src'),
  base: './',
  publicDir: false,
  plugins: [singleFile('gantt-viewer.html', licenseLine('gantt-viewer.html'))],
  optimizeDeps: { noDiscovery: true, include: [] },
  build: {
    outDir: path('./dist'),
    emptyOutDir: false,
    target: 'esnext',
    minify: true,
    cssMinify: true,
    modulePreload: false,
    reportCompressedSize: false,
    rollupOptions: { input: path('./src/app/viewer.html') },
  },
});
