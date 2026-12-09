import { afterEach, describe, expect, it } from 'vitest';
import {
  addWorkdays,
  dow,
  fr,
  iso,
  isoWeek,
  monday,
  n2ymd,
  nearestMonday,
  parseDateInput,
  parseIso,
  todayN,
  validYmd,
  workdays,
  ymd2n,
} from '../../../src/core/dates';

const MON = ymd2n(2026, 11, 9); // Monday 9 November 2026
const day = (offset: number) => MON + offset; // 0 = Monday … 5 = Saturday, 6 = Sunday
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Reference implementation: look at every day. */
const countWeekdays = (s: number, e: number) => {
  let c = 0;
  for (let d = s; d <= e; d++) if (dow(d) < 5) c++;
  return c;
};

describe('day numbers', () => {
  it('counts days from 1970-01-01 UTC', () => {
    expect(ymd2n(1970, 1, 1)).toBe(0);
    expect(ymd2n(1970, 1, 2)).toBe(1);
    expect(ymd2n(1969, 12, 31)).toBe(-1);
    expect(ymd2n(2000, 3, 1) - ymd2n(2000, 2, 28)).toBe(2); // 2000 is a leap year
    expect(ymd2n(2100, 3, 1) - ymd2n(2100, 2, 28)).toBe(1); // 2100 is not
  });

  it('round-trips every day from 1900 to 2100', () => {
    let bad = 0;
    for (let n = ymd2n(1900, 1, 1); n <= ymd2n(2100, 12, 31); n++) {
      const [y, m, d] = n2ymd(n);
      if (ymd2n(y, m, d) !== n || parseIso(iso(n)) !== n || parseDateInput(fr(n)) !== n) bad++;
    }
    expect(bad).toBe(0);
  });

  it('rolls over out-of-range parts like Date.UTC', () => {
    expect(ymd2n(2026, 2, 29)).toBe(ymd2n(2026, 3, 1));
    expect(ymd2n(2026, 13, 1)).toBe(ymd2n(2027, 1, 1));
  });

  // Known quirk, kept as shipped: Date.UTC reads years 0-99 as 1900-1999, so those
  // years cannot be represented and their ISO dates are refused by the loader.
  it('reads years 0-99 as 1900-1999 (Date.UTC behaviour)', () => {
    expect(ymd2n(5, 1, 1)).toBe(ymd2n(1905, 1, 1));
    expect(validYmd(99, 1, 1)).toBeUndefined();
    expect(parseIso('0099-01-01')).toBeUndefined();
  });
});

describe('formatting', () => {
  it('iso() gives YYYY-MM-DD with a four-digit year, null for no date', () => {
    expect(iso(ymd2n(2026, 3, 5))).toBe('2026-03-05');
    expect(iso(ymd2n(950, 1, 1))).toBe('0950-01-01');
    expect(iso(null)).toBeNull();
    expect(iso(undefined)).toBeNull();
  });

  it("fr() gives DD/MM/YYYY, '' for no date", () => {
    expect(fr(ymd2n(2026, 3, 5))).toBe('05/03/2026');
    expect(fr(null)).toBe('');
  });
});

describe('time zones', () => {
  const saved = process.env.TZ;
  afterEach(() => {
    process.env.TZ = saved;
  });

  it.each(['Europe/Paris', 'America/New_York', 'Pacific/Auckland', 'Asia/Kolkata', 'UTC'])(
    'only todayN() depends on the zone (%s)',
    (tz) => {
      process.env.TZ = tz;
      expect(ymd2n(2026, 3, 29) - ymd2n(2026, 3, 28)).toBe(1); // EU DST change
      expect(ymd2n(2026, 11, 2) - ymd2n(2026, 10, 31)).toBe(2); // US DST change
      // todayN reads the local calendar date, whatever the UTC time is
      expect(todayN(new Date(2026, 2, 29, 0, 30))).toBe(ymd2n(2026, 3, 29));
      expect(todayN(new Date(2026, 2, 29, 23, 30))).toBe(ymd2n(2026, 3, 29));
    },
  );
});

