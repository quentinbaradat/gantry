// Not a legacy section (milestone 4): the UI languages. The legacy sections run in French
// (fr-FR contexts); these checks run the editor and the read-only viewer in English, switch
// languages, and check that no French text is left in the English UI and that the file
// does not depend on the language. The reporter counts them apart from the legacy sections.
import { test, type Browser, type Page } from '@playwright/test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { editStrings } from '../../src/i18n/edit';
import { GANTT_URL, checks, downloadNames, unzip, startFromSample } from './helpers';

test.skip(!!process.env.GANTT_URL, 'language checks use the bundles built from the current sources');

const ROOT = join(import.meta.dirname, '..', '..');
const URL_RO = pathToFileURL(join(ROOT, 'dist-test', 'readonly.html')).href;
const SAVE_STUB = `window.__writes=[];window.showSaveFilePicker=async o=>({name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})});`;

async function open(browser: Browser, locale: string, url = GANTT_URL, init = SAVE_STUB) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForTimeout(250);
  if (url === GANTT_URL) await startFromSample(page);
  return { ctx, page, errors };
}

/* --- French words: words of the French tables (4 letters or more) that the English tables do not use --- */
const ARGS = [3, 2, 1, 4];
const textsOf = (o: unknown): string[] =>
  typeof o === 'function' ? textsOf((o as (...a: unknown[]) => unknown)(...ARGS))
    : Array.isArray(o) ? o.flatMap(textsOf)
      : o && typeof o === 'object' ? Object.values(o).flatMap(textsOf)
        : typeof o === 'string' ? [o] : [];
const wordsOf = (s: string) => (s.replace(/<[^>]*>/g, ' ').match(/\p{L}{4,}/gu) ?? []).map((w) => w.toLowerCase());
const tableWords = (lang: 'fr' | 'en') => {
  const t = editStrings(lang);
  const msgs = Object.values(t.messages).map((f) => f({ where: 'x', name: 'x', id: 'x', n: 1, format: 'x', version: 1, supported: 1, kind: 'x', value: 'x', field: 'x' }));
  return new Set([...textsOf({ ...t, messages: null }), ...msgs].flatMap(wordsOf));
};
const EN_WORDS = tableWords('en');
const FRENCH = new Set([...tableWords('fr')].filter((w) => !EN_WORDS.has(w)));

/** Visible text of the instance and its overlays, and every title, aria-label and placeholder. */
const collectUI = (page: Page) => page.evaluate(() => {
  const host = document.querySelector('.gantt')!;
  const out: string[] = [];
  const shown = (el: Element) => { const s = getComputedStyle(el); return el.getClientRects().length > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement!;
    if (p.closest('style,script,option') || !n.textContent!.trim()) continue;
    if (shown(p)) out.push(n.textContent!);
  }
  for (const el of host.querySelectorAll('[title],[aria-label],[placeholder]'))
    for (const a of ['title', 'aria-label', 'placeholder']) { const v = el.getAttribute(a); if (v) out.push(v); }
  for (const el of host.querySelectorAll<HTMLInputElement>('input,textarea')) if (el.value) out.push(el.value);
  out.push(document.title);
  return out;
});
/** Words of the document itself (names, owners, labels): user content, not UI. */
const docWords = (page: Page) => page.evaluate(() => {
  const p = (window.ganttApp ?? window.viewer.debug).project;
  return [p.name, p.description, ...p.tasks.flatMap((t: any) => [t.name, t.owner, t.notes]), ...p.markers.map((m: any) => m.label)].join(' ');
}).then((s) => new Set(wordsOf(s)));
async function frenchIn(page: Page, texts?: string[]) {
  const own = await docWords(page);
  const list = texts ?? (await collectUI(page));
  return list.filter((s) => wordsOf(s).some((w) => FRENCH.has(w) && !own.has(w)));
}

