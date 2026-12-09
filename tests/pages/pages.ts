// Shared by the test pages: a second, smaller project, and the window members the specs use.
import type { LegacyInstance } from '../../src/legacy/scope.js';
import type { GanttDebugApi } from '../../src/app/debug-api';
import type { Probe } from './probe';

export const PROJECT_B = JSON.stringify({
  format: 'gantt-planner',
  version: 2,
  name: 'Projet B',
  start: '2026-01-05',
  tasks: [
    { id: 'b1', name: 'Lot 1', start: '2026-01-05', end: '2026-01-09' },
    { id: 'b2', name: 'Lot 2', start: '2026-01-12', end: '2026-01-16' },
  ],
  dependencies: [{ id: 'd1', from: 'b1', to: 'b2' }],
});

declare global {
  interface Window {
    probe: Probe;
    /** two.html: the instances, left to right; shadow.html: the one instance. */
    handles: LegacyInstance[];
    gantts: GanttDebugApi[];
    /** Creates a new instance in host i (after destroy()). */
    remount(i: number): void;
  }
}
