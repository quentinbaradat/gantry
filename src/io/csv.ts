/** CSV export of the task list (semicolons, UTF-8 with BOM for Excel). */
import { fr } from '../core/dates';
import type { Task } from '../core/model';
import { childrenOf, isSummary } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { download, fileBaseName, toast } from '../viewer/ui';
import type { IoCtx } from './context';

/** A CSV field; values that a spreadsheet would run as a formula are prefixed with a quote. */
const field = (v: unknown): string => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCSV(c: IoCtx): void {
  const { idx, P } = c;
  const lines = [
    [
      'N°',
      'Nom',
      'Type',
      'Responsable',
      'Début',
      'Fin',
      'Durée (j)',
      'Avancement (%)',
      'Prédécesseurs',
      'Notes',
    ].join(';'),
  ];
  const walk = (list: Task[]) =>
    list.forEach((t) => {
      const preds = (idx.pred.get(t.id) || []).map((d) => idx.wbs.get(d.from)).join(', ');
      const type =
        t.kind === 'group'
          ? 'Groupe'
          : t.kind === 'milestone'
            ? 'Jalon'
            : isSummary(idx, t)
              ? 'Récapitulative'
              : 'Tâche';
      lines.push(
        [
          idx.wbs.get(t.id),
          t.name,
          type,
          t.owner,
          fr(t.start),
          fr(t.end),
          durationOf(P.settings, t, t.start, t.end) ?? '',
          t.progress,
          preds,
          t.notes,
        ]
          .map(field)
          .join(';'),
      );
      walk(childrenOf(idx, t.id));
    });
  walk(childrenOf(idx, null));
  // The BOM tells Excel the file is UTF-8.
  download(
    c,
    new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
    fileBaseName(P) + '.csv',
  );
  toast(c, 'CSV exporté');
}