test('English UI: browser language, switch, walk-through, no French left', async ({ browser }) => {
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const iso = /^\d{4}-\d\d-\d\d$/;
  const lang = (page: Page) => page.evaluate(() => document.querySelector('.gantt')!.getAttribute('lang'));

  // Default language: the browser's (fr* gives French, anything else English)
  for (const [locale, want] of [['en-US', 'en'], ['fr-CA', 'fr'], ['de-DE', 'en']] as const) {
    const { ctx, page } = await open(browser, locale);
    eq([await lang(page), await page.textContent('#bSave .tx')], [want, want === 'fr' ? 'Enregistrer' : 'Save'], `default language from the browser (${locale})`);
    await ctx.close();
  }

  const { ctx, page, errors } = await open(browser, 'en-US');
  const noFrench = async (where: string) => eq(await frenchIn(page), [], `no French text: ${where}`);
  eq(await page.inputValue('#langSel'), 'en', 'the switch shows the language in use');
  ok(/^\d+ items$/.test((await page.textContent('#stCount'))!.trim()), 'status bar in English');
  ok(/W\d+/.test((await page.textContent('#hdr'))!), 'week labels W46');
  await noFrench('main view');

  // Selection, task panel, dates
  await page.click('#gridRows .row[data-id="t11"] .c-owner'); await page.waitForTimeout(60);
  ok((await page.textContent('#stCount'))!.includes('1 selected'), 'status bar counts the selection in English');
  await page.keyboard.press('Enter'); await page.waitForTimeout(120);
  eq(await page.textContent('#panelTitle'), 'Task', 'task panel title');
  ok(iso.test(await page.inputValue('#panelBody [data-f="start"]')), 'panel dates are YYYY-MM-DD');
  eq(await page.getAttribute('#panelBody [data-f="start"]', 'placeholder'), 'YYYY-MM-DD', 'date placeholder');
  ok(iso.test((await page.textContent('#gridRows .row[data-id="t11"] .c-start'))!), 'grid dates are YYYY-MM-DD');
  eq(await page.textContent('#gridRows .row[data-id="t11"] .c-dur'), '7 d', 'durations in d');
  await noFrench('task panel');

  // Inline date entry: ISO and day-first forms are both accepted; display stays ISO
  const t11 = () => page.evaluate(() => ganttApp.project.tasks.find((x: any) => x.id === 't11').start) as Promise<number>;
  const s0 = await t11();
  const dateText = (n: number, dayFirst: boolean) => page.evaluate(([d, f]) => { const [y, m, dd] = ganttApp.dates.n2ymd(d as number); const p = (x: number) => String(x).padStart(2, '0'); return f ? `${p(dd)}/${p(m)}/${y}` : `${y}-${p(m)}-${p(dd)}`; }, [n, dayFirst] as const);
  const typeStart = async (s: string) => {
    await page.dblclick('#gridRows .row[data-id="t11"] .c-start'); await page.waitForTimeout(60);
    await page.keyboard.press('Control+a'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  };
  await typeStart(await dateText(s0 + 1, false));
  eq(await t11(), s0 + 1, 'inline date entry accepts YYYY-MM-DD');
  await typeStart(await dateText(s0 + 2, true));
  eq(await t11(), s0 + 2, 'inline date entry accepts DD/MM/YYYY');
  eq(await page.textContent('#gridRows .row[data-id="t11"] .c-start'), await dateText(s0 + 2, false), 'and shows YYYY-MM-DD');
  await typeStart('31/02/2026');
  eq(await t11(), s0 + 2, 'an invalid date is refused');
  ok((await page.textContent('#toasts'))!.includes('Invalid date. Expected format: YYYY-MM-DD.'), 'refusal toast in English', await page.textContent('#toasts'));
  await noFrench('toast');

  // Tooltip
  const b = await page.evaluate(() => { const r = document.querySelector('#lyBars .bar[data-id="t12"] [data-z="move"]')!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(b.x, b.y); await page.waitForTimeout(900);
  ok((await page.textContent('#tip'))!.includes('Start'), 'tooltip in English', await page.textContent('#tip'));
  await noFrench('tooltip');
  await page.mouse.move(5, 5);

  // Project panel, markers, one marker
  await page.click('#projName'); await page.waitForTimeout(80);
  eq(await page.textContent('#panelTitle'), 'Project properties', 'project panel title');
  await noFrench('project panel');
  await page.click('#bMarkers'); await page.waitForTimeout(80);
  eq(await page.textContent('#panelTitle'), 'Markers', 'markers panel title');
  await noFrench('markers panel');
  await page.click('#mkList .mk-item'); await page.waitForTimeout(80);
  eq(await page.textContent('#panelTitle'), 'Marker', 'marker panel title');
  await noFrench('marker panel');

  // Export menu and help
  await page.click('#bExport'); await page.waitForTimeout(60);
  ok((await page.textContent('.menu'))!.includes('Excel workbook'), 'export menu in English');
  await noFrench('export menu');
  await page.click('#bExport'); await page.waitForTimeout(40);
  await page.click('#bHelp'); await page.waitForTimeout(80);
  eq(await page.textContent('#modalTitle'), 'Help and shortcuts', 'help title');
  ok((await page.textContent('#modalBody'))!.includes('Lasso selection'), 'help rows in English');
  await noFrench('help');
  await page.click('#modalFoot button.primary'); await page.waitForTimeout(60); // Close (since 1.1.0 the help also offers the example, before it)

  // Unsaved changes guard
  await page.click('#bNew'); await page.waitForTimeout(80);
  eq(await page.textContent('#modalTitle'), 'Unsaved changes', 'unsaved-changes dialog');
  eq(await page.$$eval('#modalFoot button', (bs) => bs.map((x) => x.textContent)), ['Cancel', 'Don’t save', 'Save'], 'dialog buttons');
  await noFrench('unsaved-changes dialog');
  await page.click('#modalFoot button'); await page.waitForTimeout(60);

  // Invalid file
  await page.setInputFiles('#fileInput', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
  await page.waitForTimeout(150);
  eq([await page.textContent('#modalTitle'), await page.textContent('#modalBody')], ['Could not open this file', 'This file is not valid JSON.'], 'invalid-file error in English');
  await noFrench('invalid-file error');
  await page.click('#modalFoot button'); await page.waitForTimeout(60);
  await page.setInputFiles('#fileInput', { name: 'v9.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"gantt-planner","version":9,"tasks":[]}') });
  await page.waitForTimeout(150);
  ok((await page.textContent('#modalBody'))!.startsWith('This file uses version 9 of the format'), 'format error with parameters in English', await page.textContent('#modalBody'));
  await page.click('#modalFoot button'); await page.waitForTimeout(60);

  // Save toast
  await page.keyboard.press('Control+s'); await page.waitForTimeout(120);
  ok((await page.textContent('#toasts'))!.includes('Saved: '), 'save toast in English');
  await noFrench('after save');

  // CSV: English headers, comma separator, BOM, ISO dates
  await page.click('#bExport'); await page.waitForTimeout(40);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=csv]')]);
  const text = readFileSync(await csv.path()).toString('utf8');
  eq(text.split('\r\n')[0], '﻿No.,Name,Type,Owner,Start,End,Duration (d),Progress (%),Predecessors,Notes', 'CSV header in English, comma-separated, with BOM');
  ok(/^1\.1,Requirements gathering,Task,Claire Morel,\d{4}-\d\d-\d\d,\d{4}-\d\d-\d\d,/.test(text.split('\r\n')[2]), 'CSV rows: English type words, ISO dates', text.split('\r\n')[2]);
  ok(downloadNames('Customer portal redesign.csv').includes(csv.suggestedFilename()), 'CSV file name', csv.suggestedFilename());

  // XLSX: sheet names, headers, statuses, months, date format
  await page.click('#bExport'); await page.waitForTimeout(40);
  const [xl] = await Promise.all([page.waitForEvent('download'), page.click('.menu [data-a=xlsx]')]);
  const z = unzip(readFileSync(await xl.path()));
  const wb = z.get('xl/workbook.xml')!.text;
  eq([...wb.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]), ['Summary', 'Schedule', 'Tasks', 'Milestones and markers', 'Dependencies'], 'XLSX sheet names');
  const refs = [...wb.matchAll(/<definedName[^>]*>([^<]*)</g)].flatMap((m) => [...m[1].matchAll(/'((?:[^']|'')+)'!/g)].map((r) => r[1]));
  ok(refs.length > 0 && refs.every((r) => ['Summary', 'Schedule', 'Tasks', 'Milestones and markers', 'Dependencies'].includes(r)), 'defined names (print titles, filters) point at the English sheet names', refs);
  ok(z.get('xl/styles.xml')!.text.includes('formatCode="yyyy-mm-dd"'), 'XLSX date format yyyy-mm-dd');
  const sheets = [...z.values()].map((v) => v.text).join('\n');
  const cellText = [...sheets.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]);
  for (const s of ['Project summary', 'PROGRESS', 'By owner', 'Task list', 'Predecessors', 'Status', 'Upcoming']) ok(cellText.some((x) => x.includes(s)), `XLSX has "${s}"`);
  ok(cellText.some((x) => /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$|^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.test(x)), 'XLSX month names in English');
  eq(await frenchIn(page, cellText), [], 'no French text in the XLSX cells');

  // Language switch keeps document, selection, scroll and undo; not dirty; persists over reload
  await page.click('#gridRows .row[data-id="t22"] .c-owner'); await page.waitForTimeout(40);
  await page.evaluate(() => { const s = document.querySelector('#scroller')!; s.scrollTop = 120; s.scrollLeft += 90; }); await page.waitForTimeout(60);
  const state = () => page.evaluate(() => { const s = document.querySelector('#scroller')!; return { doc: ganttApp.serialize(), dirty: ganttApp.isDirty(), undo: ganttApp.state.undo.length, sel: [...ganttApp.state.sel], st: s.scrollTop, sl: s.scrollLeft }; });
  const before = await state();
  await page.selectOption('#langSel', 'fr'); await page.waitForTimeout(150);
  eq(await state(), before, 'switching language keeps document, dirty state, undo, selection and scroll');
  eq([await lang(page), await page.textContent('#bSave .tx'), await page.textContent('#gridRows .row[data-id="t22"] .c-dur')], ['fr', 'Enregistrer', '9 j'], 'switched to French in place');
  await page.reload(); await page.waitForTimeout(300);
  eq([await lang(page), await page.inputValue('#langSel')], ['fr', 'fr'], 'the chosen language persists over a reload (UI preference)');
  await page.selectOption('#langSel', 'en'); await page.waitForTimeout(100);
  await page.reload(); await page.waitForTimeout(300);
  eq(await lang(page), 'en', 'and back to English');
  eq(errors, [], 'no page errors');
  await ctx.close();
});

