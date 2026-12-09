// Builds one test page of tests/pages/ (GANTT_TEST_PAGE=<name>) into dist-test/<name>.html,
// self-contained like dist/gantt.html. Test pages are not part of the product.
import { defineConfig } from 'vite';
import { define } from './scripts/vite/version.ts';
import { fileURLToPath } from 'node:url';
import { singleFile } from './scripts/vite/single-file.ts';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const page = process.env.GANTT_TEST_PAGE ?? 'two';

export default defineConfig({
  define,
  root: path('./tests/pages'),
  base: './',
  publicDir: false,
  plugins: [singleFile(`${page}.html`)],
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
