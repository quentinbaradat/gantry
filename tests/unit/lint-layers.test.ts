// The layer rule (scripts/eslint-layers.mjs) as ESLint applies it to src/ files.
import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';

const eslint = new ESLint();
const errors = async (file: string, code: string) => {
  const [result] = await eslint.lintText(code, { filePath: file });
  return result!.messages.filter((m) => m.ruleId === 'layers/imports').map((m) => m.message);
};

describe('layer imports (PLAN.md §4.1)', () => {
  it('lets core import only core', async () => {
    expect(await errors('src/core/a.ts', "export { x } from './b';\n")).toEqual([]);
    expect(await errors('src/core/a.ts', "export { $ } from '../render/dom';\n")).toHaveLength(1);
    expect(await errors('src/core/a.ts', "export { readFileSync } from 'node:fs';\n")).toHaveLength(1);
    expect(await errors('src/core/a.ts', "export { x } from '../legacy/scope.js';\n")).toHaveLength(1);
  });

  it('lets render import core but not editor', async () => {
    expect(await errors('src/render/a.ts', "export { iso } from '../core/dates';\n")).toEqual([]);
    expect(await errors('src/render/a.ts', "export { x } from '../editor/b';\n")).toHaveLength(1);
  });

  it('keeps the editor out of everything but the app', async () => {
    expect(await errors('src/app/a.ts', "export { createEditor } from '../editor/editor';\n")).toEqual([]);
    expect(await errors('src/io/a.ts', "export { createEditor } from '../editor/editor';\n")).toHaveLength(1);
    expect(await errors('src/viewer/a.ts', "export { x } from '../editor/b';\n")).toHaveLength(1);
  });

  it('keeps io out of the viewer (the read-only assembly)', async () => {
    expect(await errors('src/io/a.ts', "export { toast } from '../viewer/ui';\n")).toEqual([]);
    expect(await errors('src/viewer/a.ts', "export { exportCSV } from '../io/csv';\n")).toHaveLength(1);
  });

  it('knows no legacy layer any more', async () => {
    expect(await errors('src/app/a.ts', "export { boot } from '../legacy/scope.js';\n")).toHaveLength(1);
  });
});
