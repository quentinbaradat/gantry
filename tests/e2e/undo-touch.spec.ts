// Legacy sections "Undo depth" and "Touch".
import { test } from '@playwright/test';
import { fresh, task, ppd, zone, ensureVisible, checks, isChromium, SKIP_REASON } from './helpers';

test('Undo depth', async ({ browser }) => {
  test.setTimeout(120_000);
  const { eq } = checks();
  const { ctx, page } = await fresh(browser);
  await ensureVisible(page, 't21');
  const z = await zone(page, 't21', 'move'); await page.mouse.click(z.x, z.y);
  const t0 = await task(page, 't21');
  for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 60; i++) await page.keyboard.press('Control+z');
  eq((await task(page, 't21')).start, t0.start, '60 undo steps');
  await ctx.close();
});

test('Touch', async ({ browser }) => {
  test.skip(!isChromium(browser), `3 checks not run. ${SKIP_REASON.touch}`);
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const { ctx, page } = await fresh(browser, { touch: true });
  const cdp = await ctx.newCDPSession(page);
  const touch = async (type: string, pts: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: pts });
  await ensureVisible(page, 't21');
  const p = await ppd(page);
  const z = await zone(page, 't21', 'move'), t0 = await task(page, 't21');
  await touch('touchStart', [{ x: z.x, y: z.y }]); await page.waitForTimeout(30);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: z.x + p * 2 * i / 6 * 1.01, y: z.y }]); await page.waitForTimeout(25); }
  await touch('touchEnd', []); await page.waitForTimeout(60);
  const t1 = await task(page, 't21'); eq(t1.start - t0.start, 2, 'touch drag moves a bar');
  const sc0 = await page.evaluate(() => document.querySelector('#scroller')!.scrollLeft);
  await touch('touchStart', [{ x: 1200, y: 760 }]); await page.waitForTimeout(30);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: 1200 - i * 30, y: 760 }]); await page.waitForTimeout(25); }
  await touch('touchEnd', []); await page.waitForTimeout(60);
  ok((await page.evaluate(() => document.querySelector('#scroller')!.scrollLeft)) > sc0 + 100, 'one finger on empty area pans');
  const n0 = await page.evaluate(() => ganttApp.project.tasks.length);
  const lx = await page.evaluate(() => { for (let x = 800; x < 1400; x += 7) { let free = true; for (let dx = 0; dx <= 90; dx += 10) { const e = document.elementFromPoint(x + dx, 760)!; if (e.closest('.mk-hit,.bar,.dep')) { free = false; break; } } if (free) return x; } return null; }) as number;
  await touch('touchStart', [{ x: lx, y: 760 }]); await page.waitForTimeout(500);
  for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ x: lx + i * 16, y: 760 }]); await page.waitForTimeout(25); }
  await touch('touchEnd', []); await page.waitForTimeout(60);
  ok((await page.evaluate(() => ganttApp.project.tasks.length)) === n0 + 1, 'long-press then drag draws a bar');
  await ctx.close();
});
