import { installProbe } from './probe';
import { createInstance } from '../../src/legacy/scope.js';
import { createDebugApi } from '../../src/app/debug-api';

window.probe = installProbe();
const shadow = document.getElementById('outer')!.attachShadow({ mode: 'open' });
const box = document.createElement('div');
box.style.height = '100%';
shadow.appendChild(box);
window.handles = [];
window.gantts = [];
window.remount = (i: number) => {
  const h = createInstance(box, { autosaveKey: null });
  window.handles[i] = h;
  window.gantts[i] = createDebugApi(h);
  window.ganttApp = window.gantts[i];
};
window.remount(0);
