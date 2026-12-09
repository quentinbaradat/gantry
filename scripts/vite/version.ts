// The release version and the licence line of the built files. package.json is the one source
// of the version, LICENSE of the copyright line. The builds (vite.*.config.ts) and the unit
// tests (vitest.config.ts) replace __GANTT_VERSION__ with the version (src/core/version.ts).
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export const VERSION: string = (JSON.parse(read('package.json')) as { version: string }).version;
export const define = { __GANTT_VERSION__: JSON.stringify(VERSION) };

const COPYRIGHT = /^Copyright .*$/m.exec(read('LICENSE'))?.[0];
if (!COPYRIGHT) throw new Error('LICENSE has no "Copyright" line');

/**
 * The banner of each shipped file, which travels alone, away from the repository: the
 * product, its version and the licence. Kept through minification (a /*! comment).
 */
export const licenseLine = (file: string): string =>
  `${file}: Gantry ${VERSION}. ${COPYRIGHT}. Released under the MIT License (https://opensource.org/license/mit).`;
