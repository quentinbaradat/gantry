/**
 * The read-only viewer for host pages, as one classic script: dist/gantt-viewer.js
 * (vite.viewer.config.ts), which defines window.GanttViewer. A classic script, not a
 * module, so that a page opened from file:// can load it (browsers refuse module scripts
 * there). Its CSS is inside.
 *
 * On load it mounts every <div class="gantt-view"> of the page (when the document is
 * ready), unless the script tag has a `data-manual` attribute. Guide: docs/EMBEDDING.md.
 */
import { CURRENT_VERSION, FORMAT_MINOR, KNOWN_FEATURES } from '../core/format';
import { mountAll } from './embed';

export { configure, handleOf, mount, mountAll, mountedHandles, unmountAll, unmountDetached } from './embed';
export type { EmbedOptions, MountHandle, MountState } from './embed';
export { createViewer } from '../viewer/viewer';
export type { ViewerInstance, ViewerOptions } from '../viewer/viewer';
export type { ThemeMode } from '../viewer/theme';
export { errorText, message } from '../i18n';
export type { Lang } from '../i18n';

/** The newest file format this viewer reads (the major version: files of a later one are refused). */
export const formatVersion = CURRENT_VERSION;
/**
 * The minor revision of that format this viewer knows in full. A file with a higher one
 * opens, with a notice: what this viewer does not know in it is not shown.
 */
export const formatMinor = FORMAT_MINOR;
/** The names a file's `requires` may list for this viewer to open it (none in format 4.0). */
export const formatFeatures: readonly string[] = Object.freeze([...KNOWN_FEATURES]);
/** The release version of this viewer (package.json). */
export { VERSION as version } from '../core/version';

const script = document.currentScript;
if (!script?.hasAttribute('data-manual')) {
  const go = () => {
    try {
      mountAll();
    } catch (e) {
      console.warn('gantt-viewer: mounting failed', e);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true });
  else go();
}
