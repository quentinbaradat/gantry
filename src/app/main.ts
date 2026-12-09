// The editor page: one instance filling the page, exposed for tests as window.ganttApp.
import { createEditor } from '../editor/editor';
import { createDebugApi } from './debug-api';

const app = createEditor(document.getElementById('host')!, { title: true });
// The page is the app: its language is the editor's (the instance element carries its own lang too)
document.documentElement.lang = app.lang;
window.ganttApp = createDebugApi(app);
