// Not a legacy section (milestone 5): printing is always light (paper), whatever the theme;
// the PNG export keeps the theme in use. The reporter counts these checks apart.
import { test } from '@playwright/test';
import { checks, GANTT_URL, startFromSample } from './helpers';

test('Print is light in a dark editor; PNG export stays dark', async ({ browser }) => {
  const { ok, eq } = checks();
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 860 }, colorScheme: 'dark', timezoneId: 'Europe/Paris', locale: 'fr-FR' });
  const page = await ctx.newPage();
  await page.goto(GANTT_URL);
  await page.waitForTimeout(250);
  await startFromSample(page);
  eq(await page.evaluate(() => (document.querySelector('.gantt') as HTMLElement).dataset.theme === 'dark'), true, 'the editor is dark (theme auto, dark system setting)');
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  const svg = await page.evaluate(() => document.querySelector('#printRoot svg')?.outerHTML ?? '');
  const bg = svg.match(/--bg:\s*(#[0-9a-f]{6})/i)?.[1]?.toLowerCase();
  ok(svg.length > 1000, 'the print view is drawn');
  eq(bg, '#ffffff', 'its surface is light');
  ok(!/#171b22/i.test(svg), 'no dark surface colour in it');
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  const png = await page.evaluate(() => ganttApp.buildExportSVG(12).svg.match(/--bg:\s*(#[0-9a-f]{6})/i)?.[1]?.toLowerCase());
  eq(png, '#171b22', 'the export image (PNG) keeps the dark theme');
  await ctx.close();
});
