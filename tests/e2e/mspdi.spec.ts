// Not a legacy section (1.2.0): Microsoft Project XML (MSPDI) export and import. The export
// builder has unit tests (tests/unit/mspdi.test.ts); here, the menu, the open paths, the round
// trip, what the import carries and reports, and that importing never moves a task. The file
// tests/fixtures/mspdi/import.xml is hand-written, modelled on files written by Microsoft
// Project (tests/fixtures/README.md).
import { test, type Browser, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checks, downloadNames, fresh, GANTT_URL, startFromSample } from './helpers';

test.skip(!!process.env.GANTT_URL, 'the 1.2.0 features apply to the current build only');

const ROOT = join(import.meta.dirname, '..', '..');
const FIX = join(ROOT, 'tests', 'fixtures');
const IMPORT = join(FIX, 'mspdi', 'import.xml');
const AXE = join(ROOT, 'node_modules', 'axe-core', 'axe.min.js');

async function axe(page: Page): Promise<string[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; nodes: { target: unknown }[] }[] }> } }).axe;
    const r = await ax.run(document, { resultTypes: ['violations'] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => JSON.stringify(n.target)).slice(0, 3).join(' ')}`);
  });
}

/** The editor in a language, on the example plan. */
async function editor(browser: Browser, locale: 'fr-FR' | 'en-US') {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(GANTT_URL);
  await page.waitForTimeout(200);
  await startFromSample(page);
  await page.waitForTimeout(100);
  return { ctx, page };
}

/** Exports through the menu; the file and its suggested name. */
async function exportXml(page: Page, path: string) {
  await page.click('#bExport');
  await page.waitForTimeout(40);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=mspdi]')]);
  await d.saveAs(path);
  return { name: d.suggestedFilename(), xml: readFileSync(path, 'utf8') };
}

/** Opens a file through the file input (what Open and a drop do), and waits for a dialog. */
async function openFile(page: Page, file: string | { name: string; buffer: Buffer }) {
  await page.setInputFiles('#fileInput', typeof file === 'string' ? file : { ...file, mimeType: 'application/xml' });
  await page.waitForFunction(() => (document.querySelector('#modalBack') as HTMLElement).style.display === 'flex');
}
const dialog = (page: Page) =>
  page.evaluate(() => ({
    title: document.querySelector('#modalTitle')!.textContent,
    items: [...document.querySelectorAll('#modalBody li')].map((li) => li.textContent),
    text: (document.querySelector('#modalBody') as HTMLElement).innerText,
    elements: [...document.querySelectorAll('#modalBody *')].map((e) => e.tagName.toLowerCase()),
  }));
const closeDialog = async (page: Page) => {
  await page.click('#modalFoot button');
  await page.waitForTimeout(60);
};

/** A plan without its ids: rows by index, parents and links as row indexes, fields by name. */
const shape = (page: Page) =>
  page.evaluate(() => {
    const p = JSON.parse(ganttApp.serialize());
    const at = new Map<string, number>(p.tasks.map((t: { id: string }, i: number) => [t.id, i]));
    const fname = new Map<string, string>((p.fields ?? []).map((f: { id: string; name: string }) => [f.id, f.name]));
    const kids = new Set(p.tasks.map((t: { parent: string | null }) => t.parent));
    return {
      name: p.name,
      settings: { workingDays: !!p.settings?.workingDays, progress: p.settings?.progress !== false, effort: p.settings?.effort ?? 'none' },
      fields: (p.fields ?? []).map((f: { name: string; type: string }) => [f.name, f.type === 'list' ? 'text' : f.type]),
      tasks: p.tasks.map((t: Record<string, any>) => ({
        name: t.name,
        // a task with subtasks comes back as a group
        kind: kids.has(t.id) ? 'group' : (t.kind ?? 'task'),
        parent: t.parent == null ? null : at.get(t.parent),
        owner: t.owner ?? '',
        start: t.start ?? null,
        end: t.end ?? null,
        // not exported when progress is not followed
        progress: p.settings?.progress === false ? 0 : (t.progress ?? 0),
        effort: t.effort ?? null,
        notes: t.notes ?? '',
        custom: Object.fromEntries(Object.entries(t.custom ?? {}).map(([k, v]) => [fname.get(k), v])),
      })),
      links: (p.dependencies ?? []).map((d: { from: string; to: string }) => [at.get(d.from), at.get(d.to)]).sort((a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1]),
    };
  });
const dates = (page: Page) => page.evaluate(() => ganttApp.project.tasks.map((t) => [t.name, t.start, t.end]));
/** Links the plan shows in red (none after an import). */
const violated = (page: Page) =>
  page.evaluate(() => {
    const P = ganttApp.project,
      by = new Map(P.tasks.map((t) => [t.id, t]));
    const dow = (n: number) => (((n + 3) % 7) + 7) % 7; // 0 = Monday (day 0 is 1970-01-01, a Thursday)
    return P.deps.filter((d) => {
      const a = by.get(d.from)!,
        b = by.get(d.to)!;
      if (a.end == null || b.start == null) return false;
      let e = a.kind === 'milestone' || b.kind === 'milestone' ? a.end : a.end + 1;
      if (P.settings.workingDays && b.kind !== 'milestone') while (dow(e) >= 5) e++;
      return b.start < e;
    }).length;
  });

test('Export: the menu entry, the file, its name (FR and EN)', async ({ browser }) => {
  const { ok, eq } = checks();
  for (const locale of ['fr-FR', 'en-US'] as const) {
    const { ctx, page } = await editor(browser, locale);
    await page.click('#bExport');
    await page.waitForTimeout(40);
    const items = await page.evaluate(() => [...document.querySelectorAll('.menu [role=menuitem]')].map((b) => [(b as HTMLElement).dataset.a, b.textContent]));
    eq(items.map((i) => i[0]), ['png', 'xlsx', 'csv', 'mspdi', 'print'], `${locale}: the entry comes after CSV, before Print`);
    eq(items[3][1], 'Microsoft Project (XML)', `${locale}: its label`);
    await page.keyboard.press('Escape');
    const plan = await page.evaluate(() => ganttApp.project.name);
    const { name, xml } = await exportXml(page, test.info().outputPath(`export-${locale}.xml`));
    ok(downloadNames(plan + '.xml').includes(name), `${locale}: the file is named after the plan`, name);
    ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project xmlns="http://schemas.microsoft.com/project">'), `${locale}: an MSPDI document`, xml.slice(0, 120));
    ok(xml.includes(`<Name>${plan}</Name>`), `${locale}: the project's name`);
    const toast = await page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).pop());
    eq(toast, locale === 'fr-FR' ? 'Fichier Microsoft Project exporté' : 'Microsoft Project file exported', `${locale}: the toast`);
    eq(await page.evaluate(() => ganttApp.isDirty()), false, `${locale}: exporting changes nothing`);
    await ctx.close();
  }
});