describe('weeks', () => {
  it('dow() is 0 on Monday … 6 on Sunday, also before 1970', () => {
    expect(dow(0)).toBe(3); // 1970-01-01 was a Thursday
    expect(WEEKDAYS.map((_, i) => dow(day(i)))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(dow(ymd2n(1969, 12, 29))).toBe(0);
    expect(dow(ymd2n(1900, 1, 1))).toBe(0);
  });

  it('monday() is the Monday on or before the day', () => {
    for (let i = 0; i < 7; i++) expect(monday(day(i))).toBe(MON);
    expect(monday(day(7))).toBe(MON + 7);
  });

  it('nearestMonday() rounds to the closest Monday, ties to the later one', () => {
    expect(nearestMonday(day(3))).toBe(MON); // Thursday: 3 days back, 4 ahead
    expect(nearestMonday(day(4))).toBe(MON + 7); // Friday: 4 back, 3 ahead
    expect(nearestMonday(day(3.4))).toBe(MON);
    expect(nearestMonday(day(3.5))).toBe(MON + 7);
    expect(nearestMonday(day(-3))).toBe(MON); // previous Friday
  });

  it('isoWeek() follows ISO 8601 at year boundaries', () => {
    expect(isoWeek(ymd2n(2026, 1, 1))).toBe(1);
    expect(isoWeek(ymd2n(2026, 12, 31))).toBe(53);
    expect(isoWeek(ymd2n(2027, 1, 3))).toBe(53);
    expect(isoWeek(ymd2n(2027, 1, 4))).toBe(1);
    expect(isoWeek(ymd2n(2024, 12, 30))).toBe(1);
    expect(isoWeek(ymd2n(2020, 12, 31))).toBe(53);
    expect(isoWeek(ymd2n(2021, 1, 3))).toBe(53);
  });
});

describe('parsing', () => {
  it('validYmd() refuses dates that do not exist', () => {
    expect(validYmd(2024, 2, 29)).toBe(ymd2n(2024, 2, 29));
    expect(validYmd(2026, 2, 29)).toBeUndefined();
    expect(validYmd(2026, 4, 31)).toBeUndefined();
    expect(validYmd(2026, 13, 1)).toBeUndefined();
    expect(validYmd(0, 1, 1)).toBeUndefined();
  });

  it('parseIso() accepts exactly YYYY-MM-DD', () => {
    expect(parseIso('2026-11-12')).toBe(ymd2n(2026, 11, 12));
    for (const bad of [
      '2026-11-1',
      '2026/11/12',
      ' 2026-11-12',
      '2026-02-30',
      '2026-13-45',
      '',
      null,
      20261112,
    ])
      expect(parseIso(bad)).toBeUndefined();
  });

  it('parseDateInput() accepts the usual French forms', () => {
    const d = ymd2n(2026, 11, 12);
    for (const s of [
      '12/11/2026',
      '12/11/26',
      '12.11.2026',
      '12-11-2026',
      '12 11 2026',
      ' 12/11/2026 ',
      '2026-11-12',
    ])
      expect(parseDateInput(s)).toBe(d);
    expect(parseDateInput('1/2/2026')).toBe(ymd2n(2026, 2, 1));
    expect(parseDateInput('12/11', 2030)).toBe(ymd2n(2030, 11, 12));
    expect(parseDateInput('12/11')).toBe(ymd2n(n2ymd(todayN())[0], 11, 12));
  });

  it("parseDateInput() gives null for '' and undefined for an invalid date", () => {
    expect(parseDateInput('')).toBeNull();
    expect(parseDateInput('   ')).toBeNull();
    expect(parseDateInput(null)).toBeNull();
    for (const bad of ['31/02/2026', '12/13/2026', 'demain', '12/11/2026/1', '2026-11'])
      expect(parseDateInput(bad)).toBeUndefined();
  });
});

describe('workdays()', () => {
  it('counts Monday to Friday, both ends included', () => {
    expect(workdays(day(0), day(4))).toBe(5); // Mon-Fri
    expect(workdays(day(0), day(6))).toBe(5); // Mon-Sun
    expect(workdays(day(5), day(6))).toBe(0); // Sat-Sun
    expect(workdays(day(5), day(5))).toBe(0); // Saturday alone
    expect(workdays(day(6), day(6))).toBe(0); // Sunday alone
    expect(workdays(day(2), day(2))).toBe(1); // Wednesday alone
    expect(workdays(day(4), day(7))).toBe(2); // Fri-Mon across a weekend
    expect(workdays(day(3), day(8))).toBe(4); // Thu-Tue
    expect(workdays(day(5), day(7))).toBe(1); // Sat-Mon
    expect(workdays(day(0), day(13))).toBe(10); // two full weeks
    expect(workdays(day(-2), day(15))).toBe(12); // Sat .. Tue two weeks later
  });

  it('gives 0 for an empty range (end = start - 1)', () => {
    for (let i = 0; i < 7; i++) expect(workdays(day(i), day(i - 1))).toBe(0);
  });

  it.each(WEEKDAYS.map((name, i) => [name, i] as const))(
    'matches a day-by-day count for ranges starting on %s, 1 to 40 days long',
    (_name, i) => {
      for (let len = 1; len <= 40; len++) {
        const s = day(i),
          e = s + len - 1;
        expect(workdays(s, e), `${len} days`).toBe(countWeekdays(s, e));
      }
    },
  );

  it('is additive over adjacent ranges', () => {
    for (let a = -10; a < 10; a++)
      for (let b = a; b < a + 20; b++) {
        const s = day(a),
          m = day(b),
          e = day(b + 9);
        expect(workdays(s, e)).toBe(workdays(s, m) + workdays(m + 1, e));
      }
  });
});

describe('addWorkdays()', () => {
  it('ends a span of n working days', () => {
    expect(addWorkdays(day(0), 5)).toBe(day(4)); // Mon + 5 -> Fri
    expect(addWorkdays(day(0), 6)).toBe(day(7)); // Mon + 6 -> next Mon
    expect(addWorkdays(day(4), 2)).toBe(day(7)); // Fri + 2 -> Mon
    expect(addWorkdays(day(2), 1)).toBe(day(2)); // one day: the start itself
  });

  it('does not count a weekend start day', () => {
    expect(addWorkdays(day(5), 1)).toBe(day(7)); // Sat + 1 -> Mon
    expect(addWorkdays(day(6), 5)).toBe(day(11)); // Sun + 5 -> Fri
  });

  it('gives the start for n <= 1 on a working day, and for n <= 0 on any day', () => {
    expect(addWorkdays(day(1), 0)).toBe(day(1));
    expect(addWorkdays(day(1), -3)).toBe(day(1));
    expect(addWorkdays(day(5), 0)).toBe(day(5)); // a Saturday stays a Saturday
  });

  it.each(WEEKDAYS.map((name, i) => [name, i] as const))(
    'is the inverse of workdays() from a %s, for 1 to 40 days',
    (_name, i) => {
      for (let n = 1; n <= 40; n++) {
        const s = day(i),
          e = addWorkdays(s, n);
        expect(dow(e), `n = ${n}`).toBeLessThan(5); // ends on a working day
        expect(workdays(s, e), `n = ${n}`).toBe(n);
        expect(workdays(s, e - 1), `n = ${n}`).toBe(n - 1); // and not later than needed
      }
    },
  );
});
