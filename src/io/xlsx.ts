/**
 * XLSX export: a small OOXML spreadsheet writer (styles, merges, frozen panes, outlines,
 * data bars) in a ZIP container, without dependency; and the workbook of a plan.
 */
import { mix, safeColor } from '../core/colors';
import { dow, isoWeek, monday, n2ymd, todayN, workdays, ymd2n } from '../core/dates';
import { effortOf, effortOn, effortTotal } from '../core/fields';
import { iterationEffort, iterationLevels, iterationOfTask, iterationsOf, tasksIn } from '../core/iterations';
import type { Task } from '../core/model';
import { childrenOf, getTask, isSummary, projectExtent, taskColor } from '../core/project-index';
import { durationOf } from '../core/schedule';
import { clamp } from '../core/text';
import { download, fileBaseName, planName, toast } from '../viewer/ui';
import type { IoCtx } from './context';

const xesc = (s: unknown) =>
  String(s)
    // characters XML 1.0 does not allow
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
/** Column letters of a 0-based index. */
const xcol = (c: number) => {
  let s = '';
  for (c++; c; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
};
const xargb = (c: string) => 'FF' + c.slice(1).toUpperCase();
const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (u8: Uint8Array) => {
  let c = -1;
  for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]!) & 255]! ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
async function deflateRaw(u8: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> {
  if (typeof CompressionStream !== 'function') return null;
  try {
    return new Uint8Array(
      await new Response(
        new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw')),
      ).arrayBuffer(),
    );
  } catch {
    return null;
  }
}

/** files: [path, text] -> a ZIP Blob (deflated when the browser can, stored otherwise). */
async function zipBlob(files: [string, string][], type: string): Promise<Blob> {
  const enc = new TextEncoder(),
    parts: BlobPart[] = [],
    central: BlobPart[] = [],
    now = new Date();
  let off = 0;
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
    date = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, text] of files) {
    const raw = enc.encode(text),
      nm = enc.encode(name),
      z = await deflateRaw(raw),
      data = z && z.length < raw.length ? z : raw,
      crc = crc32(raw);
    const common = (v: DataView, o: number) => {
      v.setUint16(o, 20, true);
      v.setUint16(o + 2, 0, true);
      v.setUint16(o + 4, data === raw ? 0 : 8, true);
      v.setUint16(o + 6, time, true);
      v.setUint16(o + 8, date, true);
      v.setUint32(o + 10, crc, true);
      v.setUint32(o + 14, data.length, true);
      v.setUint32(o + 18, raw.length, true);
      v.setUint16(o + 22, nm.length, true);
    };
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    common(h, 4);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    common(cd, 6);
    cd.setUint32(42, off, true);
    parts.push(h, nm, data as Uint8Array<ArrayBuffer>);
    central.push(cd, nm);
    off += 30 + nm.length + data.length;
  }
  const cdSize = (central as (DataView | Uint8Array)[]).reduce((s, p) => s + p.byteLength, 0),
    e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true);
  e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e], { type });
}

type Border = [style: string, color: string];
/** Cell style options. */
export interface XStyle {
  b?: boolean;
  i?: boolean;
  sz?: number;
  color?: string;
  fill?: string;
  fmt?: string;
  h?: string;
  v?: string;
  wrap?: boolean;
  indent?: number;
  bL?: Border;
  bR?: Border;
  bT?: Border;
  bB?: Border;
}
type CellValue = string | number | null | undefined;
interface XRow {
  cells: { v: CellValue; s: number }[];
  ht?: number;
  lvl?: number;
}
interface SheetOpts {
  tab?: string;
  portrait?: boolean;
  freeze?: { c?: number; r?: number };
  /** Print titles, e.g. '$4:$4'. */
  titles?: string;
  zoom?: number;
}
export interface XSheet {
  name: string;
  opt: SheetOpts;
  rows: Map<number, XRow>;
  /** Column widths. */
  cols: number[];
  merges: string[];
  bars: { ref: string; color: string }[];
  filter: string | null;
  /** Column of the title. */
  t0?: number;
  row(r: number, o?: Partial<XRow>): XRow;
  set(r: number, c: number, v: CellValue, s: number): XSheet;
  merge(r1: number, c1: number, r2: number, c2: number): XSheet;
  bar(c: number, r1: number, r2: number, color: string): void;
}
export interface XlsxWorkbook {
  style(o?: XStyle): number;
  sheet(name: string, opt?: SheetOpts): XSheet;
  files(): [string, string][];
  blob(): Promise<Blob>;
}

