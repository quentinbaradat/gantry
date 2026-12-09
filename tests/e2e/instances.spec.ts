// Not a legacy section (milestone 3): the app as instances. Test pages built only for
// the tests (tests/pages -> dist-test/): two editors side by side, and one inside a
// shadow root. The reporter counts these checks apart from the legacy sections.
import { test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checks, drag } from './helpers';

const ROOT = join(import.meta.dirname, '..', '..');
const PAGE = (name: string) => pathToFileURL(join(ROOT, 'dist-test', `${name}.html`)).href;

test.skip(!!process.env.GANTT_URL, 'instance checks use the test pages built from the current sources');

async function open(browser: import('@playwright/test').Browser, name: string) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(PAGE(name));
  await page.waitForTimeout(250);
  return { ctx, page, errors };
}
/** Centre of the first element matching `sel` inside instance root `root` (a CSS selector, or 'shadow'). */
const centre = (page: Page, root: string, sel: string) =>
  page.evaluate(([r, s]) => {
    const base = r === 'shadow' ? document.getElementById('outer')!.shadowRoot! : document.querySelector(r)!;
    const el = base.querySelector(s); if (!el) return null;
    const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height };
  }, [root, sel]);
const rowSel = (id: string) => `#gridRows .row[data-id="${id}"] .c-name`;

