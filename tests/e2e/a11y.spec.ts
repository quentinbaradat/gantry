// Not a legacy section (milestone 6): accessibility. axe-core over the viewer, the standalone
// page and the editor; the viewer and the editor by keyboard only; the structure assistive
// technology reads; live regions, reduced motion, 200% zoom and the token contrast guard.
// docs/ACCESSIBILITY.md says what this covers and what it does not. The reporter counts these
// checks apart.
import { test, type Browser, type Page } from '@playwright/test';
import { join } from 'node:path';
import { checks, fresh, measure } from './helpers';

test.skip(!!process.env.GANTT_URL, 'accessibility checks use the bundles built from the current sources');

const AXE = join(import.meta.dirname, '..', '..', 'node_modules', 'axe-core', 'axe.min.js');
const ORIGIN = 'http://127.0.0.1:8931';
const BLANK = `${ORIGIN}/tests/embed/blank.html`;
const PLAN = '/integrations/mkdocs/example/docs/plans/customer-portal.gantt.json';
const ignore = (): void => undefined;

interface Violation {
  id: string;
  impact: string | null;
  nodes: string[];
}
/** axe-core's violations (WCAG 2.1 A and AA rules, and its best practices) in `include` (default: the page). */
async function axe(page: Page, include?: string): Promise<Violation[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async (inc) => {
    const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; impact: string | null; nodes: { target: unknown }[] }[] }> } }).axe;
    const r = await ax.run(inc ? { include: [[inc]] } : document, { resultTypes: ['violations'] });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => JSON.stringify(n.target)) }));
  }, include);
}

async function openViewer(browser: Browser, o: { colorScheme?: 'light' | 'dark'; width?: number; height?: number; scale?: number; reducedMotion?: 'reduce' | 'no-preference'; html?: string } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: o.width ?? 1280, height: o.height ?? 800 },
    deviceScaleFactor: o.scale ?? 1,
    colorScheme: o.colorScheme ?? 'light',
    reducedMotion: o.reducedMotion ?? 'no-preference',
    locale: 'en-US',
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BLANK);
  await page.evaluate(async (h) => {
    document.getElementById('main')!.innerHTML = h;
    await Promise.all(GanttViewer.mountAll().map((x) => x.ready));
  }, o.html ?? `<button id="before">before</button><div class="gantt-view" id="a" data-lang="en" data-src="${PLAN}" data-download="true"></div><button id="after">after</button>`);
  return { ctx, page, errors };
}

/** The element that has the focus, through shadow roots: its id (or text) and whether a focus ring shows. */
const focused = (page: Page) =>
  page.evaluate(() => {
    let a: Element | null = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    if (!a) return null;
    const cs = getComputedStyle(a);
    const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
    return { id: a.id || (a as HTMLElement).dataset?.z || a.textContent!.trim().slice(0, 20), ring, inViewer: !!a.getRootNode() && (a.getRootNode() as ShadowRoot).host?.id === 'a' };
  });

