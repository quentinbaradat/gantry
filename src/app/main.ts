// The editor page: one instance filling the page, exposed for tests as window.ganttApp.
import { createInstance } from '../legacy/scope.js';
import { createDebugApi } from './debug-api';

const app = createInstance(document.getElementById('host')!, { title: true });
window.ganttApp = createDebugApi(app);
