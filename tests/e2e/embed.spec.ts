// Not a legacy section (milestone 5): the embed (dist/gantt-viewer.js mounting
// <div class="gantt-view">), the standalone page (dist/gantt-viewer.html) and the
// validation CLI (dist/gantt-validate.mjs). The reporter counts these checks apart.
// Pages are served over http by scripts/serve.mjs (playwright.config.ts, webServer):
// tests/embed/blank.html loads the bundle with data-manual; each test adds its elements.
import { test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checks, measure } from './helpers';

test.skip(!!process.env.GANTT_URL, 'embed checks use the bundles built from the current sources');

const ROOT = join(import.meta.dirname, '..', '..');
const ORIGIN = 'http://127.0.0.1:8931';
const BLANK = `${ORIGIN}/tests/embed/blank.html`;

interface Opened {
  page: Page;
  errors: string[];
  warnings: string[];
  close(): Promise<void>;
}
async function open(browser: Browser, url = BLANK, o: { lang?: string; width?: number; height?: number; colorScheme?: 'light' | 'dark'; init?: string } = {}): Promise<Opened> {
  const ctx = await browser.newContext({
    viewport: { width: o.width ?? 1200, height: o.height ?? 800 },
    colorScheme: o.colorScheme ?? 'light',
    locale: o.lang === 'fr' ? 'fr-FR' : 'en-US',
    timezoneId: 'Europe/Paris',
  });
  const page = await ctx.newPage();
  if (o.init) await page.addInitScript(o.init);
  const errors: string[] = [],
    warnings: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'warning') warnings.push(m.text());
    // the browser's own line for a 404 is expected where a test asks for a missing file
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  await page.goto(url);
  return { page, errors, warnings, close: () => ctx.close() };
}

/** Puts html in #main, mounts everything, waits until every viewer settles; returns the states. */
async function mountHTML(page: Page, html: string): Promise<string[]> {
  return page.evaluate(async (h) => {
    document.getElementById('main')!.innerHTML = h;
    const hs = GanttViewer.mountAll();
    return Promise.all(hs.map((x) => x.ready));
  }, html);
}
/** Evaluates fn on the element's handle (by id). */
const inShadow = <T,>(page: Page, id: string, expr: string) =>
  page.evaluate(([i, e]) => new Function('root', 'el', `return (${e})`)(document.getElementById(i)!.shadowRoot, document.getElementById(i)) as T, [id, expr] as const);

const PLANS = '/tests/embed/plans';
const INLINE = JSON.stringify({
  format: 'gantt-planner',
  version: 2,
  name: 'Inline plan',
  start: '2026-01-05',
  tasks: [
    { id: 'a', name: 'Design', start: '2026-01-05', end: '2026-01-09' },
    { id: 'b', name: 'Build', start: '2026-01-12', end: '2026-01-23' },
  ],
  dependencies: [{ id: 'd1', from: 'a', to: 'b' }],
});