test('Accessibility: axe-core finds nothing in the viewer, the standalone page and the editor', async ({ browser }) => {
  const { eq } = checks();
  const found: Record<string, string[]> = {};
  const note = (state: string, v: Violation[]) => {
    found[state] = v.map((x) => `${x.id} (${x.impact}): ${x.nodes.slice(0, 3).join(' ')}`);
    eq(found[state], [], `axe: ${state}`);
  };
  // the viewer: only its element (the test page around it is not ours)
  for (const scheme of ['light', 'dark'] as const) {
    const { ctx, page, errors } = await openViewer(browser, {
      colorScheme: scheme,
      html: `<div class="gantt-view" id="a" data-lang="en" data-src="${PLAN}" data-download="true"></div><div class="gantt-view" id="e" data-lang="en" data-src="/missing.gantt.json"></div><div class="gantt-view" id="g" data-lang="en" data-src="${PLAN}" data-grid="false"></div>`,
    });
    note(`viewer, ${scheme}`, await axe(page, '#a'));
    note(`viewer error state, ${scheme}`, await axe(page, '#e'));
    note(`viewer without the grid, ${scheme}`, await axe(page, '#g'));
    await page.locator('#a #gridBody .row').nth(1).click();
    await page.locator('#a #bDetails').click();
    await page.waitForTimeout(150);
    note(`viewer details panel, ${scheme}`, await axe(page, '#a'));
    await page.evaluate(() => { Element.prototype.requestFullscreen = function () { return Promise.reject(new Error('denied')); }; });
    await page.locator('#a #bFull').click();
    await page.waitForTimeout(150);
    note(`viewer full screen, ${scheme}`, await axe(page, '#a'));
    eq(errors, [], `no page error (${scheme})`);
    await ctx.close();
  }
  // the standalone page: the whole page is ours
  const ctx = await browser.newContext({ locale: 'en-US' });
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/dist/gantt-viewer.html`);
  await page.waitForTimeout(200);
  note('standalone page, landing', await axe(page));
  await page.goto(`${ORIGIN}/dist/gantt-viewer.html?src=${PLAN}`);
  await page.waitForFunction(() => window.ganttPage?.handle?.state === 'ready');
  note('standalone page, a plan', await axe(page));
  await page.goto(`${ORIGIN}/dist/gantt-viewer.html?src=/missing.gantt.json`);
  await page.waitForFunction(() => window.ganttPage?.handle?.state === 'error');
  note('standalone page, an error', await axe(page));
  await ctx.close();

  // the editor: the whole page
  for (const scheme of ['light', 'dark'] as const) {
    const { ctx: ec, page: ep } = await fresh(browser);
    if (scheme === 'dark') await ep.emulateMedia({ colorScheme: 'dark' });
    await ep.waitForTimeout(100);
    note(`editor, ${scheme}`, await axe(ep));
    await ep.locator('#gridRows .row').nth(2).click();
    await ep.locator('#bDetails').click();
    await ep.waitForTimeout(100);
    note(`editor task panel, ${scheme}`, await axe(ep));
    await ep.locator('#projName').click();
    await ep.waitForTimeout(100);
    note(`editor project panel, ${scheme}`, await axe(ep));
    await ep.locator('#bMarkers').click();
    await ep.waitForTimeout(100);
    note(`editor markers panel, ${scheme}`, await axe(ep));
    await ep.locator('#mkList .mk-t').first().click().catch(ignore);
    await ep.waitForTimeout(100);
    note(`editor marker panel, ${scheme}`, await axe(ep));
    await ep.keyboard.press('Escape');
    await ep.locator('#bExport').click();
    await ep.waitForTimeout(100);
    // the menu is placed over the page, outside its landmarks: axe's "region" best practice
    note(`editor export menu, ${scheme}`, (await axe(ep)).filter((v) => !(v.id === 'region' && v.nodes.every((n) => n.includes('.menu')))));
    await ep.keyboard.press('Escape');
    await ep.locator('#bHelp').click();
    await ep.waitForTimeout(100);
    note(`editor help dialog, ${scheme}`, await axe(ep));
    await ep.keyboard.press('Escape');
    await ep.evaluate(() => { ganttApp.project.name = 'Changed'; ganttApp.reindex(); });
    await ep.locator('#bNew').click();
    await ep.waitForTimeout(100);
    note(`editor unsaved-changes dialog, ${scheme}`, await axe(ep));
    await ep.keyboard.press('Escape');
    await ec.close();
  }
  measure('axe-core states checked', Object.keys(found).length);
});

test('Accessibility: the viewer by keyboard only', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page, errors } = await openViewer(browser);
  await page.evaluate(() => { Element.prototype.requestFullscreen = function () { return Promise.reject(new Error('denied')); }; });
  // Does this browser put links in the Tab order? Safari and WebKit on Windows leave them out
  // by default ("Press Tab to highlight each item"); WebKit on Linux and the others keep them.
  // The download button is a link (<a download>), so it is reached exactly when links are.
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="tl"><button id="tl1">a</button><a id="tl2" href="#x">b</a></div>'));
  await page.focus('#tl1');
  await page.keyboard.press('Tab');
  const tabsToLinks = (await page.evaluate(() => document.activeElement?.id)) === 'tl2';
  await page.evaluate(() => document.getElementById('tl')!.remove());
  await page.focus('#before');
  // Tab order: every toolbar action, then the chart, then out to the page (no trap)
  const order: string[] = [];
  const noRing: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const f = await focused(page);
    if (!f) break;
    if (f.id === 'after') break;
    order.push(f.id);
    if (!f.ring) noRing.push(f.id);
  }
  eq(order, ['search', 'bFilter', 'bCollapse', 'bExpand', 'day', 'week', 'month', 'quarter', 'bFit', 'bToday', 'bDetails', 'bPng', 'bJson', 'bTheme', 'bFull', 'scroller'].filter((x) => tabsToLinks || x !== 'bJson'), 'Tab reaches every action in reading order, then the chart, then leaves the viewer');
  measure('the browser puts links in the Tab order', tabsToLinks);
  eq(noRing, [], 'every focused control shows a focus ring');
  // operate the actions with Enter and Space
  const ppd = () => page.evaluate(() => GanttViewer.handleOf(document.getElementById('a')!)!.viewer!.debug.state.ppd);
  await page.locator('#a [data-z="month"]').focus();
  await page.keyboard.press('Enter');
  eq(await ppd(), 4.4, 'Enter on "Month" zooms');
  await page.locator('#a #bCollapse').focus();
  await page.keyboard.press('Space');
  const rows = () => page.evaluate(() => GanttViewer.handleOf(document.getElementById('a')!)!.viewer!.debug.state.rows.length);
  const folded = await rows();
  await page.locator('#a #bExpand').focus();
  await page.keyboard.press('Space');
  ok(folded < (await rows()), 'Space on "collapse all" and "expand all" fold and unfold', [folded, await rows()]);
  await page.locator('#a #bTheme').focus();
  await page.keyboard.press('Enter');
  eq(await page.evaluate(() => document.getElementById('a')!.shadowRoot!.querySelector('.gantt')!.getAttribute('data-theme')), 'dark', 'Enter on the theme button switches the theme');
  await page.keyboard.press('Enter');
  await page.locator('#a #search').focus();
  await page.keyboard.type('workshop');
  ok((await rows()) < folded + 20 && (await rows()) > 0, 'typing in the search box filters', await rows());
  await page.keyboard.press('Escape');
  await page.locator('#a #search').fill('');

  // the chart: arrows select, Enter shows the details, Escape closes the innermost thing
  await page.locator('#a #scroller').focus();
  const sel = () => page.evaluate(() => [...GanttViewer.handleOf(document.getElementById('a')!)!.viewer!.debug.state.sel]);
  await page.keyboard.press('ArrowDown');
  eq((await sel()).length, 1, 'Down in the chart with nothing selected selects the first row in view');
  const first = (await sel())[0];
  await page.keyboard.press('ArrowDown');
  ok((await sel())[0] !== first, 'Down again: the next row');
  await page.keyboard.press('ArrowUp');
  eq(await sel(), [first], 'Up: back');
  // the first row is a group: left folds it, right unfolds it
  const expanded = () => page.evaluate((id) => document.getElementById('a')!.shadowRoot!.querySelector(`#gridRows .row[data-id="${id}"] .tw`)?.getAttribute('aria-expanded'), first);
  await page.keyboard.press('ArrowLeft');
  eq(await expanded(), 'false', 'Left folds the selected group (its button says so)');
  await page.keyboard.press('ArrowRight');
  eq(await expanded(), 'true', 'Right unfolds it');
  await page.keyboard.press('p');
  eq(await page.evaluate(() => GanttViewer.handleOf(document.getElementById('a')!)!.viewer!.debug.state.pinRows.length), 1, 'P pins the selected row');
  await page.keyboard.press('p');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const panelOpen = () => page.evaluate(() => document.getElementById('a')!.shadowRoot!.querySelector('#panel')!.classList.contains('open'));
  ok(await panelOpen(), 'Enter opens the details panel');
  eq((await focused(page))?.id, 'scroller', 'the focus stays in the chart (the panel follows the selection)');
  // into the panel and back out
  await page.keyboard.press('Tab');
  const inPanel = await focused(page);
  ok(['panelClose', 'panelBody'].includes(inPanel?.id ?? ''), 'Tab goes on into the panel', inPanel);
  await page.keyboard.press('Escape');
  ok(!(await panelOpen()), 'Escape in the panel closes it');
  eq((await focused(page))?.id, 'scroller', 'and the focus returns to what opened it');
  await page.keyboard.press('Escape');
  eq(await sel(), [], 'Escape then clears the selection');
  // the panel opened from its button: the focus returns to the button
  await page.keyboard.press('ArrowDown');
  await page.locator('#a #bDetails').focus();
  await page.keyboard.press('Enter');
  await page.locator('#a #panelClose').focus();
  await page.keyboard.press('Enter');
  eq((await focused(page))?.id, 'bDetails', 'the close button: the focus returns to the details button');

  // full screen by keyboard, and out again; Tab is not trapped inside
  await page.locator('#a #bFull').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.getElementById('a')!.classList.contains('gv-full')), 'Enter on the full-screen button');
  const seen = new Set<string>();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    seen.add((await focused(page))?.id ?? '');
  }
  ok(seen.has('scroller') && seen.size > 5, 'in full screen, Tab goes through the viewer (no trap)', [...seen]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  ok(!(await page.evaluate(() => document.getElementById('a')!.classList.contains('gv-full'))), 'Escape leaves full screen');
  eq(errors, [], 'no page error');
  await ctx.close();
});