test('Two instances on one page', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page, errors } = await open(browser, 'two');
  const g = (i: number) => `window.gantts[${i}]`;
  const ev = <T,>(expr: string) => page.evaluate(expr) as Promise<T>;
  eq(await ev(`[${g(0)}.project.tasks.length, ${g(1)}.project.tasks.length, document.querySelectorAll('#host0 #gridRows .row[data-id]').length > 0, document.querySelectorAll('#host1 #gridRows .row[data-id]').length]`), [22, 2, true, 2], 'each instance renders its own project');
  eq(await ev(`document.querySelectorAll('.gantt').length`), 2, 'one instance element per instance');

  // zoom
  const ppd0 = await ev<number>(`${g(0)}.state.ppd`), ppd1 = await ev<number>(`${g(1)}.state.ppd`);
  await page.click('#host1 #zoomSeg [data-z=day]');
  await page.waitForTimeout(60);
  const ppd1b = await ev<number>(`${g(1)}.state.ppd`);
  ok(ppd1b !== ppd1 && (await ev<number>(`${g(0)}.state.ppd`)) === ppd0, 'zoom changes only its instance', { ppd0, ppd1, ppd1b });

  // selection and keyboard
  const r0 = await centre(page, '#host0', rowSel('t11'));
  await page.mouse.click(r0.x, r0.y); await page.waitForTimeout(40);
  eq(await ev(`[[...${g(0)}.state.sel], [...${g(1)}.state.sel]]`), [['t11'], []], 'selection is per instance');
  eq(await ev(`[window.handles[0].active, window.handles[1].active]`), [true, false], 'the instance last used has the keyboard');
  await page.keyboard.press('Delete'); await page.waitForTimeout(60);
  eq(await ev(`[${g(0)}.project.tasks.length, ${g(1)}.project.tasks.length]`), [21, 2], 'a shortcut acts on the instance last used only');
  const b0 = await ev<string>(`${g(1)}.serialize()`);
  const r1 = await centre(page, '#host1', rowSel('b2'));
  await page.mouse.click(r1.x, r1.y); await page.waitForTimeout(40);
  await page.keyboard.press('Delete'); await page.waitForTimeout(60);
  eq(await ev(`[${g(0)}.project.tasks.length, ${g(1)}.project.tasks.length]`), [21, 1], 'after using the other instance, shortcuts go to it');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(60);
  eq(await ev(`[${g(0)}.project.tasks.length, ${g(0)}.state.undo.length, ${g(1)}.serialize() === ${JSON.stringify(b0)}]`), [21, 1, true], 'undo is per instance');

  // a drag in one instance
  await page.evaluate(() => { (document.querySelector('#host0 #zoomSeg [data-z=week]') as HTMLElement).click(); });
  await page.waitForTimeout(60);
  const before = await ev<number>(`${g(0)}.project.tasks.find((t) => t.id === 't21').start`);
  const ppd = await ev<number>(`${g(0)}.state.ppd`);
  await page.evaluate(() => { const s = document.querySelector('#host0 #scroller') as HTMLElement; const a = window.gantts[0]; const t = a.project.tasks.find((x: any) => x.id === 't21')!; s.scrollLeft = Math.max(0, (t.start! - a.view.start!) * a.state.ppd - 200); s.scrollTop = 0; });
  await page.waitForTimeout(80);
  const z = await centre(page, '#host0', '#lyBars .bar[data-id="t21"] [data-z="move"]');
  await drag(page, z, { x: z.x + 3 * ppd, y: z.y });
  await page.waitForTimeout(80);
  eq(await ev(`[${g(0)}.project.tasks.find((t) => t.id === 't21').start - ${before}, ${g(1)}.serialize() === ${JSON.stringify(b0)}]`), [3, true], 'a drag edits only its instance');

  // destroy and re-mount (B is the instance last used when it is destroyed)
  const rb = await centre(page, '#host1', rowSel('b1'));
  await page.mouse.click(rb.x, rb.y); await page.waitForTimeout(40);
  const both = (await ev<string[]>('window.probe.liveListeners()')).length;
  await page.evaluate(() => window.handles[1].destroy());
  await page.waitForTimeout(50);
  const one = (await ev<string[]>('window.probe.liveListeners()')).length;
  eq(await ev(`[document.querySelector('#host1').children.length, document.querySelectorAll('.gantt').length, [...document.querySelectorAll('style')].filter((s) => /\\.gantt\\s*\\{/.test(s.textContent)).length]`), [0, 1, 1], 'destroy removes its DOM and styles');
  ok(one > 0 && one * 2 === both, 'destroy releases its window and document listeners', { both, one });
  await page.keyboard.press('Delete'); await page.mouse.move(700, 400); await page.mouse.move(900, 400); await page.setViewportSize({ width: 1400, height: 860 }); await page.waitForTimeout(100);
  eq(await ev(`[${g(0)}.project.tasks.length, window.handles[1].destroyed]`), [21, true], 'events after destroy reach no destroyed instance');
  await page.evaluate(() => { window.handles[0].destroy(); });
  await page.waitForTimeout(500);
  eq(await ev(`[window.probe.liveListeners(), window.probe.pendingTimers(), document.querySelectorAll('.gantt').length]`), [[], 0, 0], 'after destroying all instances: no listener, no timer, no DOM left');
  await page.evaluate(() => window.remount(1));
  await page.waitForTimeout(150);
  eq(await ev(`[document.querySelectorAll('#host1 #gridRows .row[data-id]').length, window.handles[1].active, (window.probe.liveListeners()).length]`), [2, true, one], 're-mount works and attaches one set of listeners');
  const r2 = await centre(page, '#host1', rowSel('b1'));
  await page.mouse.click(r2.x, r2.y); await page.keyboard.press('Delete'); await page.waitForTimeout(60);
  eq(await ev(`${g(1)}.project.tasks.length`), 1, 'the re-mounted instance takes shortcuts');
  eq(errors, [], 'no page errors');
  await ctx.close();
});

