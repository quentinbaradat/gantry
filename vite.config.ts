// Builds dist/gantt.html: one self-contained page (inline CSS and JS, no request),
// and dist/gantt.schema.json: the JSON Schema of the file format.
// `npm run dev` serves the same page from src/ with reloads on change.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { legacyScope } from './scripts/vite/legacy-scope.ts';
import { singleFile } from './scripts/vite/single-file.ts';
import { shipFile } from './scripts/vite/ship-file.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: path('./src'),
  base: './',
  publicDir: false,
  plugins: [
    legacyScope(path('./src/legacy/scope.js')),
    singleFile('gantt.html'),
    shipFile(path('./src/core/gantt.schema.json'), 'gantt.schema.json'),
  ],
  server: { open: '/app/index.html' },
  // No dependencies to pre-bundle (and the scan would read scope.js before its includes are expanded).
  optimizeDeps: { noDiscovery: true, include: [] },
  build: {
    outDir: path('./dist'),
    emptyOutDir: true,
    // No syntax lowering: the code ships as written, as the original file did.
    target: 'esnext',
    // Not minified: see docs/ARCHITECTURE.md ("Build output").
    minify: false,
    cssMinify: false,
    modulePreload: false,
    reportCompressedSize: false,
    rollupOptions: { input: path('./src/app/index.html') },
  },
});
