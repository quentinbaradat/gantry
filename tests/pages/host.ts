// An instance inside a host page that has its own styles (tests/e2e/host-isolation.spec.ts).
// ?kind=viewer|editor (default viewer), ?mode=light|shadow (default light), ?none: no
// instance, ?hostile: enable the host's type-wide rules, ?theme=auto|light|dark,
// ?tokens: the host sets --gantt-* tokens on the mount element.
import { installProbe } from './probe';
import { startFromSample } from './pages';
import { createViewer } from '../../src/viewer/viewer';
import { createEditor } from '../../src/editor/editor';
import { createDebugApi } from '../../src/app/debug-api';
import { writeProject } from '../../src/core/format';
import { sampleProject } from '../../src/core/project';
import { createIdGenerator } from '../../src/core/ids';
import { todayN } from '../../src/core/dates';
import { isThemeMode } from '../../src/viewer/theme';
import { SAMPLE } from '../../src/i18n/sample';

const q = new URLSearchParams(location.search);
if (q.has('hostile')) (document.getElementById('hostile') as HTMLStyleElement).media = 'all';
const mount = document.getElementById('mount')!;
if (q.has('tokens'))
  mount.setAttribute(
    'style',
    '--gantt-surface:#fdf6e3;--gantt-text:#073642;--gantt-muted:#657b83;--gantt-border:#d9cfb0;' +
      '--gantt-accent:#cb4b16;--gantt-today:#2aa198;--gantt-weekend:#f3ead0;--gantt-selection:rgba(203,75,22,.18);' +
      '--gantt-font-family:Georgia,serif;--gantt-font-size:14px',
  );
window.probe = installProbe();
if (!q.has('none')) {
  let box: HTMLElement = mount;
  if (q.get('mode') === 'shadow') {
    const shadow = mount.attachShadow({ mode: 'open' });
    box = document.createElement('div');
    box.style.height = '100%';
    shadow.appendChild(box);
  }
  const theme = q.get('theme');
  const opts = isThemeMode(theme) ? { theme } : {};
  if (q.get('kind') === 'editor') {
    const h = createEditor(box, { autosaveKey: null, ...opts });
    window.handles = [h];
    window.gantts = [startFromSample(createDebugApi(h))];
    window.ganttApp = window.gantts[0]!;
  } else {
    window.viewerDoc = writeProject(sampleProject(todayN(), createIdGenerator(), SAMPLE.fr));
    window.viewer = createViewer(box, { project: window.viewerDoc, ...opts });
  }
}
