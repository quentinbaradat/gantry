/**
 * The read-only viewer as one classic script, dist/gantt-viewer.js (vite.viewer.config.ts):
 * it defines window.GanttViewer. A classic script, not a module, so that a page opened
 * from file:// can load it (browsers refuse module scripts there). Its CSS is inside.
 */
export { createViewer } from './viewer';
export type { ViewerInstance, ViewerOptions } from './viewer';
export type { ThemeMode } from './theme';
export { errorText, message } from '../i18n';
export type { Lang } from '../i18n';
