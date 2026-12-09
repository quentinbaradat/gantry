// The user guides' shortcut tables are generated from the in-app help (helpRows in
// src/i18n/*-edit.ts), so that the two cannot drift: this test fails when a guide's table
// differs from the help, and `npm run docs:shortcuts` (vitest -u) writes it.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { enEdit } from '../../src/i18n/en-edit';
import { frEdit } from '../../src/i18n/fr-edit';

const ROOT = join(import.meta.dirname, '..', '..');

/** The help's rows as a Markdown table: {Ctrl+Z} becomes <kbd>Ctrl</kbd>+<kbd>Z</kbd>. */
function table(rows: readonly (readonly [string, string])[], head: [string, string]): string {
  const cell = (s: string) =>
    s.replace(/\|/g, '\\|').replace(/\{([^}]+)\}/g, (_m, k: string) =>
      k
        .split('+')
        .map((x) => `<kbd>${x}</kbd>`)
        .join('+'),
    );
  return [
    `| ${head[0]} | ${head[1]} |`,
    '| --- | --- |',
    ...rows.map(([k, d]) => `| ${cell(k)} | ${cell(d)} |`),
  ].join('\n');
}

/** The guide with its generated block replaced (Prettier leaves the block alone). */
function withTable(text: string, t: string): string {
  return text.replace(
    /(<!-- shortcuts:start[^>]*-->\n)[\s\S]*?(<!-- shortcuts:end -->)/,
    (_m, a: string, b: string) =>
      `${a}<!-- prettier-ignore-start -->\n${t}\n<!-- prettier-ignore-end -->\n${b}`,
  );
}

describe('user guide shortcut tables', () => {
  for (const [file, rows, head] of [
    ['docs/guide.md', enEdit.helpRows, ['Keys or gesture', 'Action']],
    ['docs/guide.fr.md', frEdit.helpRows, ['Touches ou geste', 'Action']],
  ] as const) {
    it(`${file} lists the help's shortcuts`, async () => {
      const text = readFileSync(join(ROOT, file), 'utf8');
      expect(text).toMatch(/<!-- shortcuts:start/);
      await expect(withTable(text, table(rows, [...head]))).toMatchFileSnapshot(join(ROOT, file));
    });
  }
});
