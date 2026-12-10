// Legacy section "Save / reload / open round-trip".
import { test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fresh, undoLen, checks, downloadNames } from './helpers';

test('Save / reload / open round-trip', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const { ok, eq } = checks();
  const out = (f: string) => info.outputPath(f);
  const { ctx, page } = await fresh(browser, { init: `window.__writes=[];window.__pickers=0;window.showSaveFilePicker=async o=>{window.__pickers++;window.__sugg=o.suggestedName;return{name:o.suggestedName,createWritable:async()=>({write:async s=>window.__writes.push(s),close:async()=>{}})}};` });
  // make some changes of every kind first
  await page.evaluate(() => { ganttApp.state.sel.clear(); });
  await page.click('#bAddMs'); await page.waitForTimeout(40); await page.keyboard.type('Jalon <b>x</b> & "y"'); await page.keyboard.press('Enter'); await page.waitForTimeout(40);
  ok(await page.evaluate(() => document.querySelector('#dirtyDot')!.classList.contains('on')), 'dirty indicator on after edit');
  await page.keyboard.press('Control+s'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => !document.querySelector('#dirtyDot')!.classList.contains('on')), 'dirty indicator off after save');
  eq(await page.evaluate(() => window.__pickers), 1, 'file picker used on first save');
  ok((await page.evaluate(() => window.__sugg)).endsWith('.gantt.json'), 'file name is <project>.gantt.json');
  await page.evaluate(() => { ganttApp.project.tasks.find((x: any) => x.id === 't21'); }); await page.keyboard.press('Control+s'); await page.waitForTimeout(100);
  eq(await page.evaluate(() => [window.__pickers, window.__writes.length]), [1, 2], 'second save overwrites without a picker');
  const json = await page.evaluate(() => window.__writes.at(-1)) as string;
  writeFileSync(out('saved.gantt.json'), json);
  const doc = JSON.parse(json); eq(doc.version, 4, 'schema version in file'); // format 4 since 1.2.0 (3 since 1.1.0, 2 since milestone 2, 1 before)
  ok(/^\d{4}-\d{2}-\d{2}$/.test(doc.tasks[1].start), 'file dates are ISO');
  // Reload: autosave restores
  await page.reload(); await page.waitForTimeout(250);
  eq(await page.evaluate(() => ganttApp.serialize()), json, 'autosave restores identical project after reload');
  ok(await page.evaluate(() => !ganttApp.isDirty()), 'not dirty after restoring a saved project');
  // Clear, then open the JSON through the input
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(250);
  await page.setInputFiles('#fileInput', out('saved.gantt.json')); await page.waitForTimeout(200);
  eq(await page.evaluate(() => ganttApp.serialize()), json, 'opening the JSON gives an identical project');
  ok(await page.evaluate(() => { const t = ganttApp.project.tasks.find((x: any) => x.name.includes('<b>')); return !!t; }) && await page.evaluate(() => !document.querySelector('#gridRows b')), 'user text is escaped in the grid');
  // Undo stack reset & edit after open
  eq(await undoLen(page), 0, 'undo history reset on open');
  // Invalid files. The legacy names repeated ("project kept after invalid file" x5, and two
  // "invalid file refused: …" with the same 26-character prefix): each now ends with [i/5].
  const bad: [string, RegExp][] = [['{"nope":1}', /version/], ['not json', /JSON/], ['{"version":99,"tasks":[]}', /plus récente/], ['{"version":1,"tasks":[{"id":"a","name":"x","start":"2026-13-45","end":"2026-13-46"}]}', /invalide/], ['{"version":1,"tasks":[{"id":"a","name":"a","start":"2026-01-01","end":"2026-01-02"},{"id":"b","name":"b","start":"2026-01-01","end":"2026-01-02"}],"dependencies":[{"from":"a","to":"b"},{"from":"b","to":"a"}]}', /boucle/]];
  for (const [i, [c, re]] of bad.entries()) {
    const n = ` [${i + 1}/${bad.length}]`;
    writeFileSync(out('bad.json'), c);
    await page.setInputFiles('#fileInput', out('bad.json')); await page.waitForTimeout(120);
    const msg = await page.evaluate(() => { const v = (document.querySelector('#modalBack') as HTMLElement).style.display === 'flex' ? document.querySelector('#modalBody')!.textContent : null; return v; });
    ok(msg && re.test(msg), 'invalid file refused: ' + c.slice(0, 26) + n, msg);
    await page.evaluate(() => (document.querySelector('#modalFoot button') as HTMLElement).click()); await page.waitForTimeout(30);
    eq(await page.evaluate(() => ganttApp.serialize()), json, 'project kept after invalid file' + n);
  }
  // XSS through a file
  const evil = { version: 1, name: '<img src=x onerror=window.__x=1>', start: '2026-01-05', tasks: [{ id: 'a"><img src=x onerror=window.__x=2>', name: '<img src=x onerror=window.__x=3>', owner: '<svg onload=window.__x=4>', start: '2026-01-05', end: '2026-01-09', color: 'red"><script>window.__x=5</script>', notes: '<b>' }], markers: [{ id: 'mk', label: '<img src=x onerror=window.__x=6>', date: '2026-01-06', color: '"><img src=x onerror=window.__x=7>', style: '"><img>' }] };
  writeFileSync(out('evil.json'), JSON.stringify(evil));
  await page.setInputFiles('#fileInput', out('evil.json')); await page.waitForTimeout(250);
  await page.evaluate(() => { (document.querySelector('#bFit') as HTMLElement).click(); return true; }); await page.waitForTimeout(150);
  await page.evaluate(() => { ganttApp.state.sel.add(ganttApp.project.tasks[0].id); (document.querySelector('#bDetails') as HTMLElement).click(); }); await page.waitForTimeout(100);
  eq(await page.evaluate(() => [window.__x ?? null, document.querySelectorAll('#gridRows img, #hPills img, #lyBars img, #panelBody img, #gridRows svg[onload]').length]), [null, 0], 'no HTML injection from a crafted file');
  await ctx.close();

  // Download fallback
  const f2 = await fresh(browser, { init: `delete window.showSaveFilePicker; window.showSaveFilePicker=undefined;` });
  const [dl] = await Promise.all([f2.page.waitForEvent('download'), f2.page.keyboard.press('Control+s')]);
  ok(downloadNames('Refonte du portail client.gantt.json').includes(dl.suggestedFilename()), 'fallback download used without File System Access', dl.suggestedFilename());
  const dlPath = out('dl.gantt.json'); await dl.saveAs(dlPath);
  eq(readFileSync(dlPath, 'utf8'), await f2.page.evaluate(() => ganttApp.serialize()), 'downloaded content matches');
  // drag & drop open
  const dropped = await f2.page.evaluate(async (txt) => { const dt = new DataTransfer(); dt.items.add(new File([txt], 'x.gantt.json', { type: 'application/json' })); window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true })); const shown = (document.querySelector('#dropZone') as HTMLElement).style.display; window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 200)); return { shown, name: ganttApp.project.name, n: ganttApp.project.tasks.length }; }, json);
  eq(dropped.shown, 'flex', 'drop zone appears'); eq(dropped.n, 23, 'drag & drop opens the JSON');
  // unsaved-changes guard on New
  await f2.page.evaluate(() => { (document.querySelector('#bAddTask') as HTMLElement).click(); }); await f2.page.waitForTimeout(60); await f2.page.keyboard.press('Escape'); await f2.page.waitForTimeout(40);
  await f2.page.click('#bNew'); await f2.page.waitForTimeout(80);
  ok(await f2.page.evaluate(() => /non enregistrées/.test(document.querySelector('#modalTitle')!.textContent!) && (document.querySelector('#modalBack') as HTMLElement).style.display === 'flex'), 'warns before discarding changes');
  await f2.page.screenshot({ path: out('n_guard.png') });
  await f2.page.evaluate(() => ([...document.querySelectorAll('#modalFoot button')].find((b) => /Ne pas/.test(b.textContent!)) as HTMLElement).click()); await f2.page.waitForTimeout(120);
  eq(await f2.page.evaluate(() => ganttApp.project.tasks.length), 0, 'new project is empty');
  await f2.page.screenshot({ path: out('o_empty.png') });
  // beforeunload
  await f2.page.evaluate(() => { (document.querySelector('#bAddTask') as HTMLElement).click(); }); await f2.page.waitForTimeout(40); await f2.page.keyboard.press('Enter'); await f2.page.waitForTimeout(40);
  const prevented = await f2.page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
  ok(prevented, 'beforeunload guard active when dirty');
  await f2.ctx.close();
});
