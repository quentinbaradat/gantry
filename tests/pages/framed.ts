import { installProbe } from './probe';
import { createEditor } from '../../src/editor/editor';
import { createDebugApi } from '../../src/app/debug-api';

window.probe = installProbe();
const h = createEditor(document.getElementById('host')!, { autosaveKey: null });
window.handles = [h];
window.gantts = [createDebugApi(h)];
window.ganttApp = window.gantts[0]!;