test('Round trip: export then import gives the same plan back', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  const plans: [string, string | null][] = [
    ['example', null],
    ['agile (points, fields, iterations)', join(FIX, 'format', 'v3-to-v4', 'agile.gantt.json')],
    ['working days', join(FIX, 'format', 'v3-to-v4', 'working-days.gantt.json')],
  ];
  // effort in person-days, number and text fields, working days, a task with subtasks
  const days = {
    format: 'gantt-planner', version: 4, name: 'Effort <days> & co', start: '2027-01-04',
    settings: { workingDays: true, effort: 'days' },
    fields: [{ id: 'f1', name: 'Budget', type: 'number' }, { id: 'f2', name: 'Site', type: 'text' }, { id: 'f3', name: 'Phase', type: 'list', options: ['A', 'B'] }],
    tasks: [
      { id: 'a', name: 'Parent task', kind: 'task', parent: null as string | null, start: null as string | null, end: null as string | null },
      { id: 'b', name: 'Design', parent: 'a', owner: 'Ana', start: '2027-01-04', end: '2027-01-08', progress: 30, effort: 4.5, notes: 'two\nlines', custom: { f1: 1200.5, f2: 'Lyon', f3: 'B' } },
      { id: 'c', name: 'Build', parent: 'a', owner: 'Ana, Bo', start: '2027-01-11', end: '2027-01-22', effort: 10 },
      { id: 'd', name: 'Done', kind: 'milestone', start: '2027-01-22', end: '2027-01-22' },
      { id: 'e', name: 'Someday', start: null as string | null, end: null as string | null, effort: 2 },
    ],
    dependencies: [{ from: 'b', to: 'c' }, { from: 'c', to: 'd' }],
  };
  const daysFile = test.info().outputPath('effort-days.gantt.json');
  writeFileSync(daysFile, JSON.stringify(days));
  plans.push(['effort in days, fields, a task with subtasks', daysFile]);
  for (const [label, file] of plans) {
    if (file) {
      await page.setInputFiles('#fileInput', file);
      await page.waitForTimeout(200);
    }
    const before = await shape(page);
    const { xml } = await exportXml(page, test.info().outputPath(`roundtrip-${plans.findIndex((p) => p[0] === label)}.xml`));
    await openFile(page, test.info().outputPath(`roundtrip-${plans.findIndex((p) => p[0] === label)}.xml`));
    const d = await dialog(page);
    eq(d.title, 'Fichier Microsoft Project importé', `${label}: the import report opens`);
    await closeDialog(page);
    const after = await shape(page);
    // what MSPDI does not carry: links to undated tasks (a link is kept only when the dates satisfy it)
    const undated = new Set(before.tasks.flatMap((t: { start: string | null; kind: string }, i: number) => (t.start == null && t.kind !== 'group' ? [i] : [])));
    const keep = { ...before, links: before.links.filter(([a, b]: number[]) => !undated.has(a) && !undated.has(b)) };
    eq(after, keep, `${label}: the same rows, hierarchy, dates, owners, progress, effort, notes, fields and links`);
    ok(xml.length > 0, `${label}: exported`);
    eq(await page.evaluate(() => [ganttApp.isDirty(), ganttApp.state.fileName, ganttApp.state.fileHandle]), [true, null, null], `${label}: a new plan, not saved, with no file`);
    eq(await violated(page), 0, `${label}: no link in red`);
  }
  await ctx.close();
});

