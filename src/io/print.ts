/** Print: the active instance replaces the page by a full-width SVG of the whole timeline, always light (paper). */
import { projectExtent } from '../core/project-index';
import { clamp, esc } from '../core/text';
import { buildExportSVG } from '../render/export-svg';
import type { Ctx } from '../viewer/context';
import { planName } from '../viewer/ui';

export function installPrint(c: Ctx): void {
  const root = c.host.querySelector<HTMLElement>('#printRoot')!;
  c.life.listen(window, 'beforeprint', () => {
    if (!c.active) return;
    const e = projectExtent(c.P),
      days = e.max - e.min + 12;
    const ppd = clamp(1250 / days, 0.5, 40);
    const { svg } = buildExportSVG(c, ppd, { light: true });
    root.className = c.S.rows.length <= 42 ? 'fit' : '';
    root.innerHTML = `<h1>${esc(planName(c))}</h1>` + svg;
  });
  c.life.listen(window, 'afterprint', () => {
    root.innerHTML = '';
  });
}
