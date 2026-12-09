// Page globals usable inside page.evaluate() callbacks. The app code lives in module
// scope; the only handle on it is window.ganttApp, its test and debug surface
// (src/app/debug-api.ts).
import type { GanttDebugApi } from '../../src/app/debug-api';
import type * as Bundle from '../../src/embed/bundle';

declare global {
  /* eslint-disable no-var */
  var ganttApp: GanttDebugApi;
  /** dist/gantt-viewer.js on the embed test pages (tests/embed). */
  var GanttViewer: typeof Bundle;
  /** Scratch values the specs store on the page (init scripts, stubs, timing probes). */
  interface Window {
    [key: string]: any;
  }
}
