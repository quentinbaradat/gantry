// Vite plugin: expands the `//#include <file>` lines of src/legacy/scope.js into one
// module, so that the legacy section files keep sharing a single scope inside the
// bundle. Each include line is replaced by the file's content, verbatim.
//
// It also returns a line-level source map, so that stack traces and the browser's
// debugger in `npm run dev` point at the section files, not at the expanded module.
// Syntax errors reported by the bundler use line numbers of the expanded module.
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

const INCLUDE = /^\/\/#include[ \t]+(\S+)[ \t]*$/;
const key = (p: string) => {
  const s = resolve(p).replace(/\\/g, '/');
  return process.platform === 'win32' ? s.toLowerCase() : s;
};

export function legacyScope(entry: string): Plugin {
  const entryKey = key(entry);
  return {
    name: 'gantt:legacy-scope',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0]!;
      if (key(file) !== entryKey) return null;
      const dir = dirname(file);
      const sources: string[] = [];
      const contents: string[] = [];
      const out: string[] = [];
      // one entry per output line: [source index, source line]
      const lines: [number, number][] = [];
      const add = (path: string, text: string) => {
        const i = sources.push(relative(dir, path).replace(/\\/g, '/')) - 1;
        contents.push(text);
        return i;
      };
      const entryText = readFileSync(file, 'utf8');
      const entryIndex = add(file, entryText);
      entryText.split('\n').forEach((line, n, all) => {
        if (n === all.length - 1 && line === '') return;
        const m = INCLUDE.exec(line);
        if (!m) {
          out.push(line);
          lines.push([entryIndex, n]);
          return;
        }
        const path = resolve(dir, m[1]!);
        this.addWatchFile(path);
        const text = readFileSync(path, 'utf8');
        if (text.includes('\r')) this.error(`${m[1]} contains CR characters; use LF line endings`);
        if (!text.endsWith('\n')) this.error(`${m[1]} must end with a newline`);
        const index = add(path, text);
        text
          .slice(0, -1)
          .split('\n')
          .forEach((l, k) => {
            out.push(l);
            lines.push([index, k]);
          });
      });
      return { code: out.join('\n') + '\n', map: lineMap(sources, contents, lines) };
    },
  };
}

/** Source map v3 mapping column 0 of each output line to column 0 of a source line. */
function lineMap(sources: string[], sourcesContent: string[], lines: [number, number][]) {
  let prevSrc = 0,
    prevLine = 0;
  const mappings = lines
    .map(([src, line]) => {
      const seg = vlq(0) + vlq(src - prevSrc) + vlq(line - prevLine) + vlq(0);
      prevSrc = src;
      prevLine = line;
      return seg;
    })
    .join(';');
  return { version: 3, sources, sourcesContent, names: [], mappings };
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function vlq(n: number): string {
  let v = n < 0 ? (-n << 1) | 1 : n << 1,
    s = '';
  do {
    let digit = v & 31;
    v >>>= 5;
    if (v) digit |= 32;
    s += B64[digit];
  } while (v);
  return s;
}