test('Embed: declarative and inline mounting, roles, idempotence, unmount', async ({ browser }) => {
  const { ok, eq } = checks();
  const { page, errors, close } = await open(browser);
  const states = await mountHTML(
    page,
    `<div class="gantt-view" id="a" data-src="${PLANS}/v1-sample.gantt.json"></div>
     <div class="gantt-view" id="b"><script type="application/json">${INLINE}</script></div>
     <div class="gantt-view" id="c"><template>${INLINE}</template></div>`,
  );
  eq(states, ['ready', 'ready', 'ready'], 'a data-src file, a script and a template element each become a viewer');
  eq(await inShadow(page, 'a', `root.querySelectorAll('#lyBars .bar').length > 10 && root.querySelector('#projNameText').textContent`), 'Refonte du portail client', 'the file plan is drawn, each viewer in its own shadow root');
  eq(await inShadow(page, 'b', `[root.querySelector('.gantt').getAttribute('role'), root.querySelector('.gantt').getAttribute('aria-label')]`), ['region', 'Plan: Inline plan'], 'the viewer is a named region (the plan name)');
  const buttons = await inShadow<{ id: string; tag: string; label: string | null }[]>(page, 'b', `[...root.querySelectorAll('#topbar .btn:not([hidden])')].map((b) => ({ id: b.id, tag: b.tagName, label: b.getAttribute('aria-label') || b.textContent.trim() }))`);
  eq(buttons.filter((b) => !b.label || (b.tag !== 'BUTTON' && b.tag !== 'A')), [], 'every visible toolbar control is a button (or a link) with a label');
  ok(buttons.some((b) => b.id === 'bFull') && buttons.some((b) => b.id === 'bPng') && !buttons.some((b) => b.id === 'bJson'), 'default toolbar: full screen and PNG, no download link', buttons);
  eq(await inShadow(page, 'b', `[root.querySelector('#scroller').tabIndex, !!root.querySelector('#scroller').getAttribute('aria-label')]`), [0, true], 'the chart is keyboard reachable and named');

  // mounting again is a no-op
  const again = await page.evaluate(() => {
    const el = document.getElementById('a')!;
    const h = GanttViewer.handleOf(el);
    const h2 = GanttViewer.mount(el);
    GanttViewer.mountAll();
    return { same: h === h2, n: GanttViewer.mountedHandles().length, hosts: el.shadowRoot!.querySelectorAll('.gantt').length };
  });
  eq(again, { same: true, n: 3, hosts: 1 }, 'mounting a mounted element again returns the same handle and adds nothing');
  eq(await page.evaluate(() => GanttViewer.formatVersion), 4, 'GanttViewer.formatVersion: the newest format it reads');
  eq(await page.evaluate(() => [GanttViewer.formatMinor, GanttViewer.formatFeatures, Object.isFrozen(GanttViewer.formatFeatures)]), [0, [], true], 'GanttViewer.formatMinor and formatFeatures: the minor revision it knows, and the features a file may require (none in 4.0)');
  eq(await page.evaluate(() => GanttViewer.version), (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version, 'GanttViewer.version: the package version (milestone 6)');

  // unmount: the element is as before
  const after = await page.evaluate(() => {
    const n = GanttViewer.unmountAll(document.getElementById('main')!);
    const els = [...document.querySelectorAll<HTMLElement>('.gantt-view')];
    return { n, left: GanttViewer.mountedHandles().length, shadow: els.map((e) => e.shadowRoot!.childNodes.length + e.shadowRoot!.adoptedStyleSheets.length), style: els.map((e) => e.getAttribute('style') || ''), inline: !!document.querySelector('#b > script') };
  });
  eq(after, { n: 3, left: 0, shadow: [0, 0, 0], style: ['', '', ''], inline: true }, 'unmountAll empties each shadow root and restores the element (the inline plan stays)');
  eq(await page.evaluate(() => GanttViewer.mountAll().length), 3, 'and they can be mounted again');
  eq(errors, [], 'no page error');
  await close();
});

test('Embed: options as attributes and as an object, invalid values', async ({ browser }) => {
  const { ok, eq } = checks();
  const { page, errors, warnings, close } = await open(browser);
  await mountHTML(
    page,
    `<div class="gantt-view" id="a" data-src="${PLANS}/v1-sample.gantt.json" data-toolbar="false" data-grid="false" data-height="300px"></div>
     <div class="gantt-view" id="b" data-src="${PLANS}/v1-sample.gantt.json" data-png="false" data-download="true" data-zoom="month" data-collapsed="all" data-lang="fr" data-theme="dark" data-grid-width="260"></div>
     <div class="gantt-view" id="c" data-src="${PLANS}/v1-sample.gantt.json" data-zoom="huge" data-height="tall" data-toolbar="maybe" data-theme="blue" data-lang="de"></div>`,
  );
  // milestone 6 changed this check: without the grid, the task table is clipped to nothing
  // instead of visibility: hidden, so that assistive technology still reads it
  eq(await inShadow(page, 'a', `[getComputedStyle(root.querySelector('#topbar')).display, getComputedStyle(root.querySelector('#gridBody')).clipPath, Math.round(root.querySelector('#gridBody').getBoundingClientRect().width), el.getBoundingClientRect().height]`), ['none', 'inset(50%)', 0, 300], 'data-toolbar=false, data-grid=false, data-height=300px');
  const b = await inShadow<{ png: boolean; json: string | null; ppd: number; rows: number; lang: string; theme: string; dark: boolean; gw: number }>(page, 'b', `({ png: !root.querySelector('#bPng') || root.querySelector('#bPng').hidden, json: root.querySelector('#bJson').hidden ? null : root.querySelector('#bJson').getAttribute('href'), ppd: el && GanttViewer.handleOf(el).viewer.debug.state.ppd, rows: GanttViewer.handleOf(el).viewer.debug.state.rows.length, lang: GanttViewer.handleOf(el).viewer.lang, theme: GanttViewer.handleOf(el).viewer.theme, dark: el.hasAttribute('data-gv-dark'), gw: GanttViewer.handleOf(el).viewer.debug.state.gw })`);
  eq(b, { png: true, json: `${ORIGIN}${PLANS}/v1-sample.gantt.json`, ppd: 4.4, rows: 4, lang: 'fr', theme: 'dark', dark: true, gw: 260 }, 'png=false, download=true (a link to the file), zoom=month, collapsed=all, lang, theme, grid-width');
  const c = await inShadow<{ ppd: number; lang: string; theme: string; bar: string }>(page, 'c', `({ ppd: GanttViewer.handleOf(el).viewer.debug.state.ppd, lang: GanttViewer.handleOf(el).viewer.lang, theme: GanttViewer.handleOf(el).viewer.theme, bar: getComputedStyle(root.querySelector('#topbar')).display })`);
  eq(c, { ppd: 16, lang: 'en', theme: 'auto', bar: 'flex' }, 'invalid values fall back to the defaults');
  const w = warnings.filter((x) => x.startsWith('gantt-viewer:'));
  eq(['zoom', 'height', 'toolbar', 'theme', 'lang'].filter((k) => !w.some((x) => x.includes(`data-${k}`))), [], 'each invalid value is named in a console warning');

  // the same options as an object (the object wins over the attributes)
  const obj = await page.evaluate(async (p) => {
    const el = document.createElement('div');
    el.setAttribute('data-zoom', 'day');
    document.getElementById('main')!.append(el);
    const h = GanttViewer.mount(el, { src: p, zoom: 'quarter', toolbar: false, collapsed: 'all', height: '240px', theme: 'dark', lang: 'fr' });
    await h.ready;
    return { ppd: h.viewer!.debug.state.ppd, rows: h.viewer!.debug.state.rows.length, h: Math.round(el.getBoundingClientRect().height), theme: h.viewer!.theme, lang: h.viewer!.lang };
  }, `${PLANS}/v1-sample.gantt.json`);
  eq(obj, { ppd: 1.7, rows: 4, h: 240, theme: 'dark', lang: 'fr' }, 'mount(el, options): same names as the attributes');
  const bad = await page.evaluate(async () => {
    const el = document.createElement('div');
    document.getElementById('main')!.append(el);
    // @ts-expect-error invalid on purpose
    const h = GanttViewer.mount(el, { project: '{"format":"gantt-planner","version":2,"tasks":[]}', zoom: 7, maxHeight: 'x', gridWidth: -3 });
    return h.ready;
  });
  eq(bad, 'ready', 'invalid option values in the object do not throw');
  ok(warnings.some((x) => x.includes('zoom') && x.includes('7')), 'and are warned about too', warnings.slice(-4));

  // handle methods
  const m = await page.evaluate(async () => {
    const h = GanttViewer.handleOf(document.getElementById('b')!)!;
    h.setTheme('light');
    h.setLanguage('en');
    const after = [h.viewer!.theme, h.viewer!.lang, h.element.hasAttribute('data-gv-dark'), h.element.shadowRoot!.querySelector('#bFit')!.getAttribute('title')];
    const st = await h.reload();
    return [...after, st, h.viewer!.lang];
  });
  eq(m, ['light', 'en', false, 'Fit the project to the screen', 'ready', 'en'], 'setTheme, setLanguage, reload');
  eq(errors, [], 'no page error');
  await close();
});

test('Embed: loading and error states, localised, nothing thrown at the page', async ({ browser }) => {
  const { ok, eq } = checks();
  for (const lang of ['en', 'fr']) {
    const { page, errors, warnings, close } = await open(browser, BLANK, { lang });
    // a slow file: the loading state reserves the space
    await page.route('**/slow.gantt.json', async (r) => {
      await new Promise((f) => setTimeout(f, 800));
      await r.fulfill({ path: join(ROOT, 'tests', 'embed', 'plans', 'small.gantt.json') });
    });
    await page.evaluate((l) => {
      document.documentElement.lang = l;
      document.getElementById('main')!.innerHTML = '<div class="gantt-view" id="slow" data-src="/x/slow.gantt.json"></div>';
      GanttViewer.mountAll();
    }, lang);
    await page.waitForTimeout(150);
    const loading = await inShadow<{ state: string; text: string; h: number }>(page, 'slow', `({ state: GanttViewer.handleOf(el).state, text: root.textContent.trim(), h: el.getBoundingClientRect().height })`);
    ok(loading.state === 'loading' && /Loading|Chargement/.test(loading.text) && loading.h >= 300, `${lang}: loading placeholder with reserved height`, loading);
    await page.evaluate(() => GanttViewer.handleOf(document.getElementById('slow')!)!.ready);

    const cases: [string, string, RegExp][] = [
      ['missing', `data-src="${PLANS}/nope.gantt.json"`, lang === 'fr' ? /introuvable/ : /not found/],
      ['badjson', `data-src="${PLANS}/bad-json.gantt.json"`, lang === 'fr' ? /JSON/ : /not valid JSON/],
      ['cycle', `data-src="${PLANS}/cycle.gantt.json"`, lang === 'fr' ? /boucle/ : /loop/],
      ['newer', `data-src="${PLANS}/newer.gantt.json"`, lang === 'fr' ? /format 5.*mis à jour|mis à jour.*format 5/s : /format 5.*needs to be updated|needs updating/s],
      ['script', `data-src="javascript:alert(1)"`, lang === 'fr' ? /refusée/ : /refused/],
      ['dataurl', `data-src="data:application/json,{}"`, lang === 'fr' ? /refusée/ : /refused/],
      ['none', ``, lang === 'fr' ? /Aucun planning/ : /No plan given/],
    ];
    await page.route('**/net-down.gantt.json', (r) => r.abort('connectionrefused'));
    cases.push(['network', `data-src="/x/net-down.gantt.json"`, lang === 'fr' ? /réseau|joindre|charger/i : /network|reach|load/i]);
    await page.route('**/server-error.gantt.json', (r) => r.fulfill({ status: 500, body: 'no' }));
    cases.push(['http500', `data-src="/x/server-error.gantt.json"`, /500/]);
    const states = await mountHTML(page, cases.map(([id, attr]) => `<div class="gantt-view" id="${id}" ${attr}></div>`).join(''));
    eq(states, cases.map(() => 'error'), `${lang}: every broken case ends in the error state`);
    for (const [id, , re] of cases) {
      const r = await inShadow<{ text: string; role: string | null }>(page, id, `({ text: root.textContent.trim(), role: root.querySelector('.gv-msg') && root.querySelector('.gv-msg').getAttribute('role') })`);
      ok(re.test(r.text) && r.role === 'status', `${lang}: ${id}: a localised message`, r);
    }
    eq(errors, [], `${lang}: no uncaught exception or console error reached the page`);
    ok(warnings.filter((w) => w.startsWith('gantt-viewer:')).length >= cases.length, `${lang}: each failure is also a console warning`, warnings.length);
    await close();
  }
});

test('Embed: auto height, narrow container, width changes', async ({ browser }) => {
  const { ok, eq } = checks();
  const { page, errors, close } = await open(browser, BLANK, { width: 1200, height: 800 });
  await mountHTML(
    page,
    `<div class="gantt-view" id="small" data-src="${PLANS}/small.gantt.json"></div>
     <div class="gantt-view" id="big" data-src="${PLANS}/v1-sample.gantt.json" data-max-height="400px"></div>
     <div style="width:340px"><div class="gantt-view" id="narrow" data-src="${PLANS}/v1-sample.gantt.json"></div></div>`,
  );
  const small = await inShadow<{ h: number; scroll: boolean }>(page, 'small', `({ h: el.getBoundingClientRect().height, scroll: root.querySelector('#scroller').scrollHeight > root.querySelector('#scroller').clientHeight + 1 })`);
  ok(small.h < 300 && !small.scroll, 'a small plan takes the height its rows need, no inner scroll bar', small);
  // milestone 6: the height was set before the chart was laid out again for it, a frame or
  // more later under load (the check above failed 9 times in 30 on WebKit under CPU load);
  // it is now laid out in the same task, so the state read at once is the settled one
  await page.waitForTimeout(500);
  const later = await inShadow<{ h: number; scroll: boolean }>(page, 'small', `({ h: el.getBoundingClientRect().height, scroll: root.querySelector('#scroller').scrollHeight > root.querySelector('#scroller').clientHeight + 1 })`);
  eq(later, small, 'and it stays so (the state read at once was the settled one)');
  const big = await inShadow<{ h: number; scroll: boolean }>(page, 'big', `({ h: el.getBoundingClientRect().height, scroll: root.querySelector('#scroller').scrollHeight > root.querySelector('#scroller').clientHeight + 1 })`);
  ok(Math.abs(big.h - 400) < 1 && big.scroll, 'a large one stops at data-max-height and scrolls inside', big);
  // milestone 6 changed this check: the narrow toolbar wraps instead of scrolling sideways
  // and keeps the search box (it was hidden below 520 px, and the bar scrolled)
  const narrow = await inShadow<{ w: number; inner: number; search: string; wraps: boolean; over: boolean }>(page, 'narrow', `({ w: el.getBoundingClientRect().width, inner: root.querySelector('.gantt').getBoundingClientRect().width, search: getComputedStyle(root.querySelector('.searchwrap')).display, wraps: getComputedStyle(root.querySelector('#topbar')).flexWrap === 'wrap', over: root.querySelector('#topbar').scrollWidth > root.querySelector('#topbar').clientWidth })`);
  ok(narrow.w === 340 && narrow.inner <= 340 && narrow.search !== 'none' && narrow.wraps && !narrow.over, 'a 340 px column: the viewer fits it (container query, not the window width); the toolbar wraps, nothing overflows', narrow);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page does not scroll sideways');
  // the container widens: the layout follows
  await page.evaluate(() => { (document.getElementById('narrow')!.parentElement as HTMLElement).style.width = '900px'; });
  await page.waitForTimeout(300);
  eq(await inShadow(page, 'narrow', `[Math.round(el.getBoundingClientRect().width), getComputedStyle(root.querySelector('.searchwrap')).display !== 'none']`), [900, true], 'it follows its container when it widens');
  eq(errors, [], 'no page error');
  await close();
});

/** Each visible toolbar control: inside the bar and the viewer, and not covered (it is what a click at its centre hits). */
const TOOLBAR_PROBE = `(() => {
  const bar = root.querySelector('#topbar'), b = bar.getBoundingClientRect(), host = el.getBoundingClientRect();
  const ctl = [...bar.querySelectorAll('button, a.btn, input')].filter((x) => !x.closest('[hidden]') && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden');
  const bad = ctl.filter((x) => {
    const r = x.getBoundingClientRect();
    const hit = root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.right > host.right + 0.5 || !(hit === x || x.contains(hit));
  }).map((x) => x.id || x.dataset.z);
  const name = root.querySelector('#projName').getBoundingClientRect(), full = root.querySelector('#bFull').getBoundingClientRect();
  return { n: ctl.length, bad, fullShown: full.width > 0 && full.bottom <= b.bottom + 0.5 && name.width > 0, barH: Math.round(b.height), ids: ctl.map((x) => x.id || x.dataset.z) };
})()`;

test('Embed: columns sized to the names, narrow layouts, data-columns, toolbar at 320 / 480 / 690 px', async ({ browser }) => {
  const { ok, eq } = checks();
  const PLAN = '/integrations/mkdocs/example/docs/plans/customer-portal.gantt.json';
  const cut = `[...root.querySelectorAll('#gridBody .lbl')].filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent)`;
  const shownHeads = `[...root.querySelectorAll('#corner .cols > div')].filter((d) => d.getClientRects().length).map((d) => d.textContent.trim())`;
  // each column's width by key (0 when hidden), and the instance's inner width
  const colWidths = `({ W: root.querySelector('.gantt').clientWidth, w: Object.fromEntries([...root.querySelectorAll('#corner .cols > div')].map((d) => [[...d.classList].find((c) => c.startsWith('hc-')).slice(3), d.getClientRects().length ? d.getBoundingClientRect().width : 0])) })`;
  const { page, errors, warnings, close } = await open(browser, BLANK, { width: 1440, height: 900 });
  await mountHTML(page, `<div class="gantt-view" id="wide" data-src="${PLAN}" data-lang="en"></div>`);
  eq(await inShadow(page, 'wide', cut), [], '1440 px: every task name is shown in full (the name column fits its content)');
  eq(await inShadow(page, 'wide', shownHeads), ['No.', 'Task', 'Owner', 'Start', 'End', 'Duration'], '1440 px: all the columns');
  const tb = await inShadow<{ bad: string[]; barH: number }>(page, 'wide', TOOLBAR_PROBE);
  ok(tb.bad.length === 0 && tb.barH <= 51, '1440 px: one toolbar row, every control on screen', tb);
  // At 1440 px every column shows at its natural width (its content's), which depends on the
  // installed fonts. The narrow layouts below are checked against those widths, so that the
  // checks hold whatever the fonts: the grid gets max(160, min(60% of W, W - 220)), the name
  // column min(natural, max(160, 38% of W)), and the other columns give way in this order
  // while they do not fit (src/viewer/viewer.ts, layoutColumns).
  const nat = (await inShadow<{ W: number; w: Record<string, number> }>(page, 'wide', colWidths)).w;
  const DROP = ['dur', 'wbs', 'end', 'owner', 'start'];
  const mustHide = (W: number, slack: number) => {
    const maxGrid = Math.max(160, Math.round(Math.min(W * 0.6, W - 220)));
    const nameW = Math.min(nat.name!, Math.max(160, Math.round(W * 0.38)));
    let shown = DROP.slice();
    for (const k of DROP) {
      if (shown.reduce((a, x) => a + nat[x]!, 0) + nameW + 1 <= maxGrid + slack) break;
      shown = shown.filter((x) => x !== k);
    }
    return DROP.filter((k) => !shown.includes(k));
  };

  for (const w of [690, 480, 320]) {
    await page.evaluate((px) => {
      document.getElementById('main')!.innerHTML = `<div style="width:${px}px"><div class="gantt-view" id="n" data-src="${'/integrations/mkdocs/example/docs/plans/customer-portal.gantt.json'}" data-lang="en"></div></div>`;
      return GanttViewer.mountAll()[0]!.ready;
    }, w);
    const g = await inShadow<{ grid: number; host: number; heads: string[] }>(page, 'n', `({ grid: root.querySelector('#corner').getBoundingClientRect().width, host: el.getBoundingClientRect().width, heads: ${shownHeads} })`);
    const cw = await inShadow<{ W: number; w: Record<string, number> }>(page, 'n', colWidths);
    const hidden = DROP.filter((k) => cw.w[k] === 0);
    // within 1 px of the limit, either outcome is right (sub-pixel widths)
    const want = [mustHide(cw.W, -1), mustHide(cw.W, 1)];
    ok(want.some((x) => x.join() === hidden.join()), `${w} px: the columns that give way are the fewest that let the others fit, in the order duration, number, end, owner, start`, { W: cw.W, natural: nat, hidden, expected: want[0] });
    ok(g.grid <= g.host * 0.6 + 1 && g.heads.includes('Task'), `${w} px: the grid takes at most 60% of the width, the task names stay`, g);
    if (w === 690) {
      eq(await inShadow(page, 'n', cut), [], '690 px: the names still show in full');
      // Task, Owner, Start with the fonts of Windows; Owner gives way too where the fonts are
      // wider (Linux CI). Keeping End would take fonts about 16% narrower than Windows'.
      ok(hidden.slice(0, 3).join() === 'dur,wbs,end' && g.heads.includes('Start'), '690 px: duration, number and end columns give way first', { heads: g.heads, hidden, natural: nat });
    } else ok(!g.heads.includes('Duration') && !g.heads.includes('No.'), `${w} px: the lower-priority columns are hidden`, g.heads);
    const t = await inShadow<{ bad: string[]; fullShown: boolean; ids: string[] }>(page, 'n', TOOLBAR_PROBE);
    ok(t.bad.length === 0, `${w} px: every toolbar control is inside the viewer and not covered`, t);
    ok(t.fullShown, `${w} px: the full-screen button shows (the controls keep the Tab order: no reordering)`, t);
    for (const id of ['search', 'bCollapse', 'bExpand', 'bFit', 'bToday', 'bDetails', 'bPng', 'bTheme', 'bFull'])
      if (!t.ids.includes(id)) ok(false, `${w} px: ${id} is shown`, t.ids);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w} px: the page does not scroll sideways`);
  }

  // the columns option, and its check
  await page.evaluate(() => {
    document.getElementById('main')!.innerHTML = `<div class="gantt-view" id="c" data-src="/integrations/mkdocs/example/docs/plans/customer-portal.gantt.json" data-lang="en" data-columns="name,start,end"></div>
      <div class="gantt-view" id="d" data-src="/integrations/mkdocs/example/docs/plans/customer-portal.gantt.json" data-lang="en" data-columns="end, owner"></div>
      <div class="gantt-view" id="e" data-src="/integrations/mkdocs/example/docs/plans/customer-portal.gantt.json" data-lang="en" data-columns="name,colour"></div>`;
    return Promise.all(GanttViewer.mountAll().map((h) => h.ready));
  });
  eq(await inShadow(page, 'c', shownHeads), ['Task', 'Start', 'End'], 'data-columns="name,start,end" shows those columns');
  eq(await inShadow(page, 'd', shownHeads), ['Task', 'Owner', 'End'], 'the task name is always shown; the order is the grid\'s');
  eq(await inShadow(page, 'e', shownHeads), ['No.', 'Task', 'Owner', 'Start', 'End', 'Duration'], 'an unknown column name: the default columns');
  ok(warnings.some((x) => /data-columns/.test(x)), 'and a console warning names the attribute', warnings);
  eq(errors, [], 'no page error');
  await close();
});

test('Embed: full screen, and Escape leaves the fallback', async ({ browser }) => {
  const { ok, eq } = checks();
  // the fallback: a browser that refuses the Fullscreen API
  const { page, errors, close } = await open(browser, BLANK, { init: `Element.prototype.requestFullscreen = function () { return Promise.reject(new Error('denied')); };` });
  await mountHTML(page, `<p>before</p><div class="gantt-view" id="a" data-src="${PLANS}/v1-sample.gantt.json" data-max-height="300px"></div>`);
  await page.locator('#a #bFull').click();
  await page.waitForTimeout(150);
  const on = await inShadow<{ full: boolean; w: number; h: number; pressed: string | null }>(page, 'a', `({ full: el.classList.contains('gv-full'), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, pressed: root.querySelector('#bFull').getAttribute('aria-pressed') })`);
  ok(on.full && on.w === 1200 && on.h === 800, 'the fixed-position fallback fills the window', on);
  ok(on.pressed === 'true', 'the button shows the state', on);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  eq(await inShadow(page, 'a', `[el.classList.contains('gv-full'), Math.round(el.getBoundingClientRect().height)]`), [false, 300], 'Escape leaves it, back to the page height');
  eq(errors, [], 'no page error');
  await close();

  // the Fullscreen API where the browser grants it (headless browsers may refuse: then the fallback)
  const o = await open(browser);
  await mountHTML(o.page, `<div class="gantt-view" id="a" data-src="${PLANS}/v1-sample.gantt.json"></div>`);
  await o.page.locator('#a #bFull').click();
  await o.page.waitForTimeout(400);
  const api = await o.page.evaluate(() => ({ fs: document.fullscreenElement?.id ?? null, fixed: document.getElementById('a')!.classList.contains('gv-full') }));
  ok(api.fs === 'a' || api.fixed, 'full screen: the Fullscreen API, or the fallback', api);
  measure('fullscreen mode', api.fs === 'a' ? 'Fullscreen API' : 'fixed fallback');
  await o.page.locator('#a #bFull').click();
  await o.page.waitForTimeout(400);
  eq(await o.page.evaluate(() => [document.fullscreenElement, document.getElementById('a')!.classList.contains('gv-full')]), [null, false], 'the button leaves it');
  eq(o.errors, [], 'no page error (API)');
  await o.close();
});

test('Embed: many viewers share their styles and the page-level listeners', async ({ browser }) => {
  const { ok, eq } = checks();
  // counts the listeners added to window and document, by type, minus those removed or aborted
  const probe = `(() => {
    const live = new Map(); window.__listeners = live;
    for (const t of [window, document]) {
      const add = t.addEventListener, rem = t.removeEventListener;
      const key = (type) => (t === window ? 'window:' : 'document:') + type;
      t.addEventListener = function (type, fn, o) {
        const k = key(type); live.set(k, (live.get(k) || 0) + 1);
        if (o && typeof o === 'object' && o.signal) o.signal.addEventListener('abort', () => live.set(k, live.get(k) - 1));
        return add.call(this, type, fn, o);
      };
      t.removeEventListener = function (type, fn, o) { const k = key(type); live.set(k, (live.get(k) || 0) - 1); return rem.call(this, type, fn, o); };
    }
  })();`;
  const { page, errors, close } = await open(browser, BLANK, { init: probe });
  const base = await page.evaluate(() => Object.fromEntries(window.__listeners));
  const N = 12;
  await mountHTML(page, Array.from({ length: N }, (_, i) => `<div class="gantt-view" id="v${i}" data-src="${PLANS}/small.gantt.json"></div>`).join(''));
  const counts = await page.evaluate(() => Object.fromEntries(window.__listeners));
  const added = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v - (base[k] ?? 0)]).filter(([, v]) => v));
  measure(`page-level listeners for ${N} viewers`, added);
  eq(['window:beforeprint', 'window:afterprint', 'document:fullscreenchange'].map((k) => added[k]), [1, 1, 1], 'print and full-screen listeners: one set for the page');
  // Per viewer, only the activation event (which instance has the keyboard: the page's own
  // events never fire it); keys and pointers are listened to on the viewer's own element,
  // and a drag's window listeners exist only while it lasts.
  eq(added, { 'window:beforeprint': 1, 'window:afterprint': 1, 'document:fullscreenchange': 1, 'document:keydown': 1, 'document:gantt:activate': N }, 'page-level listeners: one set for the page, plus the activation event per viewer');
  const sheets = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.gantt-view')].map((e) => e.shadowRoot!.adoptedStyleSheets);
    const first = all[0]!;
    return { per: first.length, shared: all.every((s) => s.length === first.length && s.every((x, i) => x === first[i])), styleEls: [...document.querySelectorAll('.gantt-view')].reduce((n, e) => n + e.shadowRoot!.querySelectorAll('style').length, 0) };
  });
  ok(sheets.shared && sheets.styleEls === 0, 'every shadow root adopts the same style sheet objects; no <style> copies', sheets);
  // the page's own keys while no viewer has the focus (real key presses)
  await page.evaluate(() => {
    const w = window as unknown as { seenKeys: string[] };
    w.seenKeys = [];
    // bubble phase on window: after any listener on document (the viewers' are there)
    // not counted by the probe; it handles the keys itself, as a host page would (WebKit
    // goes back in history on Backspace otherwise)
    window.onkeydown = (e) => {
      w.seenKeys.push(e.key + (e.defaultPrevented ? '!' : ''));
      e.preventDefault();
    };
    (document.activeElement as HTMLElement | null)?.blur();
  });
  const KEYS = ['/', 's', 'ArrowRight', 'Backspace', 'f', 'Home'];
  const sl0 = await inShadow<number>(page, 'v3', `root.querySelector('#scroller').scrollLeft`);
  for (const k of KEYS) await page.keyboard.press(k);
  eq(await page.evaluate(() => (window as unknown as { seenKeys: string[] }).seenKeys), KEYS, 'with no viewer focused, the page gets its shortcuts and none is prevented');
  eq(await inShadow<number>(page, 'v3', `root.querySelector('#scroller').scrollLeft`), sl0, 'an arrow key on the page does not scroll a viewer');
  // focus a viewer: its keys work, Tab leaves it (the page's handler is removed first)
  await page.evaluate(() => { window.onkeydown = null; });
  await page.locator('#v3 #scroller').focus();
  const focusRing = await inShadow<string>(page, 'v3', `getComputedStyle(root.querySelector('#scroller')).outlineStyle`);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);
  ok((await inShadow<number>(page, 'v3', `root.querySelector('#scroller').scrollLeft`)) > sl0, 'the focused viewer scrolls with the arrow keys');
  measure('focus outline of the keyboard-focused chart', focusRing);
  let where = 'v3';
  for (let i = 0; i < 40 && where === 'v3'; i++) {
    await page.keyboard.press('Tab');
    where = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || '');
  }
  ok(where !== 'v3', 'Tab leaves the viewer after its controls (no focus trap)', where);

  // unmount: back to the listeners the page had
  await page.evaluate(() => GanttViewer.unmountAll());
  const end = await page.evaluate(() => Object.fromEntries(window.__listeners));
  const leaked = Object.fromEntries(Object.entries(end).map(([k, v]) => [k, v - (base[k] ?? 0)]).filter(([, v]) => v));
  eq(leaked, {}, 'unmountAll removes every page-level listener');
  eq(errors, [], 'no page error');
  await close();
});

test('Embed: view memory in sessionStorage, and without storage', async ({ browser }) => {
  const { ok, eq } = checks();
  const { page, errors, close } = await open(browser);
  const html = `<div class="gantt-view" id="a" data-src="${PLANS}/v1-sample.gantt.json" data-max-height="400px"></div><div class="gantt-view" id="b" data-remember="false" data-src="${PLANS}/v1-sample.gantt.json"></div>`;
  await mountHTML(page, html);
  const bDefault = await inShadow<{ ppd: number; rows: number }>(page, 'b', `({ ppd: GanttViewer.handleOf(el).viewer.debug.state.ppd, rows: GanttViewer.handleOf(el).viewer.debug.state.rows.length })`);
  for (const id of ['a', 'b']) {
    await page.locator(`#${id} #zoomSeg [data-z=day]`).click();
    await page.locator(`#${id} #bCollapse`).click();
  }
  await page.evaluate(() => { const s = document.getElementById('a')!.shadowRoot!.querySelector('#scroller')!; s.scrollLeft = 333; });
  await page.waitForTimeout(500);
  const stored = await page.evaluate(() => Object.keys(sessionStorage));
  // changed when the view memory became per embed: the key was the plan URL only, shared by
  // every embed of the plan
  eq(stored, ['gantt-viewer:view:' + JSON.stringify(['/tests/embed/blank.html', `${ORIGIN}${PLANS}/v1-sample.gantt.json`, 'a', 'week', 'file', true, null, null])], 'one entry, keyed by the page, the file URL, the element id and the view options; nothing for data-remember=false');
  await page.reload();
  await mountHTML(page, html);
  await page.waitForTimeout(200);
  const a = await inShadow<{ ppd: number; rows: number; sl: number }>(page, 'a', `({ ppd: GanttViewer.handleOf(el).viewer.debug.state.ppd, rows: GanttViewer.handleOf(el).viewer.debug.state.rows.length, sl: root.querySelector('#scroller').scrollLeft })`);
  ok(a.ppd === 36 && a.rows === 4 && Math.abs(a.sl - 333) <= 2, 'after a reload: zoom, folded groups and scroll come back', a);
  const b = await inShadow<{ ppd: number; rows: number }>(page, 'b', `({ ppd: GanttViewer.handleOf(el).viewer.debug.state.ppd, rows: GanttViewer.handleOf(el).viewer.debug.state.rows.length })`);
  eq(b, bDefault, 'data-remember=false: the defaults');
  eq(errors, [], 'no page error');
  await close();

  // storage that throws (privacy settings, sandboxed frames): silently no memory
  const t = await open(browser, BLANK, { init: `for (const m of ['getItem', 'setItem']) Storage.prototype[m] = function () { throw new DOMException('denied', 'SecurityError'); };` });
  const st = await mountHTML(t.page, html);
  await t.page.locator('#a #zoomSeg [data-z=day]').click();
  await t.page.waitForTimeout(400);
  eq(st, ['ready', 'ready'], 'without storage the viewers still show');
  eq(t.errors, [], 'and nothing is thrown');
  await t.close();
});

