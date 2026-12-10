/**
 * CSV export of the task list, UTF-8 with a BOM for Excel. The separator follows the UI
 * language (what Excel expects with that locale): ';' in French, ',' in English. Every data
 * column is written, whatever the grid shows (hiding a grid column is a screen layout);
 * the progress column only when the plan follows progress, the effort column (after the
 * duration) only when it follows effort, then the PI and the sprint (the iterations holding
 * the task's end date) when the plan has them; the custom columns come last. Numbers are written
 * as the language writes them (1,5 in French). Every task is written, whatever the search
 * box and the filters keep (as the plan file).
 */
import { effortOf, effortOn } from '../core/fields';
import { iterationLevels, iterationOfTask } from '../core/iterations';
import type { Task } from '../core/model';
import { childrenOf, isSummary } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { download, fileBaseName, toast } from '../viewer/ui';
import type { IoCtx } from './context';

/** A CSV field; values that a spreadsheet would run as a formula are prefixed with a quote. */
const field = (v: unknown, sep: string): string => {
  let s = String(v ?? '');
  // (a number, negative or not, stays a number)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(?:[.,]\d+)?$/.test(s)) s = "'" + s;
  return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCSV(c: IoCtx): void {
  const { idx, P, t: T } = c,
    sep = T.csvSeparator;
  /** The progress column's place in a row (csvHeaders), left out when progress is not followed. */
  const PROGRESS = 7,
    DUR = 6,
    keep = (_v: unknown, i: number) => P.settings.progress || i !== PROGRESS;
  const num = (n: number | null | undefined) => (n == null ? '' : T.num(n));
  const levels = iterationLevels(P);
  /** The row with the effort and the iterations after the duration, the custom values at the end. */
  const full = (base: unknown[], effort: unknown, iters: unknown[], custom: unknown[]) => {
    const row = base.filter(keep);
    row.splice(DUR + 1, 0, ...(effortOn(P) ? [effort] : []), ...iters);
    return [...row, ...custom];
  };
  const lines = [
    full(
      T.csvHeaders,
      T.colEffort(P.settings.effort),
      levels.map((l) => (l === 'pi' ? T.colPi : T.colSprint)),
      P.fields.map((f) => f.name),
    )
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
        full(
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
          ],
          t.kind === 'milestone' ? '' : num(effortOf(idx, t)),
          levels.map((l) => iterationOfTask(P, t, l, idx)?.name ?? ''),
          P.fields.map((f) => {
            const v = t.custom[f.id];
            return typeof v === 'number' ? num(v) : v;
          }),
        )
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