test('Import: what is carried, what is not, and the report', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await editor(browser, 'en-US');
  await openFile(page, IMPORT);
  const d = await dialog(page);
  eq(d.title, 'Microsoft Project file imported', 'the report title');
  ok(d.text.startsWith('Imported: 7 tasks, 2 groups, 4 milestones, 6 links, 2 owners, 2 custom columns. Work became effort in person-days.'), 'the counts', d.text);
  eq(d.items, [
    '1 link of another type than finish-to-start',
    '1 link with a lead (negative lag)',
    '1 link on a summary task',
    '1 link on a task without dates',
    '1 link that the dates do not satisfy (importing never moves a task)',
    '1 link that would close a loop',
    '1 link to a task that is not in the file, or in another project',
    '1 link lag ignored (the links are kept)',
    '1 calendar exception (holidays, time off): durations may differ from the source',
    '1 date constraint: the dates are kept, the constraints are not',
    '1 milestone with a duration, placed on its start day',
    '1 custom field other than Text and Number fields (flags, dates, costs, durations…)',
    '1 note in rich text, imported as plain text',
    'Never imported: costs, baselines, deadlines, task calendars and resource details.',
  ], 'what was not imported, and why');
  ok(d.text.includes('Save writes a .gantt.json file'), 'it says the plan is not saved yet');
  eq([...new Set(d.elements)].sort(), ['div', 'li', 'p', 'ul'], 'the report has only its own markup');
  await closeDialog(page);

  const s = await shape(page);
  eq(s.name, 'Office move', 'named after the project title');
  eq(s.settings, { workingDays: true, progress: true, effort: 'days' }, 'Monday to Friday from the calendar; effort in days from the work');
  eq(s.fields, [['Building', 'text'], ['Cost centre', 'number']], 'the custom fields that have values, by alias');
  eq(s.tasks.map((t: Record<string, unknown>) => [t.name, t.kind, t.parent, t.start, t.end]), [
    ['Preparation', 'group', null, null, null],
    ['Survey', 'task', 0, '2027-03-01', '2027-03-05'],
    ['Plan', 'task', 0, '2027-03-08', '2027-03-12'],
    ['Approval', 'milestone', 0, '2027-03-12', '2027-03-12'],
    ['Move', 'group', null, null, null],
    ['Pack', 'task', 4, '2027-03-15', '2027-03-16'],
    ['Transport', 'task', 4, '2027-03-17', '2027-03-17'],
    ['Unpack <b>boxes</b> & check', 'task', 4, '2027-03-17', '2027-03-19'],
    ['Go-live', 'milestone', 4, '2027-03-22', '2027-03-22'],
    ['Review', 'task', null, '2027-03-18', '2027-03-19'],
    ['Ideas', 'task', null, null, null],
    ['Keys handed over', 'milestone', null, '2027-03-26', '2027-03-26'],
    ['Old lease ends', 'milestone', null, '2027-03-26', '2027-03-26'],
  ], 'rows in file order without the project summary and the null row; the hierarchy from outline levels; a finish at midnight or at 8:00 ends the day before; a milestone on its start day');
  const survey = s.tasks[1];
  eq([survey.owner, survey.progress, survey.effort, survey.notes, survey.custom], ['Ana Silva, Bruno <Costa>', 60, 5, 'Check the north wing first.\nThen the archive room.', { Building: 'North', 'Cost centre': 12.5 }], 'owners, progress, work, RTF notes as text, custom values');
  eq([s.tasks[2].owner, s.tasks[2].effort, s.tasks[2].notes], ['Ana Silva', 7.5, 'Floor plans\nfrom the landlord'], 'work in days (60 h / 480 min a day)');
  eq(s.tasks[5].owner, '', 'an assignment to no resource gives no owner');
  eq(s.links, [[1, 2], [2, 3], [3, 5], [5, 7], [7, 8], [12, 11]], 'the finish-to-start links that the dates satisfy');
  eq(await violated(page), 0, 'no link in red');
  const row = await page.evaluate(() => {
    const r = [...document.querySelectorAll('#gridRows .row')].find((x) => x.textContent!.includes('Unpack'))!;
    return { text: r.textContent, bold: r.querySelectorAll('b').length };
  });
  ok(row.text!.includes('Unpack <b>boxes</b> & check') && row.bold === 0, 'imported text is shown as text, never as markup', row);
  eq(await page.evaluate(() => [ganttApp.isDirty(), ganttApp.state.fileName]), [true, null], 'a new plan, not saved');
  await ctx.close();
});

