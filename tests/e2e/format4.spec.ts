// Not a legacy section (1.2.0): file format 4 in the browser. A plan from a newer minor
// revision opens with a notice (editor and viewer: a status region that does not take the
// focus), keeps what this build does not know through edits, undo, duplication, autosave and
// save; a plan that requires an unknown feature is refused, naming it; an untitled plan and a
// marker without a label. The reporter counts these checks apart.
import { test, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checks, fresh } from './helpers';

test.skip(!!process.env.GANTT_URL, 'format 4 applies to the current build only');

const ROOT = join(import.meta.dirname, '..', '..');
const FIX = join(ROOT, 'tests', 'fixtures', 'format');
const AXE = join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');
const ORIGIN = 'http://127.0.0.1:8931';
const MINOR7 = join(FIX, 'valid', 'v4-minor-7.gantt.json');
const SAVE_STUB = `window.__writes=[];window.showSaveFilePicker=async o=>({name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})});`;

async function axe(page: Page, sel: string): Promise<string[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async (sel) => {
    const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; nodes: { target: unknown }[] }[] }> } }).axe;
    const r = await ax.run({ include: [[sel]] }, { resultTypes: ['violations'] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => JSON.stringify(n.target)).slice(0, 3).join(' ')}`);
  }, sel);
}
const saved = (page: Page) => page.evaluate(() => (window as unknown as { __writes: string[] }).__writes.at(-1) ?? '');

test('Format 4 in the editor: a newer minor revision, kept members, the notice', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  await page.locator('#search').focus();
  await page.setInputFiles('#fileInput', MINOR7);
  await page.waitForTimeout(250);
  const notice = await page.evaluate(() => {
    const n = document.querySelector('#notice')!;
    return { role: n.getAttribute('role'), text: n.querySelector('.notice-t')?.textContent, button: n.querySelector('button')?.getAttribute('aria-label'), focusInside: n.contains(document.activeElement) };
  });
  eq(notice, { role: 'status', text: 'Ce planning a été enregistré par une version plus récente de Gantry. Ce que cette version ne connaît pas est conservé, mais pas affiché.', button: 'Masquer ce message', focusInside: false }, 'a plan of format 4.7 opens with a notice: a status region, in the UI language, that does not take the focus');
  ok(await page.evaluate(() => ganttApp.project.minor === 7 && !ganttApp.isDirty()), 'the plan is open, minor 7, without unsaved changes');
  await page.screenshot({ path: test.info().outputPath('notice-editor-fr.png') });
  eq(await axe(page, '#notice'), [], 'axe: no violation in the notice');
  // the dismiss button is in the Tab order, right after the bars
  await page.locator('#notice button').focus();
  ok(await page.evaluate(() => document.activeElement?.closest('#notice') && (document.activeElement as HTMLElement).tabIndex === 0), 'its dismiss button takes the keyboard focus');

  // edits, duplication, undo and redo keep the members this build does not know
  await page.locator('#gridRows .row[data-id="a"]').click();
  await page.keyboard.press('Control+d');
  await page.waitForTimeout(100);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(80);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(80);
  const text = await page.evaluate(() => ganttApp.serialize());
  eq([text.match(/"iteration": "s1"/g)?.length, /\n {2}"minor": 7,\n/.test(text), text.includes('"capacity": 30'), text.includes('\n  "resources": [{"id": "r1", "name": "Ann"}]\n')], [2, true, true, true], 'after duplicate, undo, redo: the copy has the task\'s unknown members too; minor 7, the iteration\'s and the root\'s members are kept');
  // autosave and reload
  await page.evaluate(() => ganttApp.flushAutosave());
  await page.reload();
  await page.waitForTimeout(300);
  const again = await page.evaluate(() => ({ text: ganttApp.serialize(), notice: document.querySelector('#notice .notice-t')?.textContent ?? '' }));
  ok(again.text === text && again.notice !== '', 'the autosave keeps them; reloaded, the notice is back', again.notice);
  // save: the file is written with the editor as generator
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const file = await saved(page);
  ok(file.startsWith('{\n  "$schema": "https://raw.githubusercontent.com/quentinbaradat/gantry/main/schema/gantt-planner-4.schema.json",\n  "format": "gantt-planner",\n  "version": 4,\n  "minor": 7,\n  "generator": {"name": "Gantry", "version": "') && file.includes('"resources"'), 'saved: $schema first, minor 7, the editor as generator, the unknown members', file.slice(0, 400));
  // dismissed: the focus goes to the chart
  await page.locator('#notice button').click();
  ok(await page.evaluate(() => document.querySelector('#notice')!.textContent === '' && document.activeElement?.id === 'scroller'), 'dismissed: the notice is gone, the focus on the chart');
  await ctx.close();
});

test('Format 4: the viewer\'s notice, a refused plan, an untitled plan, a marker without a label', async ({ browser }) => {
  const { ok, eq } = checks();
  // the viewer, in English
  const vctx = await browser.newContext({ viewport: { width: 1100, height: 520 }, locale: 'en-US', timezoneId: 'Europe/Paris', colorScheme: 'light' });
  const v = await vctx.newPage();
  await v.goto(`${ORIGIN}/tests/embed/blank.html`);
  const minor7 = readFileSync(MINOR7, 'utf8');
  const requires = readFileSync(join(FIX, 'invalid-semantic', 'v4-requires-unknown.gantt.json'), 'utf8');
  await v.evaluate(async ([a, b]) => {
    document.getElementById('main')!.innerHTML = '<div class="gantt-view" id="a" data-max-height="300px"></div><div class="gantt-view" id="b"></div>';
    const ha = GanttViewer.mount(document.getElementById('a')!, { project: a });
    const hb = GanttViewer.mount(document.getElementById('b')!, { project: b });
    await Promise.all([ha.ready, hb.ready]);
  }, [minor7, requires]);
  const vn = await v.locator('#a').evaluate((el) => {
    const n = el.shadowRoot!.querySelector('#notice')!;
    return { role: n.getAttribute('role'), text: n.querySelector('.notice-t')?.textContent, focus: el.shadowRoot!.activeElement === null };
  });
  eq(vn, { role: 'status', text: 'This plan was saved by a newer version of Gantry. What this version does not know is kept, but not shown.', focus: true }, 'the viewer opens a plan of format 4.7 with the same notice, without taking the focus');
  const err = await v.locator('#b').evaluate((el) => (GanttViewer.handleOf(el)?.state ?? '') + ' ' + el.shadowRoot!.textContent);
  ok(/^error .*This plan uses features this viewer \(version \d+\.\d+\.\d+\S*\) does not know: calendar, dependency-types\. The site's viewer needs to be updated\./.test(err), 'a plan that requires unknown features is refused, naming them: the site\'s viewer needs updating', err);
  await v.locator('#a').screenshot({ path: test.info().outputPath('notice-viewer-en.png') });
  await v.locator('#b').screenshot({ path: test.info().outputPath('refused-viewer-en.png') });
  eq(await axe(v, '#a'), [], 'axe: no violation in the viewer with its notice');
  await vctx.close();

  // the editor: the refusal, an untitled plan, a marker without a label
  const { ctx, page } = await fresh(browser, { init: SAVE_STUB });
  await page.setInputFiles('#fileInput', join(FIX, 'invalid-semantic', 'v4-requires-unknown.gantt.json'));
  await page.waitForTimeout(200);
  eq(await page.textContent('#modalBody'), 'Ce planning utilise des fonctions que cette version ne connaît pas : calendar, dependency-types. Mettez Gantry à jour.', 'the editor refuses it with the same message, in French');
  await page.screenshot({ path: test.info().outputPath('refused-editor-fr.png') });
  await page.keyboard.press('Escape');
  await page.setInputFiles('#fileInput', join(FIX, 'valid', 'v4-minimal.gantt.json'));
  await page.waitForTimeout(200);
  const u = await page.evaluate(() => ({ name: ganttApp.project.name, shown: document.querySelector('#projNameText')?.textContent, title: document.title, label: ganttApp.project.markers[0]!.label, pill: document.querySelector('#hPills .pill text')?.textContent }));
  eq(u, { name: '', shown: 'Sans titre', title: 'Sans titre — Gantry', label: '', pill: '' }, 'format 4 without a name: stored "", shown "Sans titre"; a marker without a label draws none');
  await page.keyboard.press('Control+s');
  await page.waitForTimeout(150);
  const f = await saved(page);
  ok(f.includes('\n  "name": "",\n') && f.includes('"label": ""'), 'saved as "" (the file is the same in every language)');
  await ctx.close();
});

test('Format 4: gantt-validate warns about unknown members, --strict refuses them, --format keeps the generator', () => {
  const { ok, eq } = checks();
  const cli = join(ROOT, 'dist', 'gantt-validate.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'gantt-f4-'));
  const run = (...args: string[]) => {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: (r.stdout + r.stderr).replace(/\r/g, '') };
  };
  try {
    copyFileSync(join(FIX, 'valid', 'v4-unknown-members.gantt.json'), join(dir, 'members.gantt.json'));
    copyFileSync(MINOR7, join(dir, 'minor7.gantt.json'));
    let r = run('members.gantt.json');
    eq(r.code, 0, 'unknown members are warnings: exit 0');
    const warned = r.out.split('\n').filter((l) => l.startsWith('warn members.gantt.json: unknown member ')).map((l) => l.split(' ')[4]!.replace(/:$/, ''));
    eq(warned, ['calendar', 'settings.weekStart', 'fields[0].colour', 'iterations[0].goal', 'tasks[1].owenr', 'dependencies[0].lag', 'markers[0].icon', 'view.layout', 'view.columns[0].sort'], 'each named by its path; x- members are not reported');
    r = run('--strict', 'members.gantt.json');
    ok(r.code === 1 && /FAIL members\.gantt\.json: unknown member calendar/.test(r.out), '--strict: they fail the file', r.out);
    r = run('--strict', 'minor7.gantt.json');
    ok(r.code === 0 && /note minor7\.gantt\.json: saved with format 4\.7, later than this validator's 4\.0/.test(r.out) && !/warn /.test(r.out), 'a later minor revision: a note instead, also with --strict', r.out);
    // a formatter keeps the file's generator; none is added to a file without one
    const messy = readFileSync(MINOR7, 'utf8').replace('\n  "minor": 7,', '\n  "minor": 7,\n  "zz": 1,');
    writeFileSync(join(dir, 'minor7.gantt.json'), messy);
    r = run('--format', 'minor7.gantt.json');
    const out = readFileSync(join(dir, 'minor7.gantt.json'), 'utf8');
    ok(r.code === 0 && out.includes('"generator": {"name": "Gantry", "version": "9.0.0"}') && out.endsWith('  "resources": [{"id": "r1", "name": "Ann"}],\n  "zz": 1\n}\n'), '--format keeps the generator and every member, the unknown ones last, sorted', out);
    writeFileSync(join(dir, 'bare.gantt.json'), '{"format": "gantt-planner", "version": 4, "tasks": []}');
    run('--format', 'bare.gantt.json');
    ok(!readFileSync(join(dir, 'bare.gantt.json'), 'utf8').includes('generator'), '--format writes no generator in a file that has none');
    eq(run('--check', 'minor7.gantt.json', 'bare.gantt.json').code, 0, 'the formatted files are canonical');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
