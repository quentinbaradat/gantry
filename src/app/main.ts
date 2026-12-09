// The editor page: one instance filling the page, exposed for tests as window.ganttApp.
import { createEditor } from '../editor/editor';
import { createDebugApi } from './debug-api';

const app = createEditor(document.getElementById('host')!, { title: true });
window.ganttApp = createDebugApi(app);
