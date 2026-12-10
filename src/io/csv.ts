/**
 * CSV export of the task list, UTF-8 with a BOM for Excel. The separator follows the UI
 * language (what Excel expects with that locale): ';' in French, ',' in English. Every data
 * column is written, whatever the grid shows (hiding a grid column is a screen layout);
 * the progress column only when the plan follows progress.
 */
import type { Task } from '../core/model';
import { childrenOf, isSummary } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { download, fileBaseName, toast } from '../viewer/ui';
import type { IoCtx } from './context';

/** A CSV field; values that a spreadsheet would run as a formula are prefixed with a quote. */
const field = (v: unknown, sep: string): string => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCSV(c: IoCtx): void {
  const { idx, P, t: T } = c,
    sep = T.csvSeparator;
  /** The progress column's place in a row (csvHeaders), left out when progress is not followed. */
  const PROGRESS = 7,
    keep = (_v: unknown, i: number) => P.settings.progress || i !== PROGRESS;
  const lines = [
    T.csvHeaders
      .filter(keep)
      .map((h) => field(h, sep))
      .join(sep),
  ];
  const walk = (list: Task[]) =>
    list.forEach((t) => {
      const preds = (idx.pred.get(t.id) || []).map((d) => idx.wbs.get(d.from)).join(', ');
      const type =
        t.kind === 'group'
          ? T.kindGroup
          : t.kind === 'milestone'
            ? T.kindMilestone
            : isSummary(idx, t)
              ? T.kindSummary
              : T.kindTask;
      lines.push(
        [
          idx.wbs.get(t.id),
          t.name,
          type,
          t.owner,
          T.date(t.start),
          T.date(t.end),
          durationOf(P.settings, t, t.start, t.end) ?? '',
          t.progress,
          preds,
          t.notes,
        ]
          .filter(keep)
          .map((v) => field(v, sep))
          .join(sep),
      );
      walk(childrenOf(idx, t.id));
    });
  walk(childrenOf(idx, null));
  // The BOM tells Excel the file is UTF-8.
  download(
    c,
    new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
    fileBaseName(c) + '.csv',
  );
  toast(c, T.csvDone);
}
