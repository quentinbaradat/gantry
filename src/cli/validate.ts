/**
 * gantt-validate: checks plan files with the real loader (src/core/format.ts), so it also
 * catches what the JSON Schema cannot (dependency loops, unknown tasks, date order).
 * Built into dist/gantt-validate.mjs (vite.cli.config.ts), one file, no dependency.
 *
 *   node gantt-validate.mjs [options] <file or glob>...
 *     --format   rewrite each valid file in canonical form (older formats become the current one)
 *     --check    fail when a valid file is not in canonical form (CI)
 *     --lang fr  messages in French (default English)
 *     --quiet    print failures only
 *     --version  print the version
 *
 * Exit code: 0 when every file is valid (and canonical with --check), 1 otherwise, 2 on
 * a usage error.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { todayN } from '../core/dates';
import { CURRENT_VERSION, readProject, writeProject } from '../core/format';
import { createIdGenerator } from '../core/ids';
import { VERSION } from '../core/version';
import { type Lang, errorText, isLang, strings } from '../i18n';

const USAGE = `gantt-validate, from Gantry ${VERSION} (MIT licence)
Usage: gantt-validate [--format | --check] [--lang en|fr] [--quiet] <file or glob>...
Validates plan files (.gantt.json) with the viewer's own loader (file format ${CURRENT_VERSION}).
  --format   rewrite each valid file in canonical form (format 1 and 2 files become format ${CURRENT_VERSION})
  --check    fail when a valid file is not in canonical form
  --lang     message language: en (default) or fr
  --quiet    print failures only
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
}

/** Validates one file's text; `format` rewrites it when it is valid and not canonical. */
export async function validateFile(
  file: string,
  lang: Lang,
  mode: 'none' | 'format' | 'check',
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
    const p = readProject(text.replace(/^\uFEFF/, ''), { today: todayN(), newId: createIdGenerator() });
    const canon = writeProject(p);
    const canonical = canon === text;
    const tasks = p.tasks.length;
    const info = `${tasks} task${tasks === 1 ? '' : 's'}, ${p.deps.length} dependenc${p.deps.length === 1 ? 'y' : 'ies'}`;
    if (mode === 'format' && !canonical) {
      await writeFile(file, canon);
      return { file, ok: true, message: info + ', rewritten in canonical form', canonical, formatted: true };
    }
    if (mode === 'check' && !canonical)
      return { file, ok: false, message: 'valid, but not in canonical form (run with --format)', canonical };
    return { file, ok: true, message: info, canonical };
  } catch (e) {
    return { file, ok: false, message: errorText(t, e) };
  }
}

export async function main(argv: string[]): Promise<number> {
  let mode: 'none' | 'format' | 'check' = 'none',
    lang: Lang = 'en',
    quiet = false;
  const paths: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--format') mode = 'format';
    else if (a === '--check') mode = 'check';
    else if (a === '--quiet' || a === '-q') quiet = true;
    else if (a === '--lang') {
      const v = argv[++i];
      if (!isLang(v)) {
        console.error(`gantt-validate: --lang takes en or fr\n\n${USAGE}`);
        return 2;
      }
      lang = v;
    } else if (a === '--version' || a === '-v') {
      console.log(`gantt-validate (Gantry) ${VERSION}, file format ${CURRENT_VERSION}`);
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
    const r = await validateFile(f, lang, mode);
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
