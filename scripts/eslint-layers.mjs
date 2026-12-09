// ESLint rule `layers/imports`: the import rule of PLAN.md §4.1 for files under src/.
// The layer of a file is its first folder under src/. Each layer may import only the
// layers listed for it below; core and i18n may not import packages either.
import { dirname, relative, resolve, sep } from 'node:path';

/** Layer -> layers it may import from (itself included). */
export const ALLOWED = {
  core: ['core'],
  // i18n formats core's dates and names core's problem codes; core never imports it
  i18n: ['i18n', 'core'],
  render: ['render', 'core', 'i18n'],
  viewer: ['viewer', 'render', 'core', 'i18n'],
  // the page-facing embed (dist/gantt-viewer.js): the viewer, never io or editor
  embed: ['embed', 'viewer', 'render', 'core', 'i18n'],
  // the validation CLI (dist/gantt-validate.mjs): the loader and its messages, in Node
  cli: ['cli', 'core', 'i18n'],
  io: ['io', 'viewer', 'render', 'core', 'i18n'],
  editor: ['editor', 'io', 'viewer', 'render', 'core', 'i18n'],
  app: ['app', 'editor', 'io', 'embed', 'viewer', 'render', 'core', 'i18n'],
};
const NO_PACKAGES = new Set(['core', 'i18n']);

/** Layer of a file (or of a layer folder imported as a whole: '../i18n'), or null when it is not under src/<layer>/. */
function layerOf(file, srcDir) {
  const rel = relative(srcDir, file);
  if (rel.startsWith('..') || rel === '') return null;
  if (!rel.includes(sep)) return Object.hasOwn(ALLOWED, rel) ? rel : null;
  return rel.split(sep)[0];
}

const rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Enforce the layer import rule of PLAN.md §4.1' },
    schema: [{ type: 'object', properties: { srcDir: { type: 'string' } }, additionalProperties: false }],
  },
  create(context) {
    const srcDir = resolve(context.options[0]?.srcDir ?? 'src');
    const file = context.physicalFilename;
    const from = layerOf(file, srcDir);
    if (!from) return {};
    const check = (node) => {
      const spec = node.source && node.source.type === 'Literal' ? node.source.value : null;
      if (typeof spec !== 'string') return;
      if (!spec.startsWith('.')) {
        if (NO_PACKAGES.has(from))
          context.report({
            node,
            message: `src/${from} imports nothing outside src/${from} (found "${spec}").`,
          });
        return;
      }
      const target = resolve(dirname(file), spec);
      const to = layerOf(target, srcDir);
      if (!to) context.report({ node, message: `"${spec}" is outside the src/<layer>/ folders.` });
      else if (!ALLOWED[from]?.includes(to)) {
        context.report({
          node,
          message: `src/${from} may not import src/${to} (allowed: ${(ALLOWED[from] ?? []).join(', ')}). See docs/ARCHITECTURE.md.`,
        });
      }
    };
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};

export default { rules: { imports: rule } };
