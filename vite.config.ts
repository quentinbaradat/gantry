// Builds dist/gantt.html: one self-contained page (inline CSS and JS, no request),
// and dist/gantt.schema.json: the JSON Schema of the current file format, copied from
// schema/gantt-planner-4.schema.json (schema/ holds one schema per format version, the only copy).
// `npm run dev` serves the same page from src/ with reloads on change.
import { defineConfig } from 'vite';
import { define, licenseLine } from './scripts/vite/version.ts';
import { fileURLToPath } from 'node:url';
import { singleFile } from './scripts/vite/single-file.ts';
import { shipFile } from './scripts/vite/ship-file.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  define,
  root: path('./src'),
  base: './',
  publicDir: false,
  plugins: [
    singleFile('gantt.html', licenseLine('gantt.html')),
    shipFile(path('./schema/gantt-planner-4.schema.json'), 'gantt.schema.json'),
  ],
  server: { open: '/app/index.html' },
  // No dependencies to pre-bundle.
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
