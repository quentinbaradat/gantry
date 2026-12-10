/** Opening and saving project files (File System Access when available, download otherwise). */
import { applyPlanColumns } from '../viewer/columns';
import type { Project } from '../core/model';
import { esc } from '../core/text';
import { errorText } from '../i18n';
import { reindex, renderAll, resetView } from '../viewer/draw';
import { scrollToProject } from '../viewer/navigation';
import { closePanel } from '../viewer/panel';
import { download, fileBaseName, flushFocus, planName, toast } from '../viewer/ui';
import { flushAutosave, scheduleAutosave } from './autosave';
import type { IoCtx } from './context';
import { canon, deserialize, isDirty, serialize } from './context';
import { looksLikeXml } from './mspdi';
import { MspdiError, readMSPDI, reportHTML } from './mspdi-file';

/** The File System Access API, where the browser has it (not in TypeScript's DOM types). */
interface FilePickers {
  showSaveFilePicker?(o: object): Promise<FileSystemFileHandle>;
  showOpenFilePicker?(o: object): Promise<FileSystemFileHandle[]>;
}
const pickers = (): FilePickers => window as FilePickers;
const jsonTypes = (c: IoCtx) => [{ description: c.t.fileType, accept: { 'application/json': ['.json'] } }];
/** Open accepts plans and Microsoft Project XML files (recognised by their content). */
const openTypes = (c: IoCtx) => [
  ...jsonTypes(c),
  { description: c.t.mspFileType, accept: { 'application/xml': ['.xml'], 'text/xml': ['.xml'] } },
];
const isAbort = (err: unknown) => err instanceof Error && err.name === 'AbortError';

function markSaved(c: IoCtx): void {
  c.S.savedCanon = canon(c);
  c.hooks.docState?.();
  flushAutosave(c);
}

/** Saves to the open file (or asks where: `as`, or no file yet). Resolves false when cancelled. */
export async function saveProject(c: IoCtx, as: boolean): Promise<boolean> {
  const { S } = c;
  flushFocus(c);
  const json = serialize(c),
    name = fileBaseName(c) + '.gantt.json';
  const fs = pickers();
  if (fs.showSaveFilePicker) {
    try {
      if (as || !S.fileHandle)
        S.fileHandle = await fs.showSaveFilePicker({
          suggestedName: S.fileName && !as ? S.fileName : name,
          types: jsonTypes(c),
        });
      const w = await S.fileHandle.createWritable();
      await w.write(json);
      await w.close();
      S.fileName = S.fileHandle.name;
      markSaved(c);
      toast(c, c.t.saved(S.fileName));
      return true;
    } catch (err) {
      if (isAbort(err)) return false;
      S.fileHandle = null;
      toast(c, c.t.directWriteFailed, true);
    }
  }
  download(c, new Blob([json], { type: 'application/json' }), name);
  S.fileName = name;
  markSaved(c);
  toast(c, c.t.downloaded(name));
  return true;
}

/** Before replacing the document: offers to save unsaved changes. Resolves false to stay. */
export async function guardDirty(c: IoCtx): Promise<boolean> {
  if (!isDirty(c)) return true;
  const v = await c.modal(c.t.unsavedTitle, c.t.unsavedBody(esc(planName(c))), [
    { label: c.t.cancel, value: 'cancel' },
    { label: c.t.discard, value: 'discard', cls: 'outline danger' },
    { label: c.t.save, value: 'save', cls: 'primary' },
  ]);
  if (v === 'save') return await saveProject(c, false);
  return v === 'discard';
}

