import { installProbe } from './probe';
import { createInstance } from '../../src/legacy/scope.js';
import { createDebugApi } from '../../src/app/debug-api';
import { PROJECT_B } from './pages';

window.probe = installProbe();
const mount = (i: number) => {
  const h = createInstance(document.getElementById('host' + i)!, {
    autosaveKey: null,
    project: i ? PROJECT_B : null,
  });
  window.handles[i] = h;
  window.gantts[i] = createDebugApi(h);
};
window.handles = [];
window.gantts = [];
window.remount = mount;
mount(0);
mount(1);
