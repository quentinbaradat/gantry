/**
 * gantt-validate: checks plan files with the real loader (src/core/format.ts), so it also
 * catches what the JSON Schema cannot (dependency loops, unknown tasks, date order).
 * Built into dist/gantt-validate.mjs (vite.cli.config.ts), one file, no dependency.
 *
 *   node gantt-validate.mjs [options] <file or glob>...
 *     --format   rewrite each valid file in canonical form (older formats become the current one)
 *     --check    fail when a valid file is not in canonical form (CI)
 *     --strict   fail on unknown members too (a warning otherwise)
 *     --lang fr  messages in French (default English)
 *     --quiet    print failures and warnings only
 *     --version  print the version
 *
 * A member the format does not define (a typo, or an addition of a later revision) is a
 * warning that names its path (`tasks[3].owenr`), unless its name starts with `x-` (an
 * extension). A file saved with a later minor revision than this build's gets a note
 * instead: unknown members are expected there. --format keeps a file's `generator`.
 *
 * Exit code: 0 when every file is valid (and canonical with --check, and without unknown
 * members with --strict), 1 otherwise, 2 on a usage error.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { todayN } from '../core/dates';
import { CURRENT_VERSION, FORMAT_MINOR, readProject, writeProject } from '../core/format';
import { createIdGenerator } from '../core/ids';
import { VERSION } from '../core/version';
import { type Lang, errorText, isLang, strings } from '../i18n';

const USAGE = `gantt-validate, from Gantry ${VERSION} (MIT licence)
Usage: gantt-validate [--format | --check] [--strict] [--lang en|fr] [--quiet] <file or glob>...
Validates plan files (.gantt.json) with the viewer's own loader (file format ${CURRENT_VERSION}.${FORMAT_MINOR}).
  --format   rewrite each valid file in canonical form (files of formats 1 to ${CURRENT_VERSION - 1} become format ${CURRENT_VERSION})
  --check    fail when a valid file is not in canonical form
  --strict   fail when a file has members the format does not define (a warning otherwise;
             names starting with x- are extensions, never reported)
  --lang     message language: en (default) or fr
  --quiet    print failures and warnings only
  --version  print the version and the newest file format read
Globs: * and ? within a name, ** across folders (quote them so the shell leaves them).`;

/** Glob pattern to a regular expression over '/'-separated relative paths. */
function globRe(pattern: string): RegExp {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === '*' && pattern[i + 1] === '*') {
      re += pattern[i + 2] === '/' ? '(?:.*/)?' : '.*';
      i += pattern[i + 2] === '/' ? 2 : 1;
    } else if (ch === '*') re += '[^/]*';
    else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

async function walk(dir: string, out: string[]): Promise<void> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else out.push(p);
  }
}