test('Embed: the remembered view belongs to one embed, and only the reader writes it', async ({ browser }) => {
  const { ok, eq } = checks();
  const { page, errors, close } = await open(browser);
  const view = (id: string) => inShadow<{ ppd: number; rows: number }>(page, id, `({ ppd: GanttViewer.handleOf(el).viewer.debug.state.ppd, rows: GanttViewer.handleOf(el).viewer.debug.state.rows.length })`);
  const keys = () => page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('gantt-viewer:')));
  const src = `${PLANS}/v1-sample.gantt.json`;
  // the same plan three times: the defaults, month and all folded, quarter and all folded
  const html = `<div style="width:900px" id="box"><div class="gantt-view" data-src="${src}" id="x"></div>
    <div class="gantt-view" data-src="${src}" data-zoom="month" data-collapsed="all" id="y"></div>
    <div class="gantt-view" data-src="${src}" data-zoom="quarter" data-collapsed="all" data-max-height="300px"></div></div>`;
  await mountHTML(page, html);
  const own = { x: await view('x'), y: await view('y') };
  eq([own.x.ppd, own.y.ppd, own.y.rows], [16, 4.4, 4], 'each embed starts from its own options');
  // what the code does on its own: mounting (its scroll), fitting the height, a new width, setTheme()
  await page.waitForTimeout(700);
  await page.evaluate(() => { document.getElementById('box')!.style.width = '640px'; GanttViewer.handleOf(document.getElementById('x')!)!.setTheme('dark'); });
  await page.waitForTimeout(700);
  eq(await keys(), [], 'nothing is stored without a reader action: mounting, waiting, a new width, setTheme()');
  // the reader folds everything in x and scrolls it
  await page.locator('#x #bCollapse').click();
  await page.locator('#x #scroller').hover();
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(700);
  eq((await keys()).length, 1, 'a reader action stores the view of that embed only');
  // a later embed of the same plan with other options keeps its own first view
  await page.evaluate((p) => {
    const el = document.createElement('div');
    el.setAttribute('data-src', p);
    el.setAttribute('data-zoom', 'quarter');
    el.setAttribute('data-collapsed', 'none');
    el.id = 'z';
    document.getElementById('box')!.append(el);
    return GanttViewer.mount(el).ready;
  }, src);
  const z = await view('z');
  ok(z.ppd === 1.7 && z.rows > 4, 'an embed mounted after another one was used: its own options, not that view', z);
  eq(await view('y'), own.y, 'and the other embeds are unchanged');
  // after a reload: x finds the reader's view, y and the others their options
  await page.reload();
  await mountHTML(page, html);
  const x2 = await view('x');
  ok(x2.rows === 4 && x2.ppd === 16, 'after a reload, the embed the reader used finds its view (all folded)', x2);
  eq(await view('y'), own.y, 'and only that embed: the others start from their options');
  eq(errors, [], 'no page error');
  await close();
});