test('The file does not depend on the language: FR -> EN -> FR saves identical bytes', async ({ browser }) => {
  const { eq, ok } = checks();
  const { ctx, page, errors } = await open(browser, 'fr-FR');
  // A few edits so that the file is not just the sample
  await page.click('#gridRows .row[data-id="t12"] .c-owner'); await page.keyboard.press('Control+d'); await page.waitForTimeout(60);
  const save = async () => { await page.keyboard.press('Control+s'); await page.waitForTimeout(120); return page.evaluate(() => window.__writes.at(-1)) as Promise<string>; };
  const a = await save();
  ok((await frenchIn(page)).length > 10, 'control: the French-text detector finds French in the French UI');
  const undo = await page.evaluate(() => ganttApp.state.undo.length);
  await page.selectOption('#langSel', 'en'); await page.waitForTimeout(120);
  ok(await page.evaluate(() => !ganttApp.isDirty()), 'switching language does not make the document dirty');
  eq(await page.evaluate(() => ganttApp.state.undo.length), undo, 'switching language is not an undo step');
  const b = await save();
  await page.selectOption('#langSel', 'fr'); await page.waitForTimeout(120);
  const c = await save();
  eq([b === a, c === a], [true, true], 'saved bytes identical in French, English, French');
  ok(!/"lang"|langue|language/i.test(a), 'the file has no language field');
  await ctx.close();
  // Opened in the other language, the file reads and saves back identically
  const en = await open(browser, 'en-US');
  await en.page.setInputFiles('#fileInput', { name: 'p.gantt.json', mimeType: 'application/json', buffer: Buffer.from(a) });
  await en.page.waitForTimeout(200);
  eq(await en.page.evaluate(() => ganttApp.serialize()), a, 'a file saved in French opens and saves identically in English');
  eq([...errors, ...en.errors], [], 'no page errors');
  await en.ctx.close();
});

