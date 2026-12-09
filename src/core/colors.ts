/** Colours are '#rrggbb' strings. */

export const HEX = /^#[0-9a-fA-F]{6}$/;

/** The colour if it is a valid '#rrggbb', otherwise the fallback. */
export const safeColor = (c: string | null | undefined, fb = '#64748B'): string =>
  HEX.test(c || '') ? (c as string) : fb;

/** [r, g, b] of a '#rrggbb' colour. */
export const hex2 = (c: string): [number, number, number] => [
  parseInt(c.slice(1, 3), 16),
  parseInt(c.slice(3, 5), 16),
  parseInt(c.slice(5, 7), 16),
];

const hex = (v: number): string => v.toString(16).padStart(2, '0');

/** Linear mix of two colours: t = 0 gives a, t = 1 gives b. */
export const mix = (a: string, b: string, t: number): string => {
  const A = hex2(a),
    B = hex2(b);
  return '#' + A.map((v, i) => hex(Math.round(v + (B[i]! - v) * t))).join('');
};

/** Dark or white text, whichever reads better on the colour. */
export const contrastText = (c: string): string => {
  const [r, g, b] = hex2(c);
  return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? '#1f2733' : '#ffffff';
};

/** Default task and marker colours, in order of use. */
export const PALETTE: readonly string[] = [
  '#4F6BC8',
  '#3E93B8',
  '#2E9E8F',
  '#62A063',
  '#B3A23A',
  '#D2933A',
  '#CF7148',
  '#C75F7E',
  '#8A6BBF',
  '#667489',
];