test('Embed: printing shows the whole plan, light, in slices', async ({ browser }) => {
  const { ok, eq } = checks();
  const { page, errors, close } = await open(browser, BLANK, { colorScheme: 'dark' });
  await mountHTML(page, `<p>Above</p><div class="gantt-view" id="a" data-src="${PLANS}/v1-sample.gantt.json" data-max-height="250px" data-theme="dark"></div><p>Below</p>`);
  ok(await inShadow(page, 'a', `el.hasAttribute('data-gv-dark')`), 'the viewer is dark on screen');
  // browsers fire beforeprint for window.print(); Playwright's emulated print media does not
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  const pr = await inShadow<{ svgs: number; rows: number; live: string; box: string; h: number; bg: string[]; w: number[] }>(page, 'a', `({
    svgs: root.querySelectorAll('.gv-print svg').length,
    rows: GanttViewer.handleOf(el).viewer.debug.state.rows.length,
    live: getComputedStyle(root.querySelector('.gv-box')).display,
    box: getComputedStyle(root.querySelector('.gv-print')).display,
    h: el.getBoundingClientRect().height,
    bg: [...root.querySelectorAll('.gv-print svg > rect:first-of-type, .gv-print svg rect.bg')].slice(0, 2).map((r) => getComputedStyle(r).fill),
    w: [...root.querySelectorAll('.gv-print svg')].map((s) => Math.round(s.getBoundingClientRect().width)),
  })`);
  ok(pr.svgs >= 1 && pr.live === 'none' && pr.box !== 'none', 'in print: the live view is hidden, the printed images shown', pr);
  ok(pr.h > 250, 'the printed viewer is not cut at its screen height', pr);
  ok(pr.w.every((w) => w <= 1200), 'each slice fits the page width', pr.w);
  const svg = await inShadow<string>(page, 'a', `root.querySelector('.gv-print').innerHTML`);
  ok(!/#171b22|#e7eaf0/i.test(svg), 'printed light, though the viewer is dark (no dark surface or text colour)');
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  eq(await inShadow(page, 'a', `[root.querySelectorAll('.gv-print svg').length, el.hasAttribute('data-gv-printing')]`), [0, false], 'after printing, the images are removed');
  eq(errors, [], 'no page error');
  await close();
});

test('Embed: under a Content-Security-Policy', async ({ browser }) => {
  const { ok, eq } = checks();
  for (const [page_, strict] of [['csp', false], ['csp-strict', true]] as const) {
    const { page, errors, close } = await open(browser, `${ORIGIN}/tests/embed/${page_}.html`);
    await page.waitForFunction(() => window.GanttViewer && GanttViewer.mountedHandles()[0]?.state === 'ready', null, { timeout: 10_000 }).catch((): void => undefined);
    const r = await page.evaluate(() => ({
      state: GanttViewer.mountedHandles()[0]?.state,
      violations: [...new Set((window as unknown as { cspViolations: string[] }).cspViolations.map((v) => v.split(' ')[0]))],
      rowTops: [...document.getElementById('v1')!.shadowRoot!.querySelectorAll('#gridRows .row')].slice(0, 2).map((x) => Math.round(x.getBoundingClientRect().top)),
    }));
    if (!strict) {
      eq([r.state, r.violations], ['ready', []], `script-src 'self', style-src 'self' plus style attributes: no violation`);
      ok(r.rowTops[0] !== r.rowTops[1], 'and the rows are laid out', r.rowTops);
    } else {
      measure('CSP without style attributes', r);
      ok(r.state === 'ready', 'without style attributes the viewer still mounts (the layout breaks: documented)', r);
    }
    // the browser logs each refused style attribute as a console error under the strict policy
    eq(errors.filter((e) => !strict || !/Content.Security.Policy/i.test(e)), [], `${page_}: no page error (no eval or inline script needed)`);
    await close();
  }
});

test('Standalone page: ?src, options, refused sources, opening a file', async ({ browser }) => {
  const { ok, eq } = checks();
  const PAGE = `${ORIGIN}/dist/gantt-viewer.html`;
  const st = async (p: Page) => {
    await p.waitForFunction(() => window.ganttPage?.handle?.state && window.ganttPage.handle.state !== 'loading', null, { timeout: 10_000 });
    return p.evaluate(() => {
      const h = window.ganttPage.handle!;
      const root = h.element.shadowRoot!;
      return { state: h.state, title: document.title, lang: h.viewer?.lang ?? null, theme: h.viewer?.theme ?? null, ppd: h.viewer?.debug.state.ppd ?? null, text: h.viewer ? '' : root.textContent!.trim(), h: Math.round(h.element.getBoundingClientRect().height), toolbar: h.viewer ? getComputedStyle(root.querySelector('#topbar')!).display : '' };
    });
  };
  let o = await open(browser, `${PAGE}?src=${encodeURIComponent(`${PLANS}/v1-sample.gantt.json`)}&lang=fr&theme=dark&zoom=month&toolbar=false`);
  let r = await st(o.page);
  eq([r.state, r.title, r.lang, r.theme, r.ppd, r.h, r.toolbar], ['ready', 'Refonte du portail client — Gantry', 'fr', 'dark', 4.4, 800, 'none'], '?src= with lang, theme, zoom, toolbar: full window');
  eq(o.errors, [], 'no page error');
  await o.close();

  for (const [src, what] of [['javascript:alert(document.domain)', 'javascript:'], ['data:application/json,{"format":"gantt-planner","version":2,"tasks":[]}', 'data:'], ['blob:http://127.0.0.1:8931/x', 'blob:'], ['file:///C:/Windows/win.ini', 'file:']] as const) {
    o = await open(browser, `${PAGE}?src=${encodeURIComponent(src)}`);
    let dialogs = 0;
    o.page.on('dialog', (d) => { dialogs++; void d.dismiss(); });
    r = await st(o.page);
    ok(r.state === 'error' && /refused/.test(r.text) && dialogs === 0, `?src=${what} is refused, never run or read`, r);
    eq(o.errors, [], `${what}: no page error`);
    await o.close();
  }

  // cross-origin without CORS: the browser blocks it, the page says so
  o = await open(browser, `${PAGE}?src=${encodeURIComponent('http://localhost:8931/tests/embed/plans/small.gantt.json')}`);
  r = await st(o.page);
  ok(r.state === 'error' && /network|reach|load/i.test(r.text), 'another origin without CORS: a network error message', r);
  await o.close();

  // no src: the landing; open a file, drop a file
  o = await open(browser, PAGE);
  eq(await o.page.evaluate(() => [document.getElementById('landing')!.hidden, document.getElementById('plan')!.hidden, document.title]), [false, true, 'Gantry plan viewer'], 'without src: the open/drop screen');
  await o.page.setInputFiles('#lFile', join(ROOT, 'tests', 'embed', 'plans', 'small.gantt.json'));
  r = await st(o.page);
  eq([r.state, r.title], ['ready', 'Corpus — Gantry'], 'opening a local file shows it');
  const dropped = readFileSync(join(ROOT, 'tests', 'fixtures', 'format', 'v1', 'sample.gantt.json'), 'utf8');
  await o.page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'plan.gantt.json', { type: 'application/json' }));
    for (const type of ['dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, dropped);
  await o.page.waitForTimeout(400);
  r = await st(o.page);
  eq([r.state, r.title], ['ready', 'Refonte du portail client — Gantry'], 'dropping a file replaces it');
  eq(o.errors, [], 'no page error (files)');
  await o.close();
});

test('Embed: data-src paths resolve against configure(), data-base, the meta element, else the page', async ({ browser }) => {
  const { eq } = checks();
  const { page, errors, close } = await open(browser);
  const r = await page.evaluate(async () => {
    const out: Record<string, string> = {};
    const tryOne = async (label: string, setup: () => HTMLElement) => {
      const el = setup();
      const h = GanttViewer.mount(el);
      await h.ready;
      out[label] = h.state + ' ' + (h.viewer?.name ?? '');
      h.destroy();
      el.remove();
    };
    const main = document.getElementById('main')!;
    const view = (src: string) => Object.assign(document.createElement('div'), { className: 'gantt-view' }) as HTMLElement & { dataset: DOMStringMap };
    // the page is /tests/embed/blank.html: "plans/small.gantt.json" is next to it
    await tryOne('page URL', () => { const el = view(''); el.dataset.src = 'plans/small.gantt.json'; main.append(el); return el; });
    const meta = Object.assign(document.createElement('meta'), { name: 'gantt-viewer-base', content: '/tests/embed/plans/' });
    document.head.append(meta);
    await tryOne('meta', () => { const el = view(''); el.dataset.src = 'small.gantt.json'; main.append(el); return el; });
    GanttViewer.configure({ base: '/tests/' });
    await tryOne('configure', () => { const el = view(''); el.dataset.src = 'embed/plans/small.gantt.json'; main.append(el); return el; });
    await tryOne('data-base', () => { const box = document.createElement('section'); box.dataset.base = '/tests/embed/'; const el = view(''); el.dataset.src = 'plans/small.gantt.json'; box.append(el); main.append(box); return el; });
    GanttViewer.configure({ base: null });
    meta.remove();
    return out;
  });
  eq(r, { 'page URL': 'ready Corpus', meta: 'ready Corpus', configure: 'ready Corpus', 'data-base': 'ready Corpus' }, 'each way of setting the base, in order of precedence');
  eq(errors, [], 'no page error');
  await close();
});

test('Standalone page in a sandboxed iframe (the documented snippet)', async ({ browser }) => {
  const { eq } = checks();
  const { page, errors, close } = await open(browser, `${ORIGIN}/tests/embed/iframe.html`);
  const frame = page.frameLocator('#f1');
  await frame.locator('#plan').waitFor({ state: 'visible' });
  const f = page.frames().find((x) => x.url().includes('gantt-viewer.html'))!;
  await f.waitForFunction(() => window.ganttPage?.handle?.state === 'ready', null, { timeout: 10_000 });
  eq(await f.evaluate(() => [window.ganttPage.handle!.viewer!.name, window.ganttPage.handle!.viewer!.lang, Math.round(window.ganttPage.handle!.element.getBoundingClientRect().height)]), ['Refonte du portail client', 'en', 480], 'the plan fills the iframe');
  eq(errors, [], 'no page error');
  await close();
});

test('Standalone page and dist files: no network request from file://', async ({ browser }) => {
  const { eq } = checks();
  for (const file of ['gantt.html', 'gantt-viewer.html']) {
    const ctx = await browser.newContext({ colorScheme: 'light', locale: 'en-US' });
    const page = await ctx.newPage();
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // the page's own URL as the browser reports it (file:///D:/… on Windows, file:///home/… on Linux)
    const url = pathToFileURL(join(ROOT, 'dist', file)).href;
    await page.goto(url);
    await page.waitForTimeout(500);
    eq(requests.filter((u) => u !== url && !u.startsWith('data:') && !u.startsWith('blob:')), [], `dist/${file}: no request but the page itself`);
    eq(errors, [], `dist/${file}: no page error`);
    await ctx.close();
  }
});

test('Validation CLI: valid, invalid, cyclic, newer, --format of a v1 file, --check', async () => {
  const { ok, eq } = checks();
  const cli = join(ROOT, 'dist', 'gantt-validate.mjs');
  const run = (args: string[], cwd = ROOT) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
    } catch (e) {
      const x = e as { status: number; stdout: string; stderr: string };
      return { code: x.status, out: x.stdout + x.stderr };
    }
  };
  let r = run(['tests/embed/plans/small.gantt.json', 'tests/fixtures/format/v1/sample.gantt.json']);
  ok(r.code === 0 && /2 of 2 files valid/.test(r.out), 'valid files: exit 0', r);
  r = run(['tests/embed/plans/*.gantt.json']);
  ok(r.code === 1 && /FAIL tests\/embed\/plans\/cycle\.gantt\.json: .*loop/.test(r.out) && /FAIL tests\/embed\/plans\/bad-json\.gantt\.json: .*JSON/.test(r.out) && /FAIL tests\/embed\/plans\/newer\.gantt\.json: .*version 5/.test(r.out) && /2 of 5 files valid/.test(r.out), 'a glob: each failure named with its file and reason, exit 1', r);
  r = run(['tests/fixtures/**/dependency-*.gantt.json', '--lang', 'fr']);
  ok(r.code === 1 && /boucle de dépendances/.test(r.out) && /dependency-unknown-task/.test(r.out), '** globs and French messages', r);
  // milestone 6: one version, from package.json
  const version = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;
  r = run(['--version']);
  eq([r.code, r.out.trim()], [0, `gantt-validate (Gantry) ${version}, file format 4.0`], '--version prints the package version');
  // each shipped file travels alone: it names the product, its version and the licence
  for (const file of ['gantt.html', 'gantt-viewer.html', 'gantt-viewer.js', 'gantt-validate.mjs']) {
    const head = readFileSync(join(ROOT, 'dist', file), 'utf8').slice(0, 400);
    ok(head.includes(`${file}: Gantry ${version}. Copyright (c) 2026 Quentin Baradat. Released under the MIT License`), `dist/${file} starts with its licence banner`, head.slice(0, 200));
  }
  r = run(['nope/*.json']);
  ok(r.code === 1 && /no file matches/.test(r.out), 'a pattern that matches nothing fails', r);
  r = run(['--bogus']);
  eq(r.code, 2, 'an unknown option: usage, exit 2');

  const dir = mkdtempSync(join(tmpdir(), 'gantt-validate-'));
  try {
    const f = join(dir, 'old.gantt.json');
    copyFileSync(join(ROOT, 'tests', 'fixtures', 'format', 'v1', 'sample.gantt.json'), f);
    r = run(['--check', f]);
    ok(r.code === 1 && /not in canonical form/.test(r.out), '--check: a format 1 file is valid but not canonical', r);
    r = run(['--format', f]);
    ok(r.code === 0 && /rewritten/.test(r.out), '--format rewrites it', r);
    const doc = JSON.parse(readFileSync(f, 'utf8'));
    eq([doc.format, doc.version, doc.tasks.length], ['gantt-planner', 4, 22], 'as format 4, nothing lost');
    r = run(['--check', f]);
    eq(r.code, 0, 'then --check passes');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
