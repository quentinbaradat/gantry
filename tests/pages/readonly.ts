import { installProbe } from './probe';
import { createViewer } from '../../src/viewer/viewer';
import { writeProject } from '../../src/core/format';
import { sampleProject } from '../../src/core/project';
import { createIdGenerator } from '../../src/core/ids';
import { todayN } from '../../src/core/dates';
import { isLang } from '../../src/i18n';
import { SAMPLE } from '../../src/i18n/sample';

// ?framed: offset, transformed container. ?lang=xx: the viewer's lang option.
// ?hostlang=xx: a lang attribute on the container's parent; ?nolang: none on <html> either.
const q = new URLSearchParams(location.search);
if (q.has('framed')) document.body.classList.add('framed');
if (q.has('nolang')) document.documentElement.removeAttribute('lang');
const hostLang = q.get('hostlang');
if (hostLang) document.getElementById('frame')!.setAttribute('lang', hostLang);
const lang = q.get('lang');
window.probe = installProbe();
// The sample project, as a file's text: the viewer reads documents, not live objects.
window.viewerDoc = writeProject(
  sampleProject(todayN(), createIdGenerator(), SAMPLE[isLang(lang) ? lang : 'fr']),
);
window.viewer = createViewer(document.getElementById('host')!, {
  project: window.viewerDoc,
  ...(isLang(lang) ? { lang } : {}),
});
