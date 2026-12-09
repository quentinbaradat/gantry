/**
 * The release version (package.json), set at build time: shown in the editor's help, exposed
 * as GanttViewer.version and by `gantt-validate --version`.
 */
declare const __GANTT_VERSION__: string;
export const VERSION: string = typeof __GANTT_VERSION__ === 'string' ? __GANTT_VERSION__ : '0.0.0-dev';