test('Import never moves a task: on load, and at the next edits with auto-push on', async ({ browser }) => {
  const { eq } = checks();
  const { ctx, page } = await fresh(browser);
  const text = readFileSync(IMPORT, 'utf8');
  const read = await page.evaluate((t) => ganttApp.readMSPDI(t).doc as { tasks: { name: string; start: string | null; end: string | null }[] }, text);
  await openFile(page, IMPORT);
  await closeDialog(page);
  const iso = (n: number | null) => (n == null ? null : new Date(n * 864e5).toISOString().slice(0, 10));
  const groups = new Set(['Preparation', 'Move']);
  const loaded = (await dates(page)).filter(([n]) => !groups.has(n as string)).map(([n, s, e]) => [n, iso(s as number), iso(e as number)]);
  const leaf = (t: { start: string | null; end: string | null }) => [t.start, t.end];
  eq(loaded, read.tasks.filter((t) => !groups.has(t.name)).map((t) => [t.name, ...leaf(t)]), 'the loaded dates are the file’s');
  eq(await page.evaluate(() => ganttApp.project.settings.autoPush), true, 'auto-push is on');
  const before = await dates(page);
  // edits that push from every predecessor: its duration typed again, unchanged
  const preds = await page.evaluate(() => [...new Set(ganttApp.project.deps.map((d) => d.from))].filter((id) => ganttApp.project.tasks.find((t) => t.id === id)!.kind === 'task'));
  eq(preds.length, 4, 'four tasks are predecessors');
  for (const id of preds) {
    const c = await page.evaluate((i) => { const r = document.querySelector(`#gridRows .row[data-id="${i}"] [data-f="dur"]`)!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, v: (document.querySelector(`#gridRows .row[data-id="${i}"] [data-f="dur"]`) as HTMLElement).innerText.trim() }; }, id);
    await page.mouse.dblclick(c.x, c.y);
    await page.waitForTimeout(40);
    await page.keyboard.press('Control+a');
    await page.keyboard.type(c.v.replace(/\D/g, ''));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(40);
  }
  eq(await dates(page), before, 'no task moved after its predecessors were edited');
  eq(await violated(page), 0, 'still no link in red');
  await ctx.close();
});

