/**
 * The instance's theme: light or dark, chosen by the `theme` option ('auto' follows the
 * system setting, prefers-color-scheme), and the colours it resolves to once the host
 * page's tokens (--gantt-*, docs/THEMING.md) are applied. Markup that needs colour values
 * rather than CSS variables (exports, the today line, bar shades) reads c.S.colors.
 */
import { THEME_KEYS, type ThemeColors } from '../render/view';
import type { Ctx } from './context';
import { renderAll } from './draw';

export type ThemeMode = 'auto' | 'light' | 'dark';
export const isThemeMode = (v: unknown): v is ThemeMode => v === 'auto' || v === 'light' || v === 'dark';

const darkQuery = () =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

/** 'rgb(1, 2, 3)', 'rgba(…)' or 'color(srgb 0.1 0.2 0.3 / 0.5)' to [r, g, b, alpha]; null for anything else. */
export function cssColorToRgba(v: string): [number, number, number, number] | null {
  let m = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?/);
  let c: number[] | null = m ? [+m[1]!, +m[2]!, +m[3]!, m[4] == null ? 1 : +m[4]] : null;
  if (!c) {
    m = v.match(/^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.e-]+))?/);
    if (m) c = [+m[1]! * 255, +m[2]! * 255, +m[3]! * 255, m[4] == null ? 1 : +m[4]];
  }
  if (!c || c.some((x) => !Number.isFinite(x))) return null;
  return c as [number, number, number, number];
}

const hex = (c: number[]) =>
  '#' +
  c
    .slice(0, 3)
    .map((x) =>
      Math.round(Math.min(255, Math.max(0, x)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** A CSS colour as '#rrggbb', a translucent one laid over `under` (a host page token may be translucent). */
export function cssColorToHex(v: string, under: number[] = [255, 255, 255]): string | null {
  const c = cssColorToRgba(v);
  if (!c) return null;
  const a = Math.min(1, Math.max(0, c[3]));
  return hex([0, 1, 2].map((i) => c[i]! * a + under[i]! * (1 - a)));
}

/** Reads the colours the instance's CSS variables resolve to (one style pass for all of them). */
export function resolveColors(c: Ctx): void {
  let probe = c.host.querySelector<HTMLElement>('#themeProbe');
  if (!probe) {
    probe = document.createElement('div');
    probe.id = 'themeProbe';
    probe.hidden = true;
    // styles set through the CSSOM, not style attributes (a Content-Security-Policy may forbid those)
    for (const k of THEME_KEYS) {
      const i = document.createElement('i');
      i.style.color = `var(--${k})`;
      probe.appendChild(i);
    }
    c.host.appendChild(probe);
  }
  // the contrast guard's corrections of the last pass go first: the page's tokens are read again
  for (const k of GUARDED) c.host.style.removeProperty(k.token);
  const out = { ...c.S.colors } as ThemeColors;
  const read = (i: number) => getComputedStyle(probe.children[i]!).color;
  // the surface first: the other colours are laid over it when translucent
  const bg = cssColorToRgba(read(THEME_KEYS.indexOf('bg')));
  const under = bg ? [0, 1, 2].map((i) => bg[i]! * bg[3] + 255 * (1 - bg[3])) : [255, 255, 255];
  THEME_KEYS.forEach((k, i) => {
    const h = cssColorToHex(read(i), under);
    if (h) out[k] = h;
  });
  guardContrast(c, out);
  c.S.colors = out;
}

/**
 * The host page's tokens may give text too little contrast (a site palette mapped onto them:
 * a light primary colour as the accent, a pale secondary text). A page that asks for it with
 * the token --gantt-min-contrast (a ratio: 4.5 is WCAG AA for normal text; the MkDocs glue
 * sets it) gets the muted text and the accent (also used as text) taken toward the main text
 * colour until they reach that ratio on the backgrounds they are shown on. Only a token the
 * page set is corrected (the built-in themes pass as they are), and a page that sets its
 * colours without asking keeps them exactly.
 */
const GUARDED: { key: 'tx3' | 'acc'; token: string; on: (keyof ThemeColors)[] }[] = [
  { key: 'tx3', token: '--gantt-muted', on: ['bg', 'bg2', 'rowg'] },
  { key: 'acc', token: '--gantt-accent', on: ['bg'] },
];
const lum = (h: string) => {
  const v = [1, 3, 5]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
};
export const contrast = (a: string, b: string): number => {
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const mix = (a: string, b: string, t: number) =>
  hex([1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t));

function guardContrast(c: Ctx, out: ThemeColors): void {
  const cs = getComputedStyle(c.host);
  const min = Math.min(7, parseFloat(cs.getPropertyValue('--gantt-min-contrast')));
  if (!(min > 1)) return;
  for (const g of GUARDED) {
    if (!cs.getPropertyValue(g.token).trim()) continue; // not set by the page
    const worst = () => Math.min(...g.on.map((k) => contrast(out[g.key], out[k])));
    if (worst() >= min) continue;
    const from = out[g.key];
    for (let t = 0.1; t <= 1.001 && worst() < min; t += 0.1) out[g.key] = mix(from, out.tx, t);
    c.host.style.setProperty(g.token, out[g.key]);
  }
}

/** Light or dark, without redrawing (the caller renders). */
export function applyTheme(c: Ctx, dark: boolean): void {
  c.S.dark = dark;
  c.host.dataset.theme = dark ? 'dark' : 'light';
  resolveColors(c);
}

/**
 * Sets the theme mode and redraws. 'auto' follows the system setting, now and when it
 * changes. Calling it again with the same mode re-reads the colours (after the host page
 * changed its tokens).
 */
export function setThemeMode(c: Ctx, mode: ThemeMode): void {
  c.themeMode = mode;
  applyTheme(c, mode === 'auto' ? !!darkQuery()?.matches : mode === 'dark');
  renderAll(c);
  c.hooks.viewChanged?.();
}

/** Follows the system setting while the mode is 'auto'. */
export function installTheme(c: Ctx, mode: ThemeMode): void {
  c.themeMode = mode;
  applyTheme(c, mode === 'auto' ? !!darkQuery()?.matches : mode === 'dark');
  const q = darkQuery();
  if (q)
    c.life.listen(q, 'change', () => {
      if (c.themeMode === 'auto') setThemeMode(c, 'auto');
    });
}

/** The theme button: the opposite of what is shown, as an explicit choice (hooks.themeChosen). */
export function toggleTheme(c: Ctx): void {
  setThemeMode(c, c.S.dark ? 'light' : 'dark');
  c.hooks.themeChosen?.();
}
