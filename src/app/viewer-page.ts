// The standalone read-only page (dist/gantt-viewer.html): one plan, full window.
//   gantt-viewer.html?src=plans/x.gantt.json&lang=en&theme=dark&zoom=fit
// The options are the embed's (docs/EMBEDDING.md), as query parameters with the
// attribute names without `data-`. Without src, the page offers to open or drop a local
// file. `src` is only ever fetched and parsed as JSON: http(s) URLs (same origin, or a
// server that allows it with CORS) and relative paths; data:, blob:, javascript: and the
// like are refused (src/embed/embed.ts, resolveSource).
import { browserLang, isLang } from '../i18n';
import { PAGE_TEXT } from '../i18n/viewer-page';
import { ATTRS } from '../embed/options';
import { type MountHandle, mount } from '../embed/embed';

const q = new URLSearchParams(location.search);
const lang = isLang(q.get('lang')) ? (q.get('lang') as 'fr' | 'en') : browserLang();
document.documentElement.lang = lang;
const T = PAGE_TEXT[lang];
const plan = document.getElementById('plan')!;
const landing = document.getElementById('landing')!;

// Query parameters -> the element's data-* attributes (the embed checks each value)
for (const [key, attr] of Object.entries(ATTRS)) {
  const name = attr.slice('data-'.length);
  const v = q.get(name) ?? q.get(key);
  if (v != null && key !== 'height' && key !== 'maxHeight') plan.setAttribute(attr, v);
}
plan.setAttribute('data-height', '100%');
plan.setAttribute('data-lang', lang);

let handle: MountHandle | null = null;
async function show(project?: unknown): Promise<void> {
  handle?.destroy();
  landing.hidden = true;
  plan.hidden = false;
  handle = mount(plan, project === undefined ? {} : { project, src: undefined, download: false });
  await handle.ready;
  document.title = handle.viewer?.name ? `${handle.viewer.name} — Gantry` : T.title;
  // the page's heading, for assistive technology (the plan name shows in the toolbar)
  const h1 = document.getElementById('planTitle')!;
  h1.textContent = handle.viewer?.name || T.title;
  h1.hidden = false;
}

async function openFile(f: File | undefined): Promise<void> {
  if (!f) return;
  plan.removeAttribute('data-src');
  await show(await f.text());
}

if (q.get('src')) void show();
else {
  document.title = T.title;
  document.getElementById('lTitle')!.textContent = T.title;
  document.getElementById('lIntro')!.textContent = T.intro;
  document.getElementById('lOpen')!.textContent = T.open;
  document.getElementById('lDrop')!.textContent = T.drop;
  landing.hidden = false;
}
const input = document.getElementById('lFile') as HTMLInputElement;
document.getElementById('lOpen')!.addEventListener('click', () => input.click());
input.addEventListener('change', () => void openFile(input.files?.[0]));

// A file dropped anywhere on the page replaces the plan shown
const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.add('dragging');
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.remove('dragging');
  void openFile(e.dataTransfer?.files[0]);
});

declare global {
  interface Window {
    /** For tests: the mounted plan. */
    ganttPage: { readonly handle: MountHandle | null };
  }
}
window.ganttPage = {
  get handle() {
    return handle;
  },
};
