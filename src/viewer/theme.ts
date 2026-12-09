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

/** 'rgb(1, 2, 3)', 'rgba(…)' or 'color(srgb 0.1 0.2 0.3)' to '#010203'; null for anything else. */
export function cssColorToHex(v: string): string | null {
  let m = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  let rgb: number[] | null = m ? [+m[1]!, +m[2]!, +m[3]!] : null;
  if (!rgb) {
    m = v.match(/^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)/);
    if (m) rgb = [+m[1]! * 255, +m[2]! * 255, +m[3]! * 255];
  }
  if (!rgb || rgb.some((x) => !Number.isFinite(x))) return null;
  return (
    '#' +
    rgb
      .map((x) =>
        Math.round(Math.min(255, Math.max(0, x)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** Reads the colours the instance's CSS variables resolve to (one style pass for all of them). */
export function resolveColors(c: Ctx): void {
  let probe = c.host.querySelector<HTMLElement>('#themeProbe');
  if (!probe) {
    probe = document.createElement('div');
    probe.id = 'themeProbe';
    probe.hidden = true;
    probe.innerHTML = THEME_KEYS.map((k) => `<i style="color:var(--${k})"></i>`).join('');
    c.host.appendChild(probe);
  }
  const out = { ...c.S.colors } as ThemeColors;
  THEME_KEYS.forEach((k, i) => {
    const hex = cssColorToHex(getComputedStyle(probe.children[i]!).color);
    if (hex) out[k] = hex;
  });
  c.S.colors = out;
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