/** The files a list of paths and globs names, in order, each once. */
export async function expand(args: string[]): Promise<{ files: string[]; unmatched: string[] }> {
  const files: string[] = [],
    unmatched: string[] = [];
  for (const a of args) {
    if (!/[*?]/.test(a)) {
      files.push(a);
      continue;
    }
    const norm = a.split(sep).join('/');
    const fixed = norm.slice(0, norm.search(/[*?]/)).replace(/[^/]*$/, '') || './';
    const all: string[] = [];
    try {
      await walk(fixed, all);
    } catch {
      /* no such folder */
    }
    const re = globRe(norm.replace(/^\.\//, ''));
    const hits = all
      .map((f) => relative('.', f).split(sep).join('/'))
      .filter((f) => re.test(f))
      .sort();
    if (!hits.length) unmatched.push(a);
    files.push(...hits);
  }
  return { files: [...new Set(files)], unmatched };
}

export interface Result {
  file: string;
  ok: boolean;
  message: string;
  canonical?: boolean;
  formatted?: boolean;
  /** Members the format does not define (paths), or a note about a later minor revision. */
  warnings?: string[];
}

/** Validates one file's text; `format` rewrites it when it is valid and not canonical. */
export async function validateFile(
  file: string,
  lang: Lang,
  mode: 'none' | 'format' | 'check',
  strict = false,
): Promise<Result> {
  const t = strings(lang);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    return {
      file,
      ok: false,
      message: (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'file not found' : String(e),
    };
  }
  try {
    const unknown: string[] = [];
    const src = text.replace(/^\uFEFF/, '');
    const p = readProject(src, {
      today: todayN(),
      newId: createIdGenerator(),
      onUnknown: (path) => unknown.push(path),
    });
    // a formatter, not an author: the file's own generator is kept (writeProject without one)
    const canon = writeProject(p);
    const canonical = canon === text;
    const tasks = p.tasks.length;
    const info = `${tasks} task${tasks === 1 ? '' : 's'}, ${p.deps.length} dependenc${p.deps.length === 1 ? 'y' : 'ies'}`;
    const old = (JSON.parse(src) as { version: number }).version < CURRENT_VERSION;
    let warnings: string[] = [];
    if ((p.minor ?? 0) > FORMAT_MINOR)
      warnings = [
        `note: saved with format ${CURRENT_VERSION}.${p.minor}, later than this validator's ${CURRENT_VERSION}.${FORMAT_MINOR}: members it does not know are expected, and kept`,
      ];
    else if (unknown.length) {
      const what = old ? 'ignored, and dropped by --format' : 'kept, but not used';
      warnings = unknown.map(
        (u) => `unknown member ${u}: not in the format (${what}; an extension's name starts with x-)`,
      );
      if (strict) return { file, ok: false, message: warnings.join('; '), canonical };
    }
    if (mode === 'format' && !canonical) {
      await writeFile(file, canon);
      return {
        file,
        ok: true,
        message: info + ', rewritten in canonical form',
        canonical,
        formatted: true,
        warnings,
      };
    }
    if (mode === 'check' && !canonical)
      return {
        file,
        ok: false,
        message: 'valid, but not in canonical form (run with --format)',
        canonical,
        warnings,
      };
    return { file, ok: true, message: info, canonical, warnings };
  } catch (e) {
    return { file, ok: false, message: errorText(t, e) };
  }
}

export async function main(argv: string[]): Promise<number> {
  let mode: 'none' | 'format' | 'check' = 'none',
    lang: Lang = 'en',
    quiet = false,
    strict = false;
  const paths: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--format') mode = 'format';
    else if (a === '--check') mode = 'check';
    else if (a === '--strict') strict = true;
    else if (a === '--quiet' || a === '-q') quiet = true;
    else if (a === '--lang') {
      const v = argv[++i];
      if (!isLang(v)) {
        console.error(`gantt-validate: --lang takes en or fr\n\n${USAGE}`);
        return 2;
      }
      lang = v;
    } else if (a === '--version' || a === '-v') {
      console.log(`gantt-validate (Gantry) ${VERSION}, file format ${CURRENT_VERSION}.${FORMAT_MINOR}`);
      return 0;
    } else if (a === '--help' || a === '-h') {
      console.log(USAGE);
      return 0;
    } else if (a.startsWith('-')) {
      console.error(`gantt-validate: unknown option ${a}\n\n${USAGE}`);
      return 2;
    } else paths.push(a);
  }
  if (!paths.length) {
    console.error(USAGE);
    return 2;
  }
  const { files, unmatched } = await expand(paths);
  let failed = 0;
  for (const u of unmatched) {
    console.error(`FAIL ${u}: no file matches`);
    failed++;
  }
  for (const f of files) {
    const r = await validateFile(f, lang, mode, strict);
    for (const w of r.warnings ?? [])
      console.error(`${w.startsWith('note:') ? 'note' : 'warn'} ${r.file}: ${w.replace(/^note: /, '')}`);
    if (!r.ok) {
      failed++;
      console.error(`FAIL ${r.file}: ${r.message}`);
    } else if (!quiet) console.log(`ok   ${r.file}: ${r.message}`);
  }
  const n = files.length;
  if (!quiet || failed)
    console.log(
      `${n - (failed - unmatched.length)} of ${n} file${n === 1 ? '' : 's'} valid` +
        (unmatched.length ? `, ${unmatched.length} pattern(s) matched nothing` : ''),
    );
  return failed ? 1 : 0;
}
