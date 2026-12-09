import { describe, expect, it } from 'vitest';
import { clamp, esc, norm } from '../../../src/core/text';

describe('text', () => {
  it('esc() escapes the five HTML-significant characters', () => {
    expect(esc(`<a href="x" title='y'>&amp;</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;amp;&lt;/a&gt;',
    );
    expect(esc(null)).toBe('');
    expect(esc(undefined)).toBe('');
    expect(esc(0)).toBe('0');
  });

  it('norm() lower-cases and strips accents, for search', () => {
    expect(norm('Élève À Noël')).toBe('eleve a noel');
    expect(norm('ÇA')).toBe('ca');
    expect(norm(null)).toBe('');
  });

  it('clamp() limits to the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });
});
