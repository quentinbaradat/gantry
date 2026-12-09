/** String helpers with no DOM dependency. */

const HTML_ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes text for HTML element content and quoted attribute values. null/undefined give ''. */
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => HTML_ESC[c]!);

/** Search key: lower case without accents (NFD, combining marks removed). */
export const norm = (s: unknown): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** v limited to [a, b]. */
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
