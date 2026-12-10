// Reporter that counts the checks (named soft assertions) each project actually ran,
// per legacy section, and compares them with the legacy suite (legacy-checks.json):
// count per section and check names. It also prints the console errors and warnings
// the pages logged (the legacy suite printed them without failing) and the measured
// performance values.
//
// A section is the nearest enclosing test.step named after a legacy section, or else
// the test title. Only the last retry of a test is counted.
// Checks of tests that are not legacy sections (added since the port) are counted apart.
// A browser's `-perf` project (the @perf test, run alone after the others: playwright.config.ts)
// is counted with that browser.
// Set PARITY_STRICT=1 to fail the run when a project that ran every section differs.
// In GitHub Actions it also writes every failed check, with its received value, as one notice
// per project: GitHub keeps only 10 error annotations per step, so the github reporter's
// own annotations (one per failed check) lose the rest.
import type { FullConfig, Reporter, Suite, TestCase, TestResult, TestStep, FullResult } from '@playwright/test/reporter';
import { appendFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

type Pair = [section: string, name: string];
const legacy: { chromium: Pair[]; firefox: Pair[] } = JSON.parse(readFileSync(join(import.meta.dirname, 'legacy-checks.json'), 'utf8'));
const SECTIONS = [...new Set(legacy.chromium.map(([s]) => s))];
/** Port-side disambiguation of names that repeated in the legacy suite: "… [2/5]". */
const baseName = (n: string) => n.replace(/ \[\d+\/\d+\]$/, '');

export default class CheckCountReporter implements Reporter {
  private outDir = 'test-results';
  private runs = new Map<string, { project: string; checks: Pair[]; failed: number; extra: number; extraFailed: number; skippedSteps: string[]; failures: string[]; test: TestCase; result?: TestResult }>();

  onBegin(config: FullConfig, _suite: Suite) {
    this.outDir = config.projects[0]?.outputDir ?? this.outDir;
  }

  onTestBegin(test: TestCase, result: TestResult) {
    // a retry starts over
    // a browser's @perf project (`chrome-perf`, run alone after `chrome`) counts as that browser
    this.runs.set(test.id, { project: (test.parent.project()?.name ?? '?').replace(/-perf$/, ''), checks: [], failed: 0, extra: 0, extraFailed: 0, skippedSteps: [], failures: [], test, result });
  }

  onStepEnd(test: TestCase, _result: TestResult, step: TestStep) {
    const run = this.runs.get(test.id); if (!run) return;
    if (step.category === 'test.step') for (const a of step.annotations ?? []) if (a.type === 'skip') run.skippedSteps.push(`${test.title} > ${step.title}: ${a.description ?? ''}`);
    if (step.category !== 'expect') return;
    if (step.error) {
      // the check's name, then the matcher's message (expected / received), shortened
      const msg = (step.error.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim() && !/^\s+at /.test(l)).slice(1, 14).join('\n');
      run.failures.push(`${test.title} > ${step.title}\n${msg.length > 1500 ? msg.slice(0, 1500) + ' …' : msg}`);
    }
    let section = test.title;
    for (let s: TestStep | undefined = step.parent; s; s = s.parent) if (s.category === 'test.step' && SECTIONS.includes(s.title)) { section = s.title; break; }
    if (!SECTIONS.includes(section)) { run.extra++; if (step.error) run.extraFailed++; return; }
    run.checks.push([section, baseName(step.title)]);
    if (step.error) run.failed++;
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const run = this.runs.get(test.id); if (run) run.result = result;
  }

  async onEnd(_result: FullResult) {
    const byProject = new Map<string, typeof this.runs extends Map<any, infer V> ? V[] : never>();
    for (const r of this.runs.values()) { if (!byProject.has(r.project)) byProject.set(r.project, []); byProject.get(r.project)!.push(r); }
    const lines: string[] = [];
    const summary: Record<string, unknown> = {};
    let strictFail = false;
    for (const [project, runs] of byProject) {
      const ref = project === 'chrome' || project === 'msedge' ? legacy.chromium : legacy.firefox;
      const got: Pair[] = runs.flatMap((r) => r.checks);
      const count = (list: Pair[], s: string) => list.filter(([x]) => x === s).length;
      const ranSections = new Set(got.map(([s]) => s));
      const rows: { section: string; legacy: number; port: number | null; names: string }[] = [];
      let complete = true, same = true;
      for (const s of SECTIONS) {
        const l = count(ref, s), ran = ranSections.has(s);
        if (!ran && l > 0) complete = false;
        const p = ran ? count(got, s) : null;
        const ln = ref.filter(([x]) => x === s).map(([, n]) => n).sort(), pn = got.filter(([x]) => x === s).map(([, n]) => n).sort();
        const missing = ln.filter((n, i, a) => a.slice(0, i + 1).filter((m) => m === n).length > pn.filter((m) => m === n).length);
        const extra = pn.filter((n, i, a) => a.slice(0, i + 1).filter((m) => m === n).length > ln.filter((m) => m === n).length);
        const names = !ran ? (l ? 'not run' : '-') : missing.length || extra.length ? `DIFF missing=${JSON.stringify(missing)} extra=${JSON.stringify(extra)}` : 'same names';
        if (ran && (p !== l || missing.length || extra.length)) same = false;
        rows.push({ section: s, legacy: l, port: p, names });
      }
      const total = got.length, refTotal = ref.length, failedChecks = runs.reduce((a, r) => a + r.failed, 0);
      const verdict = !complete ? 'PARTIAL RUN (some sections did not run)' : same ? 'PARITY OK' : 'PARITY MISMATCH';
      if (complete && !same) strictFail = true;
      const extra = runs.reduce((a, r) => a + r.extra, 0), extraFailed = runs.reduce((a, r) => a + r.extraFailed, 0);
      lines.push('', `Checks per legacy section, project ${project}: ${total} run (legacy ${refTotal}), ${failedChecks} failed. ${verdict}`);
      lines.push(`  + ${extra} checks outside the legacy sections, ${extraFailed} failed`);
      const w = Math.max(...SECTIONS.map((s) => s.length));
      for (const r of rows) lines.push(`  ${r.section.padEnd(w)}  legacy ${String(r.legacy).padStart(3)}  port ${r.port === null ? '  -' : String(r.port).padStart(3)}  ${r.names}`);
      const consoleMsgs = [...new Set(runs.flatMap((r) => (r.result?.annotations ?? r.test.annotations).filter((a) => a.type === 'console').map((a) => a.description ?? '')))];
      const measures = runs.flatMap((r) => (r.result?.annotations ?? r.test.annotations).filter((a) => a.type === 'measure' || a.type === 'warning').map((a) => `${a.type}: ${a.description}`));
      const skips = runs.flatMap((r) => [...(r.result?.annotations ?? r.test.annotations).filter((a) => a.type === 'skip').map((a) => `${r.test.title}: ${a.description}`), ...r.skippedSteps]);
      for (const m of measures) lines.push(`  ${m}`);
      for (const s of skips) lines.push(`  skipped: ${s}`);
      lines.push(`  console errors: ${consoleMsgs.length ? consoleMsgs.join(' | ') : 'none'}`);
      summary[project] = { total, legacy: refTotal, failedChecks, extra, extraFailed, verdict, rows, console: consoleMsgs, measures, skips };
    }
    console.log(lines.join('\n'));
    if (process.env.GITHUB_ACTIONS) {
      const esc = (t: string) => t.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
      for (const [project, runs] of byProject) {
        const failures = runs.flatMap((r) => r.failures);
        if (!failures.length) continue;
        const text = failures.join('\n\n');
        console.log(`::notice title=Failed checks, ${project} (${failures.length})::${esc(text.length > 60000 ? text.slice(0, 60000) + ' …' : text)}`);
        if (process.env.GITHUB_STEP_SUMMARY)
          try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Failed checks, ${project} (${failures.length})\n\n\`\`\`\n${text}\n\`\`\`\n`); } catch { /* report only */ }
      }
    }
    try { mkdirSync(this.outDir, { recursive: true }); writeFileSync(join(this.outDir, 'check-counts.json'), JSON.stringify(summary, null, 2)); } catch { /* report only */ }
    if (strictFail && process.env.PARITY_STRICT === '1') return { status: 'failed' as const };
  }

  printsToStdio() { return false; }
}
