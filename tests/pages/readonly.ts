import { installProbe } from './probe';
import { createViewer } from '../../src/viewer/viewer';
import { writeProject } from '../../src/core/format';
import { sampleProject } from '../../src/core/project';
import { createIdGenerator } from '../../src/core/ids';
import { todayN } from '../../src/core/dates';

if (location.search.includes('framed')) document.body.classList.add('framed');
window.probe = installProbe();
// The sample project, as a file's text: the viewer reads documents, not live objects.
window.viewerDoc = writeProject(sampleProject(todayN(), createIdGenerator()));
window.viewer = createViewer(document.getElementById('host')!, { project: window.viewerDoc });
