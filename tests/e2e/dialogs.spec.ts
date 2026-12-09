// Not a legacy section (milestone 5, accessibility, from the A/B comparison: both were the
// same in the original): the modal dialog keeps the keyboard focus, and an indent refused by
// the depth limit says so. The reporter counts these checks apart.
import { test } from '@playwright/test';
import { checks, fresh, GANTT_URL } from './helpers';

test('Modal dialog: Tab stays inside, Escape returns the focus', async ({ browser }) => {
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser);
  // opened from the keyboard (WebKit does not focus a button on click)
  await page.focus('#bHelp');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const inModal = () => page.evaluate(() => !!document.activeElement?.closest('#modal'));
  ok(await inModal(), 'the dialog takes the focus');
  eq(await page.evaluate(() => document.querySelector('#modal')!.getAttribute('aria-labelledby')), 'modalTitle', 'the dialog is named by its title');
  const where: boolean[] = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    where.push(await inModal());
  }
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Shift+Tab');
    where.push(await inModal());
  }
  eq(where, Array(8).fill(true), 'Tab and Shift+Tab never leave the dialog');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  eq(await page.evaluate(() => [getComputedStyle(document.querySelector('#modalBack')!).display, document.activeElement?.id]), ['none', 'bHelp'], 'Escape closes it, the focus goes back to the button that opened it');

  // a dialog with three buttons (unsaved changes): the focus cycles through them
  await page.evaluate(() => { ganttApp.project.name = 'Changed'; ganttApp.reindex(); });
  await page.evaluate(() => (document.querySelector('#bNew') as HTMLElement).click());
  await page.waitForTimeout(100);
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    seen.add(await page.evaluate(() => (document.activeElement?.closest('#modal') ? document.activeElement!.textContent! : 'outside')));
  }
  ok(seen.size === 3 && !seen.has('outside'), 'three buttons, all reached, none outside', [...seen]);
  await page.keyboard.press('Escape');
  await ctx.close();
});

test('Indent past the depth limit: refused with a message', async ({ browser }) => {
  const { eq } = checks();
  // n0 > n1 > … > n6 (depth 6), then z under n6 after n7: z is at depth 7, the limit
  const tasks = Array.from({ length: 8 }, (_, i) => ({ id: 'n' + i, name: 'Level ' + i, parent: i ? 'n' + (i - 1) : null, start: '2026-03-02', end: '2026-03-06' }));
  tasks.push({ id: 'z', name: 'Deepest', parent: 'n6', start: '2026-03-02', end: '2026-03-06' });
  const doc = JSON.stringify({ format: 'gantt-planner', version: 2, name: 'Deep', start: '2026-03-02', tasks });
  for (const [lang, text] of [
    ['fr', 'Impossible de décaler plus à droite : 7 niveaux au plus.'],
    ['en', 'Cannot indent further: at most 7 levels.'],
  ] as const) {
    // the language follows the browser's on a first visit
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'light', timezoneId: 'Europe/Paris', locale: lang === 'fr' ? 'fr-FR' : 'en-US' });
    const page = await ctx.newPage();
    await page.addInitScript(`window.__doc = ${JSON.stringify(doc)}; window.showOpenFilePicker = async () => [{ name: 'deep.gantt.json', getFile: async () => new File([window.__doc], 'deep.gantt.json') }];`);
    await page.goto(GANTT_URL);
    await page.waitForTimeout(200);
    await page.keyboard.press('Control+o');
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => ganttApp.project.tasks.find((t) => t.id === 'z')!.parent);
    await page.click('#gridRows .row[data-id="z"] .c-name');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(100);
    const r = await page.evaluate(() => ({ parent: ganttApp.project.tasks.find((t) => t.id === 'z')!.parent, toast: [...document.querySelectorAll('#toasts .toast.err')].map((t) => t.textContent).pop() ?? null, undo: ganttApp.state.undo.length }));
    eq(r, { parent: before, toast: text, undo: 0 }, `${lang}: the item stays, a message says why, nothing to undo`);
    await ctx.close();
  }
});
