import { describe, expect, it } from 'vitest';
import { HEX, PALETTE, contrastText, hex2, mix, safeColor } from '../../../src/core/colors';

describe('colours', () => {
  it('safeColor() keeps a valid #rrggbb and replaces anything else', () => {
    expect(safeColor('#A1b2C3')).toBe('#A1b2C3');
    for (const bad of ['#abc', 'red', '#12345g', ' #123456', '#1234567', '', null, undefined])
      expect(safeColor(bad)).toBe('#64748B');
    expect(safeColor('nope', '#000000')).toBe('#000000');
  });

  it('hex2() splits a colour into channels', () => {
    expect(hex2('#ff8000')).toEqual([255, 128, 0]);
  });

  it('mix() interpolates each channel', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#102030', '#102030', 0.3)).toBe('#102030');
  });

  it('contrastText() picks dark text on light colours and white on dark ones', () => {
    expect(contrastText('#ffffff')).toBe('#1f2733');
    expect(contrastText('#000000')).toBe('#ffffff');
    expect(PALETTE.map(contrastText)).toEqual(PALETTE.map(() => '#ffffff'));
  });

  it('the palette has 10 valid, distinct colours', () => {
    expect(PALETTE).toHaveLength(10);
    expect(new Set(PALETTE).size).toBe(10);
    for (const c of PALETTE) expect(HEX.test(c)).toBe(true);
  });
});
