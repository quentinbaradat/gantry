// Every style rule of an instance applies under its root element (.gantt), so that it
// reaches nothing of the host page: page CSS (src/viewer/styles.css, src/editor/editor.css)
// and the SVG CSS as injected (scopeCSS). The exported SVG keeps its CSS unscoped: it is a
// standalone image. See docs/THEMING.md.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SVG_CSS, SVG_CSS_VIEW, scopeCSS } from '../../src/render/svg-css';
import { EDIT_SVG_CSS } from '../../src/editor/markup';

const ROOT = join(import.meta.dirname, '..', '..');

/** The selectors of every style rule, at-rules (@media) walked into. */
function selectors(css: string): string[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  let i = 0;
  const block = (): void => {
    while (i < src.length) {
      const open = src.indexOf('{', i),
        close = src.indexOf('}', i);
      if (close !== -1 && (open === -1 || close < open)) {
        i = close + 1;
        return;
      }
      if (open === -1) return;
      const head = src.slice(i, open).trim();
      i = open + 1;
      if (head.startsWith('@media') || head.startsWith('@supports') || head.startsWith('@container')) block();
      else {
        if (head.startsWith('@')) throw new Error(`unexpected at-rule: ${head}`);
        // Selector lists split at top-level commas only
        let depth = 0,
          cur = '';
        for (const ch of head) {
          if (ch === '(') depth++;
          if (ch === ')') depth--;
          if (ch === ',' && !depth) {
            out.push(cur.trim());
            cur = '';
          } else cur += ch;
        }
        out.push(cur.trim());
        i = src.indexOf('}', i) + 1;
      }
    }
  };
  block();
  return out;
}

const onInstance = (sel: string) => /^\.gantt(?![\w-])/.test(sel);

describe('instance CSS is scoped under .gantt', () => {
  for (const f of ['src/viewer/styles.css', 'src/editor/editor.css'])
    it(f, () => {
      const sels = selectors(readFileSync(join(ROOT, f), 'utf8'));
      expect(sels.length).toBeGreaterThan(50);
      expect(sels.filter((s) => !onInstance(s))).toEqual([]);
    });

  it('SVG CSS as injected (viewer and editor parts)', () => {
    const sels = selectors(scopeCSS(SVG_CSS + SVG_CSS_VIEW + EDIT_SVG_CSS));
    expect(sels.length).toBeGreaterThan(30);
    expect(sels.filter((s) => !onInstance(s))).toEqual([]);
  });

  it('scopeCSS prefixes each selector of a list and keeps those already on the instance', () => {
    expect(scopeCSS('.a .b,.c{x:1}\n.gantt.dragging .d{y:2}.gantt .e,.f:hover{z:3}.gantt-x{w:4}')).toBe(
      '.gantt .a .b,.gantt .c{x:1}.gantt.dragging .d{y:2}.gantt .e,.gantt .f:hover{z:3}.gantt .gantt-x{w:4}',
    );
  });

  it('the guard itself sees an unscoped selector', () => {
    expect(
      selectors('.gantt .a{x:1}@media print{button,.gantt .b{y:2}}').filter((s) => !onInstance(s)),
    ).toEqual(['button']);
  });
});
