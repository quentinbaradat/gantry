import { installProbe } from './probe';
import { startFromSample } from './pages';
import { createEditor } from '../../src/editor/editor';
import { createDebugApi } from '../../src/app/debug-api';

window.probe = installProbe();
const shadow = document.getElementById('outer')!.attachShadow({ mode: 'open' });
const box = document.createElement('div');
box.style.height = '100%';
shadow.appendChild(box);
window.handles = [];
window.gantts = [];
window.remount = (i: number) => {
  const h = createEditor(box, { autosaveKey: null });
  window.handles[i] = h;
  window.gantts[i] = startFromSample(createDebugApi(h));
  window.ganttApp = window.gantts[i];
};
window.remount(0);
