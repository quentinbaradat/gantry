/** Text measurement for SVG labels, with a shared 2D canvas context. */

export const FONT = "-apple-system,'Segoe UI',Inter,Roboto,sans-serif";

let ctx: CanvasRenderingContext2D | null = null;

/** Width in CSS pixels of the text drawn in the given CSS font. */
export function textW(s: string, font = `11px ${FONT}`): number {
  ctx ??= document.createElement('canvas').getContext('2d')!;
  ctx.font = font;
  return ctx.measureText(s).width;
}

/** The text, cut and ended with '…' if needed so that it fits in max pixels. */
export function fitText(text: unknown, max: number, font?: string): string {
  const s = String(text);
  if (textW(s, font) <= max) return s;
  let a = 0,
    b = s.length;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (textW(s.slice(0, m) + '…', font) <= max) a = m;
    else b = m - 1;
  }
  return s.slice(0, a) + '…';
}
