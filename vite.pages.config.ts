// Builds one test page of tests/pages/ (GANTT_TEST_PAGE=<name>) into dist-test/<name>.html,
// self-contained like dist/gantt.html. Test pages are not part of the product.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { legacyScope } from './scripts/vite/legacy-scope.ts';
import { singleFile } from './scripts/vite/single-file.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const page = process.env.GANTT_TEST_PAGE ?? 'two';

export default defineConfig({
  root: path('./tests/pages'),
  base: './',
  publicDir: false,
  plugins: [legacyScope(path('./src/legacy/scope.js')), singleFile(`${page}.html`)],
  optimizeDeps: { noDiscovery: true, include: [] },
  build: {
    outDir: path('./dist-test'),
    emptyOutDir: false,
    target: 'esnext',
    minify: false,
    cssMinify: false,
    modulePreload: false,
    reportCompressedSize: false,
    rollupOptions: { input: path(`./tests/pages/${page}.html`) },
  },
});