export function XlsxBook(): XlsxWorkbook {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    PKG = 'http://schemas.openxmlformats.org/package/2006',
    X14 = 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/main';
  const HEADX = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const fonts: string[] = [],
    fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
    ],
    borders: string[] = [],
    fmts: string[] = [],
    xfs: string[] = [],
    cache = new Map<string, number>(),
    sheets: XSheet[] = [],
    names: string[] = [];
  const reg = (arr: string[], xml: string) => {
    let i = arr.indexOf(xml);
    if (i < 0) i = arr.push(xml) - 1;
    return i;
  };
  const style = (o: XStyle = {}): number => {
    const k = JSON.stringify(o);
    const hit = cache.get(k);
    if (hit != null) return hit;
    const font = reg(
      fonts,
      `<font>${o.b ? '<b/>' : ''}${o.i ? '<i/>' : ''}<sz val="${o.sz || 10}"/><color rgb="${xargb(o.color || '#1F2733')}"/><name val="Calibri"/><family val="2"/></font>`,
    );
    const fill = o.fill
      ? reg(
          fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="${xargb(o.fill)}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0;
    const side = (n: string, v?: Border) =>
      v ? `<${n} style="${v[0]}"><color rgb="${xargb(v[1])}"/></${n}>` : `<${n}/>`;
    const border = reg(
      borders,
      `<border>${side('left', o.bL)}${side('right', o.bR)}${side('top', o.bT)}${side('bottom', o.bB)}<diagonal/></border>`,
    );
    const fmt = o.fmt ? 164 + reg(fmts, o.fmt) : 0;
    const al = `<alignment${o.h ? ` horizontal="${o.h}"` : ''} vertical="${o.v || 'center'}"${o.wrap ? ' wrapText="1"' : ''}${o.indent ? ` indent="${o.indent}"` : ''}/>`;
    const i =
      xfs.push(
        `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${al}</xf>`,
      ) - 1;
    cache.set(k, i);
    return i;
  };
  style();
  const sheet = (name: string, opt: SheetOpts = {}): XSheet => {
    // Excel refuses these names (and they appear in defined names: print titles, filters)
    if (!name || name.length > 31 || /[[\]:*?/\\]/.test(name) || /^'|'$/.test(name))
      throw new Error(`Invalid sheet name: ${name}`);
    const sh: XSheet = {
      name,
      opt,
      rows: new Map(),
      cols: [],
      merges: [],
      bars: [],
      filter: null,
      row(r, o) {
        let R = sh.rows.get(r);
        if (!R) sh.rows.set(r, (R = { cells: [] }));
        if (o) Object.assign(R, o);
        return R;
      },
      set(r, c, v, s) {
        sh.row(r).cells[c] = { v, s };
        return sh;
      },
      merge(r1, c1, r2, c2) {
        sh.merges.push(`${xcol(c1)}${r1 + 1}:${xcol(c2)}${r2 + 1}`);
        return sh;
      },
      bar(c, r1, r2, color) {
        if (r2 >= r1) sh.bars.push({ ref: `${xcol(c)}${r1 + 1}:${xcol(c)}${r2 + 1}`, color });
      },
    };
    sheets.push(sh);
    return sh;
  };
  const qn = (n: string) => `'${n.replace(/'/g, "''")}'`;
  const sheetXml = (sh: XSheet, si: number) => {
    const o = sh.opt;
    let body = '',
      maxLvl = 0;
    for (const r of [...sh.rows.keys()].sort((a, b) => a - b)) {
      const R = sh.rows.get(r)!;
      let cs = '';
      R.cells.forEach((cell, c) => {
        const at = `r="${xcol(c)}${r + 1}"${cell.s ? ` s="${cell.s}"` : ''}`,
          v = cell.v;
        cs +=
          typeof v === 'number' && isFinite(v)
            ? `<c ${at}><v>${v}</v></c>`
            : v != null && v !== ''
              ? `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`
              : cell.s
                ? `<c ${at}/>`
                : '';
      });
      if (R.lvl) maxLvl = Math.max(maxLvl, R.lvl);
      body += `<row r="${r + 1}"${R.ht ? ` ht="${R.ht}" customHeight="1"` : ''}${R.lvl ? ` outlineLevel="${R.lvl}"` : ''}>${cs}</row>`;
    }
    let cols = '';
    for (let a = 0; a < sh.cols.length;) {
      let b = a;
      while (b + 1 < sh.cols.length && sh.cols[b + 1] === sh.cols[a]) b++;
      if (sh.cols[a] != null)
        cols += `<col min="${a + 1}" max="${b + 1}" width="${sh.cols[a]}" customWidth="1"/>`;
      a = b + 1;
    }
    const fz = o.freeze,
      pane = fz
        ? `<pane${fz.c ? ` xSplit="${fz.c}"` : ''}${fz.r ? ` ySplit="${fz.r}"` : ''} topLeftCell="${xcol(fz.c || 0)}${(fz.r || 0) + 1}" activePane="${fz.c && fz.r ? 'bottomRight' : fz.r ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
        : '';
    const gid = (k: number) => `{5A1E0000-0000-4000-8000-${String(si * 1000 + k + 1).padStart(12, '0')}}`;
    const cf = sh.bars
      .map(
        (b, k) =>
          `<conditionalFormatting sqref="${b.ref}"><cfRule type="dataBar" priority="${k + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="${xargb(b.color)}"/></dataBar><extLst><ext xmlns:x14="${X14}" uri="{B025F937-C7B1-47D3-B67F-A62EFF666E3E}"><x14:id>${gid(k)}</x14:id></ext></extLst></cfRule></conditionalFormatting>`,
      )
      .join('');
    const ext = sh.bars.length
      ? `<extLst><ext xmlns:x14="${X14}" uri="{78C0D931-6437-407d-A8EE-F0AAD7539E65}"><x14:conditionalFormattings>${sh.bars.map((b, k) => `<x14:conditionalFormatting xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:cfRule type="dataBar" id="${gid(k)}"><x14:dataBar minLength="0" maxLength="100" gradient="0"><x14:cfvo type="num"><xm:f>0</xm:f></x14:cfvo><x14:cfvo type="num"><xm:f>1</xm:f></x14:cfvo><x14:negativeFillColor rgb="FFFF0000"/><x14:axisColor rgb="FF000000"/></x14:dataBar></x14:cfRule><xm:sqref>${b.ref}</xm:sqref></x14:conditionalFormatting>`).join('')}</x14:conditionalFormattings></ext></extLst>`
      : '';
    if (sh.filter)
      names.push(
        `<definedName name="_xlnm._FilterDatabase" localSheetId="${si}" hidden="1">${qn(sh.name)}!${sh.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`,
      );
    if (o.titles)
      names.push(
        `<definedName name="_xlnm.Print_Titles" localSheetId="${si}">${o.titles
          .split(',')
          .map((t) => qn(sh.name) + '!' + t)
          .join(',')}</definedName>`,
      );
    return (
      `${HEADX}<worksheet xmlns="${NS}"><sheetPr>${o.tab ? `<tabColor rgb="${xargb(o.tab)}"/>` : ''}<outlinePr summaryBelow="0"/><pageSetUpPr fitToPage="1"/></sheetPr>` +
      `<sheetViews><sheetView showGridLines="0"${si ? '' : ' tabSelected="1"'}${o.zoom ? ` zoomScale="${o.zoom}"` : ''} workbookViewId="0">${pane}</sheetView></sheetViews>` +
      `<sheetFormatPr defaultRowHeight="15"${maxLvl ? ` outlineLevelRow="${maxLvl}"` : ''}/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${body}</sheetData>` +
      (sh.filter ? `<autoFilter ref="${sh.filter}"/>` : '') +
      (sh.merges.length
        ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
        : '') +
      cf +
      `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${o.portrait ? 'portrait' : 'landscape'}" fitToWidth="1" fitToHeight="0"/>${ext}</worksheet>`
    );
  };
  const files = (): [string, string][] => {
    const sx = sheets.map(sheetXml);
    const out: [string, string][] = [
      [
        '[Content_Types].xml',
        `${HEADX}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
      ],
      [
        '_rels/.rels',
        `${HEADX}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ],
      [
        'xl/workbook.xml',
        `${HEADX}<workbook xmlns="${NS}" xmlns:r="${NSR}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${xesc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${names.length ? `<definedNames>${names.map((xn) => xn.replace(/>([^<]*)</, (m, f: string) => '>' + xesc(f) + '<')).join('')}</definedNames>` : ''}</workbook>`,
      ],
      [
        'xl/_rels/workbook.xml.rels',
        `${HEADX}<Relationships xmlns="${PKG}/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${NSR}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NSR}/styles" Target="styles.xml"/></Relationships>`,
      ],
      [
        'xl/styles.xml',
        `${HEADX}<styleSheet xmlns="${NS}">${fmts.length ? `<numFmts count="${fmts.length}">${fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xesc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
      ],
    ];
    sx.forEach((x, i) => out.push([`xl/worksheets/sheet${i + 1}.xml`, x]));
    return out;
  };
  return {
    style,
    sheet,
    files,
    blob: () => zipBlob(files(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  };
}

/**
 * Leaves columns out of a sheet: what is set in them is dropped and the columns after them
 * move left (cells, merges, data bars). Widths are filtered by the caller (`cols`).
 */
function dropColumns(sh: XSheet, gone: readonly number[]): void {
  if (!gone.length) return;
  placeColumns(sh, (c) => (gone.includes(c) ? null : c - gone.filter((g) => g < c).length));
}

/**
 * Places a sheet's columns: what is set in column c goes to column to(c), or nowhere when
 * it is null (cells, merges, data bars). Widths are set by the caller (`cols`).
 */
function placeColumns(sh: XSheet, to: (c: number) => number | null): void {
  const { set, merge, bar } = sh;
  sh.set = (r, c, v, s) => {
    const x = to(c);
    return x == null ? sh : set(r, x, v, s);
  };
  sh.merge = (r1, c1, r2, c2) => {
    const a = to(c1),
      b = to(c2);
    return a == null || b == null ? sh : merge(r1, a, r2, b);
  };
  sh.bar = (c, r1, r2, color) => {
    const x = to(c);
    if (x != null) bar(x, r1, r2, color);
  };
}

/**
 * The workbook: summary, schedule (Gantt drawn with cells), tasks, milestones and markers,
 * dependencies. Every data column is there, whatever the grid shows; progress (its columns,
 * figures, data bars, and the done / remaining shading) only when the plan follows it.
 */
export function buildXLSX(c: IoCtx): XlsxWorkbook {
  const { P, idx, t: T } = c,
    X = T.xlsx;
  const prog = P.settings.progress;
  const kidsOf = (id: string | null) => childrenOf(idx, id);
  const colorOf = (t: Task) => taskColor(idx, t);
  const sum_ = (t: Task) => isSummary(idx, t);
  const wb = XlsxBook(),
    today = todayN(),
    ext = projectExtent(P);
  const INK = '#1F2733',
    MUTED = '#6B7686',
    LINE = '#E3E7ED',
    HEAD = '#243044',
    HEAD2 = '#3A4A63',
    SOFT = '#F3F5F8',
    ACCENT = '#4F6BC8',
    WHITE = '#FFFFFF',
    RED = '#C0392B',
    GREEN = '#2E7D4F',
    BAR = '#B5C3EC';
  const DATE = X.dateFormat,
    MO = T.months,
    MOS = T.monthsShort;
  const st = wb.style,
    // Excel serial (dates before 1900 stay text)
    dv = (n: number | null): CellValue => (n == null ? null : n + 25569 >= 61 ? n + 25569 : T.date(n));
  const list: Task[] = [];
  (function walk(l: Task[]) {
    l.forEach((t) => {
      list.push(t);
      walk(kidsOf(t.id));
    });
  })(kidsOf(null));
  const isMs = (t: Task) => t.kind === 'milestone',
    isLeaf = (t: Task) => !sum_(t) && !isMs(t);
  /** Dated tasks: start and end are set. */
  type Dated = Task & { start: number; end: number };
  const dated = (t: Task): t is Dated => t.start != null;
  const leaves = list.filter((t): t is Dated => isLeaf(t) && dated(t)),
    miles = list.filter((t): t is Dated => isMs(t) && dated(t));
  type Status = '' | 'stDone' | 'stReached' | 'stLate' | 'stRunning' | 'stUpcoming' | 'stPast';
  // without progress, nothing is done or late: past, running or upcoming, from the dates
  const done = (t: Task) => prog && t.progress >= 100;
  const status = (t: Task): Status =>
    t.start == null
      ? ''
      : isMs(t)
        ? done(t)
          ? 'stReached'
          : t.start < today
            ? 'stPast'
            : 'stUpcoming'
        : done(t)
          ? 'stDone'
          : t.end! < today
            ? prog
              ? 'stLate'
              : 'stPast'
            : t.start <= today
              ? 'stRunning'
              : 'stUpcoming';
  const stText = (s: Status) => (s ? X[s] : '');
  const stColor: Record<Status, string | undefined> = {
    '': undefined,
    stDone: GREEN,
    stReached: GREEN,
    stLate: RED,
    stRunning: ACCENT,
    stUpcoming: MUTED,
    stPast: MUTED,
  };
  const typeOf = (t: Task) =>
    t.kind === 'group' ? T.kindGroup : isMs(t) ? T.kindMilestone : sum_(t) ? T.kindSummary : T.kindTask;
  const wAvg = (ts: Dated[]) => {
    let w = 0,
      p = 0;
    for (const t of ts) {
      const d = t.end - t.start + 1;
      w += d;
      p += d * t.progress;
    }
    return w ? p / w / 100 : 0;
  };
  const under = (t: Task) => {
    const out: Task[] = [];
    (function walk(l: Task[]) {
      l.forEach((k) => {
        out.push(k);
        walk(kidsOf(k.id));
      });
    })(kidsOf(t.id));
    return out;
  };
  const durLabel = X.duration(P.settings.workingDays),
    days = (s: number, e: number) => (P.settings.workingDays ? workdays(s, e) : e - s + 1);
  const late = (ts: Task[]) => ts.filter((t) => status(t) === 'stLate').length;
  const sTitle = st({ b: true, sz: 20, color: HEAD }),
    sSub = st({ sz: 10, color: MUTED }),
    sH = st({ b: true, sz: 10, color: WHITE, fill: HEAD, h: 'center' }),
    sHL = st({ b: true, sz: 10, color: WHITE, fill: HEAD, h: 'left', indent: 1 });
  const sSec = st({ b: true, sz: 12, color: HEAD, bB: ['medium', ACCENT] }),
    sSecLine = st({ bB: ['medium', ACCENT] });
  const cell = (o: XStyle = {}) => st(Object.assign({ bB: ['thin', LINE] }, o));
  const title = (sh: XSheet, sub: string) => {
    sh.row(0, { ht: 30 });
    sh.set(0, sh.t0 || 0, planName(c), sTitle);
    sh.set(1, sh.t0 || 0, sub, sSub);
  };
  const stamp = X.exported(T.date(today));

  /* ---------- Synthèse ---------- */
  const y = wb.sheet(X.sheetSummary, { tab: ACCENT, portrait: true });
  y.cols = [1.6, 34, 17, 17, 17, 18, 12, 15];
  y.t0 = 1;
  title(y, X.summaryTitle(stamp));
  let r = 3;
  if (P.description.trim()) {
    y.set(r, 1, P.description.trim(), st({ sz: 10, color: INK, wrap: true, v: 'top' }));
    y.merge(r, 1, r, 7);
    y.row(r, {
      ht: Math.min(
        120,
        15 * Math.max(1, Math.ceil(P.description.length / 110) + (P.description.match(/\n/g) || []).length),
      ),
    });
    r += 2;
  }
  const effort = effortOn(P),
    effortHead = T.colEffort(P.settings.effort);
  if (effort) y.cols.push(14);
  const kpis: ([string, CellValue, XStyle] | null)[] = [
    prog ? [X.kpiProgress, wAvg(leaves), { fmt: '0%' }] : null,
    [X.kpiStart, ext.hasTasks ? dv(ext.taskMin) : '—', { fmt: DATE }],
    [X.kpiEnd, ext.hasTasks ? dv(ext.taskMax) : '—', { fmt: DATE }],
    [X.kpiDuration(P.settings.workingDays), ext.hasTasks ? days(ext.taskMin, ext.taskMax) : '—', {}],
    [X.kpiTasks, leaves.length, {}],
    effort ? [effortHead.toUpperCase(), effortTotal(idx, kidsOf(null)), {}] : null,
    [X.kpiMilestones, miles.length, {}],
    prog ? [X.kpiLate, late(leaves), late(leaves) ? { color: RED } : {}] : null,
  ];
  const kpiCells = kpis.filter((x) => x != null);
  kpiCells.forEach(([lab, val, o], i) => {
    const side: XStyle = i < kpiCells.length - 1 ? { bR: ['medium', WHITE] } : {};
    y.set(
      r,
      1 + i,
      lab,
      st(
        Object.assign({ sz: 8, b: true, color: MUTED, fill: SOFT, h: 'left', indent: 1, v: 'bottom' }, side),
      ),
    );
    y.set(
      r + 1,
      1 + i,
      val,
      st(
        Object.assign({ sz: 14, b: true, color: HEAD, fill: SOFT, h: 'left', indent: 1, v: 'top' }, o, side),
      ),
    );
  });
  y.row(r, { ht: 20 });
  y.row(r + 1, { ht: 30 });
  r += 3;
  const section = (sh: XSheet, row: number, c0: number, c1: number, label: string) => {
    sh.row(row, { ht: 22 });
    sh.set(row, c0, label, sSec);
    for (let k = c0 + 1; k <= c1; k++) sh.set(row, k, null, sSecLine);
  };
  const header = (sh: XSheet, row: number, c0: number, labels: string[], left = 'L') => {
    sh.row(row, { ht: 20 });
    labels.forEach((l, i) => sh.set(row, c0 + i, l, left[i] === 'L' ? sHL : sH));
  };
  /** A table row from column c0: cells left out (null) take no column. */
  const cells = (sh: XSheet, row: number, c0: number, list: ([CellValue, number] | null)[]) =>
    list.filter((x) => x != null).forEach(([v, s], i) => sh.set(row, c0 + i, v, s));
  /** Keeps the items at the progress places `at` only when progress is followed. */
  const progOnly = <T>(list: T[], at: number[]): (T | null)[] =>
    list.map((x, i) => (prog || !at.includes(i) ? x : null));
  section(y, r, 1, 7, X.phases);
  r++;
  header(
    y,
    r,
    1,
    progOnly(X.phaseHeads(durLabel), [4, 6]).filter((x) => x != null),
  );
  r++;
  let b0 = r;
  for (const t of kidsOf(null)) {
    const sub = sum_(t)
        ? under(t).filter((k): k is Dated => isLeaf(k) && dated(k))
        : isLeaf(t) && dated(t)
          ? [t]
          : [],
      n = late(sub);
    y.set(r, 0, null, st({ fill: colorOf(t) }));
    cells(
      y,
      r,
      1,
      progOnly<[CellValue, number]>(
        [
          [t.name, cell({ b: true, h: 'left', indent: 1 })],
          [dv(t.start), cell({ fmt: DATE, h: 'center' })],
          [dv(t.end), cell({ fmt: DATE, h: 'center' })],
          [t.start == null || isMs(t) ? null : days(t.start, t.end!), cell({ h: 'center' })],
          [isMs(t) ? null : t.progress / 100, cell({ fmt: '0%', h: 'right' })],
          [sub.length, cell({ h: 'center' })],
          [n || null, cell({ h: 'center', b: true, color: RED })],
        ],
        [4, 6],
      ),
    );
    y.row(r, { ht: 18 });
    r++;
  }
  if (prog) y.bar(5, b0, r - 1, BAR);
  r++;
  section(y, r, 1, 7, X.byOwner);
  r++;
  header(y, r, 1, [
    ...progOnly(X.ownerHeads, [3, 4, 5]).filter((x) => x != null),
    ...(effort ? [effortHead] : []),
  ]);
  r++;
  const owners = new Map<string, Dated[]>();
  for (const t of leaves) {
    const k = t.owner.trim() || X.unassigned;
    let a = owners.get(k);
    if (!a) owners.set(k, (a = []));
    a.push(t);
  }
  b0 = r;
  for (const [name, ts] of [...owners].sort(
    (a, b) => Number(a[0][0] === '(') - Number(b[0][0] === '(') || a[0].localeCompare(b[0], X.collation),
  )) {
    const n = late(ts),
      // the next end among the tasks not done (without progress: not over)
      next = Math.min(...ts.filter((t) => (prog ? t.progress < 100 : t.end >= today)).map((t) => t.end));
    cells(
      y,
      r,
      1,
      progOnly<[CellValue, number] | null>(
        [
          [name, cell({ h: 'left', indent: 1, i: name[0] === '(', color: name[0] === '(' ? MUTED : INK })],
          [ts.length, cell({ h: 'center' })],
          [ts.reduce((s, t) => s + days(t.start, t.end), 0), cell({ h: 'center' })],
          [ts.filter((t) => t.progress >= 100).length, cell({ h: 'center' })],
          [wAvg(ts), cell({ fmt: '0%', h: 'right' })],
          [n || null, cell({ h: 'center', b: true, color: RED })],
          [isFinite(next) ? dv(next) : null, cell({ fmt: DATE, h: 'center' })],
          effort ? [effortTotal(idx, ts), cell({ h: 'center' })] : null,
        ],
        [3, 4, 5],
      ),
    );
    y.row(r, { ht: 18 });
    r++;
  }
  if (!owners.size) {
    y.set(r, 1, X.noDatedTasks, cell({ i: true, color: MUTED, indent: 1, h: 'left' }));
    r++;
  }
  if (prog) y.bar(5, b0, r - 1, BAR);
  r++;
  // the iterations: PIs (bold) and sprints in date order, with the tasks that end in them
  if (P.iterations.length) {
    section(y, r, 1, 7, X.iterations);
    r++;
    header(y, r, 1, [...X.iterHeads, ...(effort ? [effortHead] : [])]);
    r++;
    const its = [...P.iterations].sort(
      (a, b) => a.start - b.start || Number(b.level === 'pi') - Number(a.level === 'pi'),
    );
    for (const it of its) {
      const pi = it.level === 'pi';
      cells(y, r, 1, [
        [
          pi ? it.name : `${T.colSprint} ${it.name}`,
          cell({ h: 'left', indent: pi ? 1 : 2, b: pi || undefined }),
        ],
        [dv(it.start), cell({ fmt: DATE, h: 'center' })],
        [dv(it.end), cell({ fmt: DATE, h: 'center' })],
        [tasksIn(P, idx, it).length, cell({ h: 'center' })],
        effort ? [iterationEffort(P, idx, it), cell({ h: 'center' })] : null,
      ]);
      y.row(r, { ht: 18 });
      r++;
    }
    r++;
  }
  const nextMs = miles
    .filter((t) => t.start >= today && !done(t))
    .sort((a, b) => a.start - b.start)
    .slice(0, 8);
  if (nextMs.length) {
    section(y, r, 1, 7, X.nextMilestones);
    r++;
    header(y, r, 1, X.nextMsHeads);
    r++;
    for (const t of nextMs) {
      y.set(r, 0, '◆', st({ color: colorOf(t), h: 'center', sz: 9 }));
      y.set(r, 1, t.name, cell({ h: 'left', indent: 1 }));
      y.set(r, 2, dv(t.start), cell({ fmt: DATE, h: 'center' }));
      y.set(
        r,
        3,
        t.start === today ? X.dueToday : X.dueIn(t.start - today),
        cell({ h: 'center', color: MUTED }),
      );
      y.set(r, 4, t.owner, cell({ h: 'center' }));
      y.row(r, { ht: 18 });
      r++;
    }
  }

  /* ---------- Planning: the Gantt chart, one cell per day, week or month ---------- */
  // the iteration rows (PIs, sprints) above the three rows of dates
  const levels = iterationLevels(P),
    H0 = 3 + levels.length;
  const NL = 7,
    R0 = H0 + 3,
    span = ext.max - ext.min + 1,
    mode = span <= 190 ? 'day' : span <= 1400 ? 'week' : 'month';
  const units: { s: number; e: number }[] = [];
  if (mode === 'month') {
    let [yy, mm] = n2ymd(ext.min);
    const [ye, me] = n2ymd(ext.max);
    while ((yy < ye || (yy === ye && mm <= me)) && units.length < 1200) {
      const s = ymd2n(yy, mm, 1);
      if (++mm > 12) {
        mm = 1;
        yy++;
      }
      units.push({ s, e: ymd2n(yy, mm, 1) - 1 });
    }
  } else {
    const step = mode === 'day' ? 1 : 7,
      last = monday(ext.max) + 6;
    for (let d = monday(ext.min); d <= last; d += step) units.push({ s: d, e: d + step - 1 });
  }
  const U = units.length,
    u0 = units[0]!,
    uN = units[U - 1]!,
    [uy0, um0] = n2ymd(u0.s);
  const uIdx = (n: number) =>
    clamp(
      mode === 'day'
        ? n - u0.s
        : mode === 'week'
          ? Math.floor((n - u0.s) / 7)
          : (n2ymd(n)[0] - uy0) * 12 + n2ymd(n)[1] - um0,
      0,
      U - 1,
    );
  // without progress, the progress column (6) is left out: the timeline starts one column earlier
  const NLx = prog ? NL : NL - 1;
  const g = wb.sheet(X.sheetPlanning, {
    tab: '#2E9E8F',
    freeze: { c: NLx, r: R0 },
    titles: `$A:$${xcol(NLx - 1)},$4:$${R0}`,
    zoom: 90,
  });
  if (!prog) dropColumns(g, [6]);
  g.cols = prog ? [7, 34, 14, 11, 11, 7, 9] : [7, 34, 14, 11, 11, 7];
  for (let u = 0; u < U; u++) g.cols.push(mode === 'day' ? 2.9 : mode === 'week' ? 4.4 : 6.2);
  title(g, X.planningTitle(mode, T.date(ext.min), T.date(ext.max), stamp));
  g.set(2, 1, prog ? X.legend : X.legendNoProgress, st({ sz: 8, color: MUTED, i: true }));
  X.planningHeads(P.settings.workingDays).forEach((l, k) => {
    for (let q = 3; q < R0; q++)
      g.set(
        q,
        k,
        q === 3 ? l : null,
        st({
          b: true,
          sz: 10,
          color: WHITE,
          fill: HEAD,
          h: k === 1 ? 'left' : 'center',
          indent: k === 1 ? 1 : undefined,
          bR: ['thin', HEAD2],
        }),
      );
    g.merge(3, k, R0 - 1, k);
  });
  const ym = (n: number) => {
    const a = n2ymd(n);
    return a[0] * 12 + a[1] - 1;
  };
  type Unit = (typeof units)[number];
  const runs = (row: number, key: (u: Unit) => number, label: (u: Unit, n: number) => string, s: number) => {
    for (let a = 0, u = 1; u <= U; u++)
      if (u === U || key(units[u]!) !== key(units[a]!)) {
        g.set(row, NL + a, label(units[a]!, u - a), s);
        for (let k = a + 1; k < u; k++) g.set(row, NL + k, null, s);
        if (u - a > 1) g.merge(row, NL + a, row, NL + u - 1);
        a = u;
      }
  };
  const sTop = st({ b: true, sz: 10, color: WHITE, fill: HEAD, h: 'center', bL: ['thin', HEAD2] }),
    sMid = st({ sz: 8, color: WHITE, fill: HEAD2, h: 'center', bL: ['thin', HEAD] });
  const tIn = P.settings.showToday && today >= u0.s && today <= uN.e ? uIdx(today) : -1;
  const sBot = (u: number, we: boolean) =>
    st({
      sz: 8,
      b: u === tIn,
      color: u === tIn ? WHITE : MUTED,
      fill: u === tIn ? '#E5484D' : we ? '#E4E8EE' : SOFT,
      h: 'center',
      bB: ['thin', '#C9D0DA'],
    });
  // an iteration takes the units it covers (a unit already taken goes to the first one)
  const sIt = st({ b: true, sz: 9, color: HEAD, fill: '#DCE3F5', h: 'center', bL: ['thin', WHITE] }),
    sItNone = st({ fill: SOFT });
  levels.forEach((lv, li) => {
    const row = 3 + li;
    g.row(row, { ht: 16 });
    for (let u = 0; u < U; u++) g.set(row, NL + u, null, sItNone);
    let used = -1;
    for (const it of iterationsOf(P, lv)) {
      if (it.end < u0.s || it.start > uN.e) continue;
      const a = Math.max(uIdx(it.start), used + 1),
        b = uIdx(it.end);
      if (b < a) continue;
      g.set(row, NL + a, it.name, sIt);
      for (let k2 = a + 1; k2 <= b; k2++) g.set(row, NL + k2, null, sIt);
      if (b > a) g.merge(row, NL + a, row, NL + b);
      used = b;
    }
  });
  if (mode === 'day') {
    runs(
      H0,
      (u) => ym(u.s),
      (u, n) => {
        const [yy, mm] = n2ymd(u.s);
        return n >= 6 ? `${MO[mm - 1]} ${yy}` : n >= 3 ? MOS[mm - 1]! : '';
      },
      sTop,
    );
    runs(
      H0 + 1,
      (u) => monday(u.s),
      (u, n) => (n >= 2 ? T.week(isoWeek(u.s)) : ''),
      sMid,
    );
    units.forEach((u, i) => g.set(H0 + 2, NL + i, n2ymd(u.s)[2], sBot(i, dow(u.s) >= 5)));
  } else if (mode === 'week') {
    runs(
      H0,
      (u) => ym(u.s),
      (u, n) => {
        const [yy, mm] = n2ymd(u.s);
        return n >= 3 ? `${MOS[mm - 1]} ${yy}` : n >= 2 ? MOS[mm - 1]! : '';
      },
      sTop,
    );
    units.forEach((u, i) => {
      g.set(H0 + 1, NL + i, T.week(isoWeek(u.s)), sMid);
      g.set(H0 + 2, NL + i, n2ymd(u.s)[2], sBot(i, false));
    });
  } else {
    runs(
      H0,
      (u) => n2ymd(u.s)[0],
      (u) => String(n2ymd(u.s)[0]),
      sTop,
    );
    runs(
      H0 + 1,
      (u) => Math.floor(ym(u.s) / 3),
      (u, n) => (n >= 2 ? T.quarter(Math.floor((n2ymd(u.s)[1] - 1) / 3) + 1) : ''),
      sMid,
    );
    units.forEach((u, i) => g.set(H0 + 2, NL + i, MOS[n2ymd(u.s)[1] - 1], sBot(i, false)));
  }
  [H0, H0 + 1, H0 + 2].forEach((k) => g.row(k, { ht: k === H0 ? 18 : 14 }));
  // column backgrounds: markers, today, weekends; separators at week / month / year starts
  const bg: (string | null)[] = new Array<string | null>(U).fill(null),
    mkLab = new Map<number, { t: string; c: string }>();
  if (mode === 'day')
    units.forEach((u, i) => {
      if (dow(u.s) >= 5) bg[i] = '#F1F3F6';
    });
  if (tIn >= 0) bg[tIn] = '#FCE4E4';
  for (const m of P.markers) {
    const a = uIdx(m.date),
      b = uIdx(m.end ?? m.date),
      mc = safeColor(m.color);
    if ((m.end ?? m.date) < u0.s || m.date > uN.e) continue;
    for (let u = a; u <= b; u++) bg[u] = mix(mc, WHITE, 0.78);
    if (m.label) mkLab.set(a, { t: (mkLab.has(a) ? mkLab.get(a)!.t + ' · ' : '') + m.label, c: mc });
  }
  for (const [u, m] of mkLab)
    g.set(2, NL + u, '▾ ' + m.t, st({ sz: 8, b: true, color: mix(m.c, '#000000', 0.25) }));
  const sep = units.map(
    (u, i) =>
      i > 0 &&
      (mode === 'day'
        ? dow(u.s) === 0
        : mode === 'week'
          ? ym(u.s) !== ym(units[i - 1]!.s)
          : n2ymd(u.s)[1] === 1),
  );
  const emptyS = units.map((u, i) =>
    st({ fill: bg[i] || undefined, bL: sep[i] ? ['thin', LINE] : undefined }),
  );
  list.forEach((t, i) => {
    const row = R0 + i,
      d = idx.depth.get(t.id) || 0,
      sum = sum_(t),
      tc = colorOf(t),
      base: XStyle = { b: sum || undefined, fill: sum && !d ? SOFT : undefined };
    g.row(row, { ht: 17, lvl: Math.min(d, 7) });
    g.set(
      row,
      0,
      idx.wbs.get(t.id),
      cell(Object.assign({ color: MUTED, h: 'left', sz: 9 }, base, { b: undefined })),
    );
    g.set(row, 1, t.name, cell(Object.assign({ h: 'left', indent: d + 1 }, base)));
    g.set(row, 2, t.owner, cell(Object.assign({ h: 'left', color: MUTED }, base, { b: undefined })));
    g.set(row, 3, dv(t.start), cell(Object.assign({ fmt: DATE, h: 'center' }, base)));
    g.set(row, 4, dv(t.end), cell(Object.assign({ fmt: DATE, h: 'center' }, base)));
    g.set(
      row,
      5,
      isMs(t) ? null : durationOf(P.settings, t, t.start, t.end),
      cell(Object.assign({ h: 'center' }, base, prog ? {} : { bR: ['thin', '#C9D0DA'] as Border })),
    );
    g.set(
      row,
      6,
      isMs(t) || t.start == null ? null : t.progress / 100,
      cell(Object.assign({ fmt: '0%', h: 'right', bR: ['thin', '#C9D0DA'] as Border }, base)),
    );
    const a = t.start == null ? -1 : uIdx(t.start),
      b = t.start == null ? -2 : uIdx(t.end!),
      off = t.start != null && (t.end! < u0.s || t.start > uN.e);
    const full = sum ? mix(tc, HEAD, 0.5) : tc,
      edge: XStyle = { bT: ['medium', WHITE], bB: ['medium', WHITE] },
      sDone = st(Object.assign({ fill: full }, edge)),
      sRest = st(Object.assign({ fill: mix(full, WHITE, sum ? 0.5 : 0.62) }, edge));
    // without progress, the whole bar has the task's colour
    const doneEnd = !prog
      ? Infinity
      : t.start == null
        ? 0
        : t.start + Math.round(((t.end! - t.start + 1) * t.progress) / 100) - 1;
    for (let u = 0; u < U; u++) {
      const un = units[u]!;
      if (u < a || u > b || off) g.set(row, NL + u, null, emptyS[u]!);
      else if (isMs(t))
        g.set(
          row,
          NL + u,
          '◆',
          st({
            color: tc,
            sz: 11,
            h: 'center',
            fill: bg[u] || undefined,
            bL: sep[u] ? ['thin', LINE] : undefined,
          }),
        );
      else
        g.set(
          row,
          NL + u,
          null,
          (Math.max(t.start!, un.s) + Math.min(t.end!, un.e)) / 2 <= doneEnd ? sDone : sRest,
        );
    }
  });
  if (!list.length) g.set(R0, 1, X.noTasks, cell({ i: true, color: MUTED, indent: 1, h: 'left' }));
  if (prog) g.bar(6, R0, R0 + list.length - 1, BAR);

  /* ---------- Tâches ---------- */
  const k = wb.sheet(X.sheetTasks, { tab: '#D2933A', freeze: { c: 2, r: 4 }, titles: '$4:$4' });
  // the columns in place: the effort (written at 20) after the duration, the custom
  // columns (30 and after) before the notes; progress (7) only when followed
  const EFFORT = 20,
    ITER = 25,
    CUSTOM = 30;
  const place = [
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    ...(effort ? [EFFORT] : []),
    ...levels.map((_l, i) => ITER + i),
    ...(prog ? [7] : []),
    8,
    9,
    ...P.fields.map((_f, i) => CUSTOM + i),
    10,
  ];
  const WIDTH: Record<number, number> = {
    0: 8,
    1: 46,
    2: 15,
    3: 18,
    4: 12,
    5: 12,
    6: 13,
    7: 13,
    8: 12,
    9: 15,
    10: 60,
  };
  const heads = X.taskHeads(durLabel);
  const headOf = (c: number) =>
    c === EFFORT
      ? effortHead
      : c >= CUSTOM
        ? P.fields[c - CUSTOM]!.name
        : c >= ITER
          ? levels[c - ITER] === 'pi'
            ? T.colPi
            : T.colSprint
          : heads[c]!;
  const alignOf = (c: number) =>
    c === EFFORT
      ? '-'
      : c >= CUSTOM
        ? P.fields[c - CUSTOM]!.type === 'number'
          ? '-'
          : 'L'
        : c >= ITER
          ? '-'
          : 'LLLL-----LL'[c]!;
  placeColumns(k, (c) => (place.includes(c) ? place.indexOf(c) : null));
  k.cols = place.map((c) => WIDTH[c] ?? (c === EFFORT || (c >= ITER && c < CUSTOM) ? 12 : 18));
  title(k, X.tasksTitle(stamp));
  header(k, 3, 0, place.map(headOf), place.map(alignOf).join(''));
  list.forEach((t, i) => {
    const row = 4 + i,
      d = idx.depth.get(t.id) || 0,
      sum = sum_(t),
      s = status(t),
      base: XStyle = { b: sum || undefined, fill: sum ? SOFT : i % 2 ? '#FAFBFC' : undefined };
    k.row(row, { lvl: Math.min(d, 7) });
    k.set(
      row,
      0,
      idx.wbs.get(t.id),
      cell(Object.assign({ h: 'left', color: MUTED }, base, { b: undefined })),
    );
    k.set(row, 1, t.name, cell(Object.assign({ h: 'left', indent: d }, base)));
    k.set(row, 2, typeOf(t), cell(Object.assign({ h: 'left', color: MUTED }, base, { b: undefined })));
    k.set(row, 3, t.owner, cell(Object.assign({ h: 'left' }, base)));
    k.set(row, 4, dv(t.start), cell(Object.assign({ fmt: DATE, h: 'center' }, base)));
    k.set(row, 5, dv(t.end), cell(Object.assign({ fmt: DATE, h: 'center' }, base)));
    k.set(
      row,
      6,
      isMs(t) ? null : durationOf(P.settings, t, t.start, t.end),
      cell(Object.assign({ h: 'center' }, base)),
    );
    k.set(
      row,
      7,
      t.start == null || isMs(t) ? null : t.progress / 100,
      cell(Object.assign({ fmt: '0%', h: 'right' }, base)),
    );
    k.set(
      row,
      8,
      stText(s),
      cell(Object.assign({ h: 'center' }, base, { b: s === 'stLate' || undefined, color: stColor[s] })),
    );
    k.set(
      row,
      9,
      (idx.pred.get(t.id) || []).map((x) => idx.wbs.get(x.from)).join(', '),
      cell(Object.assign({ h: 'left' }, base, { b: undefined })),
    );
    k.set(
      row,
      10,
      t.notes,
      cell(Object.assign({ h: 'left', wrap: true, color: MUTED }, base, { b: undefined })),
    );
    k.set(row, EFFORT, isMs(t) ? null : effortOf(idx, t), cell(Object.assign({ h: 'center' }, base)));
    levels.forEach((lv, li) =>
      k.set(
        row,
        ITER + li,
        iterationOfTask(P, t, lv, idx)?.name ?? null,
        cell(Object.assign({ h: 'center' }, base, { b: undefined })),
      ),
    );
    P.fields.forEach((f, i) =>
      k.set(
        row,
        CUSTOM + i,
        t.custom[f.id] ?? null,
        cell(Object.assign({ h: f.type === 'number' ? 'center' : 'left' }, base, { b: undefined })),
      ),
    );
  });
  k.filter = `A4:${xcol(place.length - 1)}${4 + Math.max(1, list.length)}`;
  if (prog) k.bar(7, 4, 3 + list.length, BAR);

  /* ---------- Jalons et repères ---------- */
  const j = wb.sheet(X.sheetMilestones, { tab: '#8A6BBF', portrait: true });
  j.cols = [1.6, 44, 14, 14, 16, 20];
  j.t0 = 1;
  title(j, X.milestonesTitle(stamp));
  r = 3;
  section(j, r, 1, 5, X.milestones);
  r++;
  header(j, r, 1, X.milestoneHeads);
  r++;
  for (const t of [...miles].sort((a, b) => a.start - b.start)) {
    const s = status(t);
    j.set(r, 0, '◆', st({ color: colorOf(t), h: 'center', sz: 9 }));
    j.set(r, 1, t.name, cell({ h: 'left', indent: 1 }));
    j.set(r, 2, idx.wbs.get(t.id), cell({ h: 'center', color: MUTED }));
    j.set(r, 3, dv(t.start), cell({ fmt: DATE, h: 'center' }));
    j.set(r, 4, stText(s), cell({ h: 'center', color: stColor[s] }));
    j.set(r, 5, t.owner, cell({ h: 'center' }));
    r++;
  }
  if (!miles.length) {
    j.set(r, 1, X.noMilestones, cell({ i: true, color: MUTED, indent: 1, h: 'left' }));
    r++;
  }
  r++;
  section(j, r, 1, 5, X.markers);
  r++;
  header(j, r, 1, X.markerHeads);
  r++;
  for (const m of [...P.markers].sort((a, b) => a.date - b.date)) {
    j.set(r, 0, null, st({ fill: safeColor(m.color) }));
    j.set(r, 1, m.label || X.noLabel, cell({ h: 'left', indent: 1 }));
    j.set(r, 2, m.end != null ? X.period : X.date, cell({ h: 'center', color: MUTED }));
    j.set(r, 3, dv(m.date), cell({ fmt: DATE, h: 'center' }));
    j.set(r, 4, dv(m.end), cell({ fmt: DATE, h: 'center' }));
    j.set(r, 5, m.end != null ? m.end - m.date + 1 : null, cell({ h: 'center' }));
    r++;
  }
  if (!P.markers.length) j.set(r, 1, X.noMarkers, cell({ i: true, color: MUTED, indent: 1, h: 'left' }));

  /* ---------- Dépendances ---------- */
  const dp = wb.sheet(X.sheetDeps, { tab: '#667489', freeze: { r: 4 }, titles: '$4:$4' });
  dp.cols = [8, 38, 13, 5, 8, 38, 13, 12];
  title(dp, X.depsTitle(stamp));
  header(dp, 3, 0, X.depHeads, 'LL--LL--');
  const deps = P.deps
    .map((x) => [getTask(idx, x.from), getTask(idx, x.to)] as const)
    .filter((x): x is readonly [Task, Task] => !!x[0] && !!x[1])
    .sort((a, b) => list.indexOf(a[0]) - list.indexOf(b[0]) || list.indexOf(a[1]) - list.indexOf(b[1]));
  deps.forEach(([a, b], i) => {
    const row = 4 + i,
      slack = a.end == null || b.start == null ? null : b.start - a.end - (isMs(a) || isMs(b) ? 0 : 1),
      f: XStyle = { fill: i % 2 ? '#FAFBFC' : undefined };
    dp.set(row, 0, idx.wbs.get(a.id), cell(Object.assign({ h: 'left', color: MUTED }, f)));
    dp.set(row, 1, a.name, cell(Object.assign({ h: 'left' }, f)));
    dp.set(row, 2, dv(a.end), cell(Object.assign({ fmt: DATE, h: 'center' }, f)));
    dp.set(row, 3, '→', cell(Object.assign({ h: 'center', color: MUTED }, f)));
    dp.set(row, 4, idx.wbs.get(b.id), cell(Object.assign({ h: 'left', color: MUTED }, f)));
    dp.set(row, 5, b.name, cell(Object.assign({ h: 'left' }, f)));
    dp.set(row, 6, dv(b.start), cell(Object.assign({ fmt: DATE, h: 'center' }, f)));
    dp.set(
      row,
      7,
      slack,
      cell(
        Object.assign(
          {
            h: 'center',
            b: (slack != null && slack < 0) || undefined,
            color: slack != null && slack < 0 ? RED : INK,
          },
          f,
        ),
      ),
    );
  });
  if (!deps.length) dp.set(4, 1, X.noDeps, cell({ i: true, color: MUTED, h: 'left' }));
  else dp.filter = `A4:H${4 + deps.length}`;
  return wb;
}

export async function exportXLSX(c: IoCtx): Promise<void> {
  try {
    download(c, await buildXLSX(c).blob(), fileBaseName(c) + '.xlsx');
    toast(c, c.t.xlsxDone);
  } catch (err) {
    console.error(err);
    toast(c, c.t.xlsxFailed, true);
  }
}