test('Accessibility: what assistive technology reads, live regions, reduced motion, 200% zoom, token contrast', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await openViewer(browser);
  const s = await page.evaluate(() => {
    const r = document.getElementById('a')!.shadowRoot!;
    const sheet = r.querySelector('#sheet')!;
    const rows = [...r.querySelectorAll('#gridRows [role="row"]')];
    return {
      role: sheet.getAttribute('role'),
      label: sheet.getAttribute('aria-label'),
      count: sheet.getAttribute('aria-rowcount'),
      heads: [...r.querySelectorAll('[role="columnheader"]')].map((h) => h.textContent!.trim()),
      firstIndex: rows[0]?.getAttribute('aria-rowindex'),
      rowheaders: rows.slice(0, 8).map((x) => x.querySelector('[role="rowheader"]')!.textContent!.trim()),
      hidden: ['#chartWrap', '#hdrWrap', '#pinGrid', '#pinWrap'].map((q) => r.querySelector(q)!.getAttribute('aria-hidden')),
      tabbableInRows: r.querySelectorAll('#gridRows button:not([tabindex="-1"])').length,
      region: [r.querySelector('.gantt')!.getAttribute('role'), r.querySelector('.gantt')!.getAttribute('aria-label')],
      toasts: r.querySelector('#toasts')!.getAttribute('aria-live'),
    };
  });
  eq([s.role, s.label, s.count], ['table', 'Tasks', '23'], 'the grid is a table named "Tasks", with the count of all its rows (header included)');
  eq(s.heads, ['No.', 'Task', 'Owner', 'Start', 'End', 'Duration'], 'column headers');
  eq(s.firstIndex, '2', 'drawn rows carry their index (the table is drawn in windows)');
  ok(s.rowheaders.includes('Scoping note, Progress 100 %') || s.rowheaders.some((x) => /Progress \d+ %/.test(x)), 'a task row is headed by its name and progress', s.rowheaders);
  ok(s.rowheaders.some((x) => /, Milestone$/.test(x)) && s.rowheaders.some((x) => /, Group/.test(x)), 'milestones and groups say so', s.rowheaders);
  eq(s.hidden, ['true', 'true', 'true', 'true'], 'the chart drawing and the pinned copies are hidden from assistive technology (the table has the same facts)');
  eq(s.tabbableInRows, 0, 'the row buttons stay out of the Tab order (keys do the same)');
  eq(s.region, ['region', 'Plan: Customer portal redesign'], 'the viewer is a region named after the plan');
  eq(s.toasts, 'polite', 'toasts are announced');
  measure('aria snapshot (first lines)', (await page.locator('#a #sheet').ariaSnapshot()).split('\n').slice(0, 12));

  // live region: an error is announced, a reload announces the plan
  await page.evaluate(async () => {
    const d = document.createElement('div');
    d.className = 'gantt-view';
    d.id = 'e';
    d.dataset.lang = 'en';
    d.dataset.src = '/missing.gantt.json';
    document.getElementById('main')!.append(d);
    await GanttViewer.mount(d).ready;
  });
  ok(/could not be loaded|404|not found/i.test(await page.evaluate(() => document.getElementById('e')!.shadowRoot!.querySelector('.gv-live')!.textContent!)), 'an error goes to the live region', await page.evaluate(() => document.getElementById('e')!.shadowRoot!.querySelector('.gv-live')!.textContent));
  eq(await page.evaluate(() => [document.getElementById('a')!.shadowRoot!.querySelector('.gv-live')!.getAttribute('aria-live'), document.getElementById('a')!.shadowRoot!.querySelector('.gv-live')!.textContent]), ['polite', ''], 'a page load does not announce each plan');
  await page.evaluate(() => GanttViewer.handleOf(document.getElementById('a')!)!.reload());
  eq(await page.evaluate(() => document.getElementById('a')!.shadowRoot!.querySelector('.gv-live')!.textContent), 'Plan: Customer portal redesign', 'a reload announces the plan');
  await ctx.close();

  // reduced motion
  const rm = await openViewer(browser, { reducedMotion: 'reduce' });
  eq(await rm.page.evaluate(() => getComputedStyle(document.getElementById('a')!.shadowRoot!.querySelector('.seg button')!).transitionDuration), '0s', 'prefers-reduced-motion: no transition');
  await rm.ctx.close();

  // 200% zoom: a 1280 x 800 window at 200% is a 640 x 400 CSS viewport
  const z = await openViewer(browser, { width: 640, height: 400, scale: 2 });
  const zz = await z.page.evaluate(() => {
    const r = document.getElementById('a')!.shadowRoot!;
    const bar = r.querySelector('#topbar')!.getBoundingClientRect();
    const ctl = [...r.querySelectorAll<HTMLElement>('#topbar button, #topbar a.btn, #topbar input')].filter((x) => !x.closest('[hidden]') && x.getClientRects().length);
    return {
      out: ctl.filter((x) => { const b = x.getBoundingClientRect(); return b.right > bar.right + 0.5 || b.left < bar.left - 0.5; }).map((x) => x.id),
      clipped: [...r.querySelectorAll<HTMLElement>('#gridRows .c')].filter((x) => x.scrollHeight > x.clientHeight + 1).length,
      page: document.documentElement.scrollWidth <= innerWidth,
    };
  });
  ok(zz.out.length === 0 && zz.clipped === 0 && zz.page, '200% zoom: every control on screen, no cell clipped vertically, no sideways page scroll', zz);
  await z.ctx.close();

  // the contrast guard: a site palette with a pale accent and pale secondary text
  const g = await openViewer(browser, {
    html: `<div style="--gantt-min-contrast:4.5;--gantt-surface:#ffffff;--gantt-text:#212121;--gantt-accent:#ffeb3b;--gantt-muted:rgba(0,0,0,0.3)"><div class="gantt-view" id="a" data-lang="en" data-src="${PLAN}" data-theme="light"></div></div>`,
  });
  const cr = await g.page.evaluate(() => {
    const r = document.getElementById('a')!.shadowRoot!;
    const hex = (v: string) => { const m = v.match(/[\d.]+/g)!.map(Number); return m; };
    const L = (c: number[]) => { const v = c.slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!; };
    const ratio = (a: string, b: string) => { const x = L(hex(a)), y = L(hex(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const bg = getComputedStyle(r.querySelector('#scroller')!).backgroundColor;
    const on = getComputedStyle(r.querySelector('.seg button.on')!).color;
    const muted = getComputedStyle(r.querySelector('#gridRows .c-start')!).color;
    return { accent: +ratio(on, 'rgb(255,255,255)').toFixed(2), muted: +ratio(muted, 'rgb(250,250,250)').toFixed(2), bg };
  });
  ok(cr.accent >= 4.5 && cr.muted >= 4.4, 'tokens with too little contrast are taken toward the text colour (4.5:1)', cr);
  measure('contrast after the guard (accent, muted)', cr);
  await g.ctx.close();
});

test('Accessibility: the editor by keyboard (menus, dialogs, panels)', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  const active = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('data-a') || document.activeElement?.tagName);
  // the export menu
  await page.focus('#bExport');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  eq([await active(), await page.getAttribute('#bExport', 'aria-expanded')], ['png', 'true'], 'Enter opens the export menu on its first item');
  await page.keyboard.press('ArrowDown');
  eq(await active(), 'xlsx', 'Down moves through the items');
  await page.keyboard.press('End');
  eq(await active(), 'print', 'End: the last');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  eq([await page.locator('.menu').count(), await active(), await page.getAttribute('#bExport', 'aria-expanded')], [0, 'bExport', 'false'], 'Escape closes it; the focus returns to the button');
  // help with ?
  await page.focus('#scroller');
  await page.keyboard.press('?');
  await page.waitForTimeout(50);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#modalBack')!).display === 'flex'), '? opens the help');
  ok((await page.locator('#modal .keys kbd').count()) > 20, 'the help lists the shortcuts');
  ok(/^Gantry \d+\.\d+\.\d+.* · format de fichier 4 · licence MIT$/.test((await page.locator('#modal .hint').textContent()) ?? ''), 'and the version (package.json) and file format', await page.locator('#modal .hint').textContent());
  await page.keyboard.press('Escape');
  eq(await active(), 'scroller', 'Escape closes it; the focus returns');
  // the task panel: a row from the chart, Enter, fields named by their labels, Escape back
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const named = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#panelBody input:not([type=date]):not([type=radio]), #panelBody select, #panelBody textarea')].filter((x) => x.offsetParent).map((x) => (x as HTMLInputElement).labels?.[0]?.textContent || x.getAttribute('aria-label') || (x.getAttribute('aria-labelledby') ? document.getElementById(x.getAttribute('aria-labelledby')!)?.textContent : '') || ''));
  ok(named.length > 4 && named.every(Boolean), 'every field of the task panel has a name', named);
  await page.focus('#panelBody input[data-f="name"]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  eq([await page.evaluate(() => document.querySelector('#panel')!.classList.contains('open')), await active()], [true, 'panelClose'], 'Escape in a panel field leaves the field, the focus stays in the panel');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  eq([await page.evaluate(() => document.querySelector('#panel')!.classList.contains('open')), await active()], [false, 'scroller'], 'a second Escape closes the panel; the focus returns to the chart');
  // a group folds with Ctrl+arrows (the arrows move tasks in the editor)
  await page.evaluate(() => { ganttApp.state.sel = new Set(['g1']); ganttApp.reindex(); });
  const collapsed = () => page.evaluate(() => !!ganttApp.project.tasks.find((t: { id: string }) => t.id === 'g1')!.collapsed);
  await page.keyboard.press('Control+ArrowLeft');
  ok(await collapsed(), 'Ctrl+Left folds the selected group');
  await page.keyboard.press('Control+ArrowRight');
  ok(!(await collapsed()), 'Ctrl+Right unfolds it');
  await ctx.close();
});
