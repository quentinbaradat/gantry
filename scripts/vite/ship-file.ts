// Vite plugin: copies a file as is into the build output directory (e.g. the JSON
// Schema of the file format, next to the app). It copies after the bundle is written,
// so singleFile, which refuses any bundled output other than the page, does not see it.
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export function shipFile(source: string, fileName: string): Plugin {
  return {
    name: 'ship-file',
    apply: 'build',
    buildStart() {
      this.addWatchFile(source);
    },
    writeBundle(options) {
      if (!options.dir) this.error('ship-file needs an output directory');
      copyFileSync(source, join(options.dir, fileName));
    },
  };
}
