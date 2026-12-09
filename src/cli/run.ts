/** Entry of dist/gantt-validate.mjs (see validate.ts). */
import { main } from './validate';

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.error('gantt-validate:', e);
    process.exitCode = 2;
  },
);
