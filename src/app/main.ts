// The editor page: one instance filling the page, exposed for tests as window.ganttApp.
import { createEditor } from '../editor/editor';
import { createDebugApi } from './debug-api';

const app = createEditor(document.getElementById('host')!, { title: true });
// The page is the app: its language is the editor's (the instance element carries its own lang too)
document.documentElement.lang = app.lang;
// Landmarks: the instance's parts are plain elements (a viewer sits inside someone else's
// page); here the page is the app, so its chart area and status bar are the page's
const part = (id: string) => document.getElementById('host')!.querySelector(`#${id}`);
part('main')?.setAttribute('role', 'main');
part('status')?.setAttribute('role', 'contentinfo');
// The page's heading, for assistive technology: the window title (the plan name), kept in step
const h1 = document.createElement('h1');
Object.assign(h1.style, {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
});
part('topbar')?.prepend(h1);
const title = document.querySelector('title')!;
const syncH1 = () => (h1.textContent = document.title);
syncH1();
new MutationObserver(syncH1).observe(title, { childList: true, characterData: true, subtree: true });
window.ganttApp = createDebugApi(app);
