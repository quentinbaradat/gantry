/**
 * Calendar dates as day numbers.
 *
 * A date is an integer: days since 1970-01-01 UTC (that day is 0, a Thursday).
 * All arithmetic is done on these integers, so no time zone or daylight-saving
 * change can shift a day. Only `todayN` looks at the local clock.
 *
 * The month and weekday names are French UI strings; they move to i18n/ in phase 2.
 */

/** Days since 1970-01-01 UTC. */
export type DayNumber = number;

export const MS_DAY = 864e5;
export const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;
export const MONTHS_S = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;
/** Weekday initials, Monday first. */
export const DOW = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;

export const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Day number of a calendar date (month 1-12). Out-of-range parts roll over, as in Date.UTC. */
export const ymd2n = (y: number, m: number, d: number): DayNumber =>
  Math.round(Date.UTC(y, m - 1, d) / MS_DAY);

/** [year, month 1-12, day] of a day number. */
export const n2ymd = (n: DayNumber): [number, number, number] => {
  const d = new Date(n * MS_DAY);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
};

/** YYYY-MM-DD, or null for a missing date. */
export function iso(n: DayNumber): string;
export function iso(n: DayNumber | null | undefined): string | null;
export function iso(n: DayNumber | null | undefined): string | null {
  if (n == null) return null;
  const [y, m, d] = n2ymd(n);
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

/** DD/MM/YYYY, or '' for a missing date. */
export const fr = (n: DayNumber | null | undefined): string => {
  if (n == null) return '';
  const [y, m, d] = n2ymd(n);
  return `${pad2(d)}/${pad2(m)}/${y}`;
};

/** Today's local calendar date as a day number. */
export const todayN = (now: Date = new Date()): DayNumber =>
  ymd2n(now.getFullYear(), now.getMonth() + 1, now.getDate());

/** Day of the week: 0 = Monday … 6 = Sunday. */
export const dow = (n: DayNumber): number => (((n + 3) % 7) + 7) % 7;
/** The Monday on or before n. */
export const monday = (n: DayNumber): DayNumber => n - dow(n);
/** The Monday nearest to a fractional day position (ties go to the later Monday). */
export const nearestMonday = (v: number): DayNumber => monday(Math.round(v) + 3);

/** ISO 8601 week number (1-53). */
export function isoWeek(n: DayNumber): number {
  const th = monday(n) + 3;
  return Math.floor((th - ymd2n(n2ymd(th)[0], 1, 1)) / 7) + 1;
}

/** Day number of a real calendar date, or undefined (no rollover: 31/02 is invalid). */
export function validYmd(y: number, m: number, d: number): DayNumber | undefined {
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const n = ymd2n(y, m, d),
    c = n2ymd(n);
  return c[0] === y && c[1] === m && c[2] === d ? n : undefined;
}

/** Strict YYYY-MM-DD (the file format). Anything else gives undefined. */
export function parseIso(s: unknown): DayNumber | undefined {
  const m = typeof s === 'string' && s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? validYmd(+m[1]!, +m[2]!, +m[3]!) : undefined;
}

/**
 * Lenient user input: 12/11/2026, 12/11/26, 12.11, 2026-11-12.
 * '' gives null, an invalid date gives undefined. A missing year is `refYear`,
 * or the current year; a two-digit year is 20xx.
 */
export function parseDateInput(input: unknown, refYear?: number): DayNumber | null | undefined {
  const s = String(input ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return validYmd(+m[1]!, +m[2]!, +m[3]!);
  m = s.match(/^(\d{1,2})[/.\- ](\d{1,2})(?:[/.\- ](\d{2,4}))?$/);
  if (!m) return undefined;
  let y = m[3] ? +m[3] : (refYear ?? n2ymd(todayN())[0]);
  if (y < 100) y += 2000;
  return validYmd(y, +m[2]!, +m[1]!);
}

/**
 * Number of working days (Monday to Friday) from s to e, both included.
 * An empty range (e = s - 1) gives 0. A reversed range (e < s - 1) gives a meaningless
 * negative number: callers must not pass one.
 */
export const workdays = (s: DayNumber, e: DayNumber): number => {
  const n = e - s + 1,
    w = Math.floor(n / 7);
  let c = w * 5;
  for (let i = 0; i < n % 7; i++) if (dow(s + w * 7 + i) < 5) c++;
  return c;
};

/**
 * The day on which a span of n working days starting at s ends: the smallest d >= s
 * with workdays(s, d) >= n. If s is a weekend day it does not count. n <= 1 on a
 * working day gives s.
 */
export function addWorkdays(s: DayNumber, n: number): DayNumber {
  let c = dow(s) < 5 ? 1 : 0,
    d = s;
  while (c < n) {
    d++;
    if (dow(d) < 5) c++;
  }
  return d;
}