test('Import refuses what is not a Microsoft Project file; JSON still opens', async ({ browser }) => {
  const { eq } = checks();
  const { ctx, page } = await editor(browser, 'en-US');
  const name = await page.evaluate(() => ganttApp.project.name);
  const cases: [string, string, string][] = [
    ['a DOCTYPE', '<?xml version="1.0"?><!DOCTYPE Project [<!ENTITY x "xx">]><Project xmlns="http://schemas.microsoft.com/project"><Name>&x;</Name></Project>', 'This XML file declares a DOCTYPE, which Microsoft Project files never do: it is not opened.'],
    ['another XML document', '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>', 'This XML file is not a Microsoft Project file (MSPDI XML).'],
    ['a Project element in another namespace', '<Project xmlns="http://example.com/project"><Name>x</Name></Project>', 'This XML file is not a Microsoft Project file (MSPDI XML).'],
    ['XML that is not well-formed', '<Project xmlns="http://schemas.microsoft.com/project"><Name>x</Project>', 'This file is not well-formed XML.'],
  ];
  for (const [label, xml, msg] of cases) {
    await openFile(page, { name: 'plan.xml', buffer: Buffer.from(xml) });
    const d = await dialog(page);
    eq([d.title, d.text.trim()], ['Could not open this file', msg], `${label}: refused, with a clear message`);
    await closeDialog(page);
    eq(await page.evaluate(() => ganttApp.project.name), name, `${label}: the open plan stays`);
  }
  // recognised by content, not extension: an MSPDI file named .json opens as one
  await openFile(page, { name: 'plan.json', buffer: readFileSync(IMPORT) });
  eq((await dialog(page)).title, 'Microsoft Project file imported', 'an MSPDI file is recognised by its content');
  await closeDialog(page);
  const acc = await page.getAttribute('#fileInput', 'accept');
  eq(acc, '.json,.xml,application/json,application/xml,text/xml', 'the file picker offers .xml files');
  await ctx.close();
});

test('Import report: keyboard, focus and axe (FR and EN)', async ({ browser }) => {
  const { ok, eq } = checks();
  for (const locale of ['fr-FR', 'en-US'] as const) {
    const { ctx, page } = await editor(browser, locale);
    await openFile(page, IMPORT);
    const active = () => page.evaluate(() => [document.activeElement!.tagName, document.activeElement!.closest('#modal') != null]);
    eq(await active(), ['BUTTON', true], `${locale}: the focus is on the dialog's button`);
    await page.keyboard.press('Tab');
    eq((await active())[1], true, `${locale}: Tab stays in the dialog`);
    eq(await page.evaluate(() => [document.querySelector('#modal')!.getAttribute('role'), document.querySelector('#modal')!.getAttribute('aria-modal'), document.querySelector('#modal')!.getAttribute('aria-labelledby')]), ['dialog', 'true', 'modalTitle'], `${locale}: a modal dialog named by its title`);
    const v = await axe(page);
    eq(v, [], `${locale}: axe finds nothing with the report open`);
    if (locale === 'fr-FR') {
      const d = await dialog(page);
      ok(d.text.startsWith('Importé : 7 tâches, 2 groupes, 4 jalons, 6 liens, 2 responsables, 2 colonnes personnalisées.'), 'FR: the counts', d.text);
      ok(d.items.includes('1 lien d’un autre type que fin-début'), 'FR: the reasons', d.items);
    }
    await page.screenshot({ path: test.info().outputPath(`report-${locale}.png`) });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(60);
    eq(await page.evaluate(() => (document.querySelector('#modalBack') as HTMLElement).style.display), 'none', `${locale}: Escape closes it`);
    await page.screenshot({ path: test.info().outputPath(`imported-${locale}.png`) });
    await ctx.close();
  }
});