test('Read-only viewer: lang option, host page lang attribute, browser language', async ({ browser }) => {
  const { eq } = checks();
  const cases: [string, string, string, string][] = [
    // [browser locale, query, expected language, why]
    ['en-US', '', 'fr', 'the host page says lang="fr"'],
    ['fr-FR', '?hostlang=en', 'en', 'the nearest lang attribute wins over <html lang>'],
    ['fr-FR', '?lang=en', 'en', 'the option wins over the host page'],
    ['en-US', '?lang=fr&hostlang=en', 'fr', 'the option wins over the nearest lang attribute'],
    ['en-US', '?nolang', 'en', 'no lang attribute: the browser language'],
    ['fr-FR', '?nolang', 'fr', 'no lang attribute: the browser language (French)'],
    ['fr-FR', '?hostlang=de', 'en', 'a lang that is not French gives English'],
  ];
  for (const [locale, q, want, why] of cases) {
    const { ctx, page, errors } = await open(browser, locale, URL_RO + q, '');
    const got = await page.evaluate(() => [window.viewer.lang, document.querySelector('.gantt')!.getAttribute('lang'), document.querySelector('#bFit .tx')!.textContent]);
    eq(got, [want, want, want === 'fr' ? 'Ajuster' : 'Fit'], `viewer language: ${why}`);
    if (want === 'en') eq(await frenchIn(page, await page.evaluate(() => {
      const host = document.querySelector('.gantt')!; const out = [host.querySelector('#app')!.textContent!];
      for (const el of host.querySelectorAll('[title],[aria-label],[placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = el.getAttribute(a); if (v) out.push(v); }
      return out;
    })), [], `no French text in the English viewer (${q})`);
    eq(errors, [], `no page errors (${q || 'default'})`);
    await ctx.close();
  }
});
