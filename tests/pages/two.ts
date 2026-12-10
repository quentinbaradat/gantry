import { installProbe } from './probe';
import { createEditor } from '../../src/editor/editor';
import { createDebugApi } from '../../src/app/debug-api';
import { PROJECT_B, startFromSample } from './pages';

window.probe = installProbe();
const mount = (i: number) => {
  const h = createEditor(document.getElementById('host' + i)!, {
    autosaveKey: null,
    project: i ? PROJECT_B : null,
  });
  window.handles[i] = h;
  window.gantts[i] = startFromSample(createDebugApi(h));
};
window.handles = [];
window.gantts = [];
window.remount = mount;
mount(0);
mount(1);