test('An instance inside a shadow root', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page, errors } = await open(browser, 'shadow');
  const ev = <T,>(expr: string) => page.evaluate(expr) as Promise<T>;
  const SR = `document.getElementById('outer').shadowRoot`;
  // Milestone 5: in a shadow root the styles are one constructed sheet adopted by the root
  // (shared by every instance in it), no longer a <style> element in the instance.
  eq(await ev(`[!!document.querySelector('.gantt'), ${SR}.querySelectorAll('.gantt #gridRows .row[data-id]').length > 0, ${SR}.adoptedStyleSheets.some((sh) => [...sh.cssRules].some((r) => r.cssText.startsWith('.gantt'))), [...document.querySelectorAll('style')].some((s) => s.textContent.includes('.gantt{'))]`), [false, true, true, false], 'renders inside the shadow root, with its styles there');
  ok(await ev(`getComputedStyle(${SR}.querySelector('#scroller')).overflow !== 'visible' && getComputedStyle(${SR}.querySelector('.gantt')).getPropertyValue('--row').trim() === '34px'`), 'styles and custom properties apply inside the shadow root');

  // drag
  await page.locator('#outer #zoomSeg [data-z=week]').click();
  await page.waitForTimeout(60);
  await page.evaluate(() => { const sr = document.getElementById('outer')!.shadowRoot!; const s = sr.querySelector('#scroller') as HTMLElement; const a = window.ganttApp; const t = a.project.tasks.find((x) => x.id === 't21')!; s.scrollLeft = Math.max(0, (t.start! - a.view.start!) * a.state.ppd - 200); s.scrollTop = 0; });
  await page.waitForTimeout(80);
  const ppd = await ev<number>('window.ganttApp.state.ppd');
  const before = await ev<number>(`window.ganttApp.project.tasks.find((t) => t.id === 't21').start`);
  const z = await centre(page, 'shadow', '#lyBars .bar[data-id="t21"] [data-z="move"]');
  await drag(page, z, { x: z.x + 2 * ppd, y: z.y });
  await page.waitForTimeout(80);
  eq(await ev(`window.ganttApp.project.tasks.find((t) => t.id === 't21').start - ${before}`), 2, 'shadow root: a bar can be dragged');

  // export menu: inside the instance, under its button, and it stays open while used
  const btn = await centre(page, 'shadow', '#bExport');
  await page.mouse.click(btn.x, btn.y); await page.waitForTimeout(60);
  const menu = await centre(page, 'shadow', '.menu');
  ok(menu && Math.abs(menu.y - menu.h / 2 - (btn.y + btn.h / 2)) < 16 && menu.x - menu.w / 2 >= 0 && menu.x + menu.w / 2 <= 1500, 'shadow root: the menu opens next to its button, in the instance', { btn, menu });
  await page.mouse.move(menu.x, menu.y); await page.mouse.down(); await page.waitForTimeout(30);
  ok(await ev(`!!${SR}.querySelector('.menu')`), 'shadow root: pressing inside the menu does not close it');
  await page.mouse.up(); await page.keyboard.press('Escape');
  const empty = await centre(page, 'shadow', '#status');
  await page.mouse.click(empty.x, empty.y); await page.waitForTimeout(40);
  ok(await ev(`!${SR}.querySelector('.menu')`), 'shadow root: a click elsewhere closes the menu');

  // inline edit focus and keyboard
  const cell = await centre(page, 'shadow', rowSel('t11'));
  await page.mouse.dblclick(cell.x, cell.y); await page.waitForTimeout(80);
  ok(await ev(`${SR}.activeElement && ${SR}.activeElement.classList.contains('cell-input')`), 'shadow root: inline edit gets the focus');
  await page.keyboard.press('Control+a'); await page.keyboard.type('Nom modifié'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  eq(await ev(`window.ganttApp.project.tasks.find((t) => t.id === 't11').name`), 'Nom modifié', 'shadow root: typing in the inline editor edits the task');
  const r = await centre(page, 'shadow', rowSel('t13'));
  await page.mouse.click(r.x, r.y); await page.waitForTimeout(40);
  await page.keyboard.press('Delete'); await page.waitForTimeout(60);
  const n = await ev<number>('window.ganttApp.project.tasks.length');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(60);
  eq([n, await ev<number>('window.ganttApp.project.tasks.length')], [21, 22], 'shadow root: keyboard shortcuts (Delete, Ctrl+Z)');

  // destroy
  await page.evaluate(() => window.handles[0].destroy());
  await page.waitForTimeout(450);
  eq(await ev(`[${SR}.querySelector('div').children.length, window.probe.liveListeners(), window.probe.pendingTimers()]`), [0, [], 0], 'shadow root: destroy leaves nothing behind');
  eq(errors, [], 'no page errors');
  await ctx.close();
});
