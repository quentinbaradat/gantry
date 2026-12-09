// Not a legacy section (milestone 3, part two): checks added with the TypeScript editor.
// - Working-days mode: a drag move (and a keyboard nudge) shifts by calendar days. This is
//   the shipped behaviour, pinned here (a decision of milestone 3), not a fix.
// - The editor inside an offset, transformed and `contain`ed container (tests/pages/framed):
//   menus, popovers and drag feedback are placed from the instance, and a drag released
//   outside the instance still commits.
// The reporter counts these checks apart from the legacy sections.
import { test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checks, drag, ensureVisible, fresh, ppd, task, zone } from './helpers';

const ROOT = join(import.meta.dirname, '..', '..');
type B = { l: number; t: number; w: number; h: number; x: number; y: number };
const box = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return null;
    const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel) as Promise<B | null>;

test('Working days: a drag move is a calendar shift', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  await page.evaluate(() => { ganttApp.project.settings.workingDays = true; ganttApp.reindex(); });
  await page.click('#zoomSeg [data-z=day]'); await page.waitForTimeout(60);
  await ensureVisible(page, 't22');
  const a = await task(page, 't22'), p = await ppd(page);
  const wd = (s: number, e: number) => page.evaluate(([x, y]) => ganttApp.dates.workdays(x, y), [s, e]) as Promise<number>;
  const z = await zone(page, 't22', 'move');
  await drag(page, z, { x: z.x + 5 * p, y: z.y });
  const b = await task(page, 't22');
  eq([b.start - a.start, b.end - a.end], [5, 5], 'drag move: start and end shift by the same calendar days');
  const d0 = await wd(a.start, a.end), d1 = await wd(b.start, b.end);
  ok(d0 !== d1, 'drag move: the working-day duration may change (calendar shift, not a working-day shift)', { d0, d1, a, b });
  eq(await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.id === 't22'); return ganttApp.durationOf(t); }), d1, 'the duration shown is the new working-day count');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(40);
  const c = await task(page, 't22');
  eq([c.start - b.start, c.end - b.end], [1, 1], 'keyboard nudge: one calendar day');
  await ctx.close();
});

test('Editor in a transformed, offset container', async ({ browser }) => {
  test.skip(!!process.env.GANTT_URL, 'uses the test pages built from the current sources');
  const { ok, eq } = checks();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(join(ROOT, 'dist-test', 'framed.html')).href);
  await page.waitForTimeout(250);
  const fr = (await box(page, '#frame'))!;
  // Export menu under its button
  const be = (await box(page, '#bExport'))!;
  await page.click('#bExport'); await page.waitForTimeout(60);
  const menu = await box(page, '.menu');
  ok(menu && Math.abs(menu.t - (be.t + be.h + 4)) < 3 && Math.abs(menu.l - be.l) < 3, 'the export menu opens under its button', { be, menu });
  await page.keyboard.press('Escape'); await page.mouse.click(fr.l + 600, fr.t + 400); await page.waitForTimeout(60);
  // Colour popover under the colour dot
  await page.click('#zoomSeg [data-z=week]'); await page.waitForTimeout(60);
  const dot = (await box(page, '#gridRows .row[data-id="g2"] .cdot'))!;
  await page.mouse.click(dot.x, dot.y); await page.waitForTimeout(60);
  const pop = await box(page, '.pop');
  ok(pop && Math.abs(pop.t - (dot.t + dot.h + 4)) < 3 && Math.abs(pop.l - dot.l) < 3, 'the colour popover opens under the dot', { dot, pop });
  await page.keyboard.press('Escape'); await page.waitForTimeout(40);
  // Floating date label above the dragged bar
  await page.click('#zoomSeg [data-z=day]'); await page.waitForTimeout(60);
  await ensureVisible(page, 't12');
  const p = await ppd(page);
  const z = await zone(page, 't12', 'move');
  const rowTop = await page.evaluate(() => document.querySelector('#chart')!.getBoundingClientRect().top + ganttApp.state.rowIndex.get('t12')! * 34);
  await drag(page, z, { x: z.x + 2 * p, y: z.y }, { mid: async () => {
    const f = await box(page, '#float');
    ok(f && f.w > 0 && Math.abs(f.t - (rowTop - 26)) < 3 && Math.abs(f.x - (z.x + 2 * p)) < f.w, 'the date label floats above the dragged row', { f, rowTop, z });
  }, noUp: true });
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(60);
  // Reorder chip next to the pointer
  const r = (await box(page, '#gridRows .row[data-id="t13"] .c-name'))!;
  await drag(page, { x: r.x, y: r.y }, { x: r.x, y: r.y + 50 }, { mid: async () => {
    const ch = await box(page, '#dragChip');
    ok(ch && ch.w > 0 && Math.abs(ch.l - (r.x + 12)) < 3 && Math.abs(ch.t - (r.y + 50 + 10)) < 3, 'the reorder chip follows the pointer', { ch, r });
  }, noUp: true });
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(60);
  // A drag released outside the instance commits
  await ensureVisible(page, 't21');
  const a = await task(page, 't21');
  const m = await zone(page, 't21', 'move');
  const out = { x: m.x + 4 * p, y: fr.t - 40 };
  await drag(page, m, out, { mid: async () => {
    ok(await page.evaluate(() => document.querySelector('.gantt')!.classList.contains('dragging')), 'pointer outside the instance: the drag goes on');
  } });
  const b = await task(page, 't21');
  eq([b.start - a.start, b.end - a.end], [4, 4], 'released outside the instance: the move commits');
  ok(await page.evaluate(() => !document.querySelector('.gantt')!.classList.contains('dragging') && document.querySelector<HTMLElement>('#float')!.style.display === 'none'), 'and the gesture ends with its feedback');
  eq(errors, [], 'no page errors');
  await ctx.close();
});