/** Replaces the document: history, selection, filter and timeline start over. */
export function loadDoc(
  c: IoCtx,
  doc: Project,
  file: { fileName?: string | null; handle?: FileSystemFileHandle | null } = {},
): void {
  const { S } = c;
  c.P = doc;
  applyPlanColumns(c);
  S.undo = [];
  S.redo = [];
  S.sel.clear();
  S.selDep = null;
  S.selMarker = null;
  S.fileHandle = file.handle ?? null;
  S.fileName = file.fileName ?? null;
  S.filter = '';
  c.els.search.value = '';
  resetView(c);
  c.hooks.closePopups?.();
  if (S.panel.mode && S.panel.mode !== 'markers') closePanel(c);
  reindex(c);
  S.savedCanon = canon(c);
  renderAll(c);
  scrollToProject(c);
  scheduleAutosave(c);
}

/**
 * A Microsoft Project XML file: becomes a new plan, not saved yet (Save asks where to write
 * a .gantt.json; the XML file is never written), then the import report.
 */
async function importXml(c: IoCtx, text: string, fileName: string): Promise<boolean> {
  let doc: Project, html: string;
  try {
    const r = readMSPDI(text, c.newId, fileName);
    doc = deserialize(c, r.doc);
    html = reportHTML(c.t, r.report);
  } catch (err) {
    const msg =
      err instanceof MspdiError
        ? { notXml: c.t.mspNotXml, doctype: c.t.mspDoctype, notProject: c.t.mspNotProject }[err.code]
        : errorText(c.t, err);
    await c.modal(c.t.openFailed, esc(msg), [{ label: c.t.close, value: 1, cls: 'primary' }]);
    return false;
  }
  loadDoc(c, doc);
  // unsaved: the plan exists nowhere yet
  c.S.savedCanon = null;
  c.hooks.docState?.();
  await c.modal(c.t.mspTitle, html, [{ label: c.t.close, value: 1, cls: 'primary' }]);
  return true;
}

async function openText(
  c: IoCtx,
  text: string,
  file: { fileName?: string; handle?: FileSystemFileHandle },
): Promise<boolean> {
  if (looksLikeXml(text)) return importXml(c, text, file.fileName ?? '');
  let doc: Project;
  try {
    doc = deserialize(c, text);
  } catch (err) {
    await c.modal(c.t.openFailed, esc(errorText(c.t, err)), [{ label: c.t.close, value: 1, cls: 'primary' }]);
    return false;
  }
  loadDoc(c, doc, file);
  toast(c, c.t.opened(planName(c)));
  return true;
}

const fileInput = (c: IoCtx) => c.host.querySelector<HTMLInputElement>('#fileInput')!;

export async function openProject(c: IoCtx): Promise<void> {
  if (!(await guardDirty(c))) return;
  const fs = pickers();
  if (fs.showOpenFilePicker) {
    try {
      const [h] = await fs.showOpenFilePicker({ types: openTypes(c) });
      const f = await h!.getFile();
      await openText(c, await f.text(), { fileName: f.name, handle: h });
    } catch (err) {
      if (!isAbort(err)) fileInput(c).click();
    }
    return;
  }
  fileInput(c).click();
}

/** The file input (fallback picker) and a file dropped on the page. */
export function installFileInput(c: IoCtx): void {
  const input = fileInput(c),
    zone = c.host.querySelector<HTMLElement>('#dropZone')!;
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.value = '';
    if (f) await openText(c, await f.text(), { fileName: f.name });
  });
  const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const { listen } = c.life;
  listen(window, 'dragenter', (e) => {
    if (c.active && hasFiles(e)) {
      e.preventDefault();
      c.dragDepth++;
      zone.style.display = 'flex';
    }
  });
  listen(window, 'dragover', (e) => {
    if (c.active && hasFiles(e)) e.preventDefault();
  });
  listen(window, 'dragleave', () => {
    if (c.active && --c.dragDepth <= 0) {
      c.dragDepth = 0;
      zone.style.display = 'none';
    }
  });
  listen(window, 'drop', async (e) => {
    if (!c.active) return;
    e.preventDefault();
    c.dragDepth = 0;
    zone.style.display = 'none';
    const f = e.dataTransfer?.files[0];
    if (!f) return;
    if (!(await guardDirty(c))) return;
    await openText(c, await f.text(), { fileName: f.name });
  });
}
