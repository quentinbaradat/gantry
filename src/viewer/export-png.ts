/**
 * PNG export: the standalone SVG of the plan -> <img> -> canvas. A data URL, so that
 * file:// never taints the canvas. Lives in the viewer (not io) so that the read-only
 * assembly has it without the file, CSV and XLSX code.
 */
import { projectExtent } from '../core/project-index';
import { clamp } from '../core/text';
import { buildExportSVG } from '../render/export-svg';
import type { Ctx } from './context';
import { download, fileBaseName, toast } from './ui';

export function exportPNG(c: Ctx): Promise<HTMLCanvasElement | null> {
  const e = projectExtent(c.P),
    days = e.max - e.min + 12,
    MAX = 16000;
  const ppd = Math.min(c.S.ppd, (MAX - 800) / days);
  const { svg, W, H } = buildExportSVG(c, ppd);
  const scale = clamp(Math.min(MAX / W, MAX / H, 2), 0.25, 2);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(W * scale);
      cv.height = Math.round(H * scale);
      const g = cv.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      cv.toBlob((b) => {
        if (b) {
          download(c, b, fileBaseName(c.P) + '.png');
          toast(c, 'Image PNG exportée');
        } else toast(c, "Impossible de générer l'image.", true);
        resolve(cv);
      }, 'image/png');
    };
    img.onerror = () => {
      toast(c, "Impossible de générer l'image.", true);
      resolve(null);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
