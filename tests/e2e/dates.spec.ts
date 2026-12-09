// Legacy section "Dates / DST": date maths in four time zones.
import { test } from '@playwright/test';
import { fresh, checks } from './helpers';

test('Dates / DST', async ({ browser }) => {
  test.setTimeout(120_000);
  const { eq } = checks();
  for (const tz of ['Europe/Paris', 'America/New_York', 'Pacific/Auckland', 'Asia/Kolkata']) {
    const { ctx, page } = await fresh(browser, { tz });
    const r = await page.evaluate(() => {
      const { ymd2n, n2ymd, iso, fr, dow, isoWeek, parseIso, parseDateInput, workdays, addWorkdays } = ganttApp.dates;
      const out: any = { bad: [] };
      for (let n = ymd2n(2024, 1, 1); n < ymd2n(2028, 1, 1); n++) {
        const s = iso(n); if (parseIso(s) !== n) out.bad.push('iso ' + s);
        if (parseDateInput(fr(n)) !== n) out.bad.push('fr ' + fr(n));
        if ((n2ymd(n)[2] === 1) && dow(n) !== ((new Date(Date.UTC(...(n2ymd(n).map((v, i) => i === 1 ? v - 1 : v) as [number, number, number]))).getUTCDay() + 6) % 7)) out.bad.push('dow ' + s);
      }
      out.weeks = [isoWeek(ymd2n(2026, 1, 1)), isoWeek(ymd2n(2026, 12, 31)), isoWeek(ymd2n(2027, 1, 3)), isoWeek(ymd2n(2024, 12, 30)), isoWeek(ymd2n(2020, 12, 31))];
      out.span = ymd2n(2026, 3, 30) - ymd2n(2026, 3, 28);  // across EU DST
      out.spanUS = ymd2n(2026, 11, 2) - ymd2n(2026, 10, 31);
      out.work = [workdays(ymd2n(2026, 11, 9), ymd2n(2026, 11, 22)), addWorkdays(ymd2n(2026, 11, 9), 6) - ymd2n(2026, 11, 9)];
      return out;
    });
    eq(r.bad.length, 0, tz + ': 4 years of date round-trips'); eq(r.weeks, [1, 53, 53, 1, 53], tz + ': ISO weeks'); eq([r.span, r.spanUS], [2, 2], tz + ': day spans across DST');
    eq(r.work, [10, 7], tz + ': working-day maths');
    await ctx.close();
  }
});
