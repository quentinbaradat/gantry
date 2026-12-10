// The README's screenshots, taken from the build (npm run build first):
//   node scripts/screenshots.mjs        -> docs/images/editor.png, viewer.png, sprints.png
// The editor shows its example project in English (its dates follow today's date). The viewer
// shows the MkDocs example's plan in a 690 px column, as in a documentation page; sprints.png
// the example's sprints plan (PI and sprint rows, the Sprint column, effort) at week zoom.
// Uses Playwright's Chromium, or the installed Chrome with SHOTS_CHANNEL=chrome.
import { chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'docs', 'images');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch(
  process.env.SHOTS_CHANNEL ? { channel: process.env.SHOTS_CHANNEL } : {},
);
const context = (o) =>
  browser.newContext({
    locale: 'en-US',
    colorScheme: 'light',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    ...o,
  });

// The editor, a fresh profile (no autosave), with its example project
{
  const ctx = await context({ viewport: { width: 1280, height: 640 } });
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(join(ROOT, 'dist', 'gantt.html')).href);
  // it starts empty: "Load the example"
  await page.click('[data-start="example"]');
  await page.waitForSelector('#gridRows .row');
  await page.locator('#gridRows .row').nth(2).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, 'editor.png') });
  await ctx.close();
}

// The viewer in a documentation column (the plan inline, so that file:// needs no server)
async function viewerShot({ plan, title, text, attrs, width, height, out }) {
  const dir = mkdtempSync(join(tmpdir(), 'gantt-shots-'));
  const json = readFileSync(join(ROOT, 'integrations', 'mkdocs', 'example', 'docs', 'plans', plan), 'utf8');
  writeFileSync(
    join(dir, 'page.html'),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Plan</title>
<style>body{margin:0;padding:24px 28px;font:16px/1.5 system-ui,sans-serif;color:#1f2733;background:#fff}main{width:${width}px}h1{font-size:24px;margin:0 0 8px}p{margin:0 0 16px}</style>
<script src="${pathToFileURL(join(ROOT, 'dist', 'gantt-viewer.js')).href}"></script></head>
<body><main><h1>${title}</h1><p>${text}</p>
<div class="gantt-view" data-lang="en" ${attrs}><template>${json.replace(/</g, '\\u003c')}</template></div></main></body></html>`,
  );
  const ctx = await context({ viewport: { width: width + 56, height } });
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(join(dir, 'page.html')).href);
  // runs in the page
  await page.waitForFunction(() => globalThis.GanttViewer?.mountedHandles()[0]?.state === 'ready');
  await page.waitForTimeout(300);
  await page.locator('body > main').screenshot({ path: join(OUT, out) });
  await ctx.close();
  rmSync(dir, { recursive: true, force: true });
}
await viewerShot({
  plan: 'customer-portal.gantt.json',
  title: 'Customer portal',
  text: 'The current plan, read-only. Scroll, zoom, or open a task for its details.',
  attrs: 'data-max-height="480px"',
  width: 690,
  height: 620,
  out: 'viewer.png',
});
await viewerShot({
  plan: 'sprints.gantt.json',
  title: 'Team sprints',
  text: 'Planning increments and sprints under the dates; each task in the sprint of its end date.',
  attrs: 'data-columns="name,owner,end,effort,sprint" data-zoom="week"',
  width: 1180,
  height: 640,
  out: 'sprints.png',
});

await browser.close();
console.log('screenshots: docs/images/editor.png, docs/images/viewer.png, docs/images/sprints.png');
