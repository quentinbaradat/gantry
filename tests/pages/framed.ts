import { installProbe } from './probe';
import { createEditor } from '../../src/editor/editor';
import { createDebugApi } from '../../src/app/debug-api';
import { startFromSample } from './pages';

window.probe = installProbe();
const h = createEditor(document.getElementById('host')!, { autosaveKey: null });
window.handles = [h];
window.gantts = [startFromSample(createDebugApi(h))];
window.ganttApp = window.gantts[0]!;
