// ESLint rule `layers/imports`: the import rule of PLAN.md §4.1 for files under src/.
// The layer of a file is its first folder under src/. Each layer may import only the
// layers listed for it below; core and i18n may not import packages either.
import { dirname, relative, resolve, sep } from 'node:path';

/** Layer -> layers it may import from (itself included). */
export const ALLOWED = {
  core: ['core'],
  i18n: ['i18n'],
  render: ['render', 'core', 'i18n'],
  viewer: ['viewer', 'render', 'core', 'i18n'],
  io: ['io', 'viewer', 'render', 'core', 'i18n'],
  editor: ['editor', 'io', 'viewer', 'render', 'core', 'i18n'],
  // legacy is the not-yet-migrated code; only the app entry may import it.
  legacy: ['legacy', 'editor', 'io', 'viewer', 'render', 'core', 'i18n'],
  app: ['app', 'legacy', 'editor', 'io', 'viewer', 'render', 'core', 'i18n'],
};
const NO_PACKAGES = new Set(['core', 'i18n']);

/** Layer of a file, or null when it is not under src/<layer>/. */
function layerOf(file, srcDir) {
  const rel = relative(srcDir, file);
  if (rel.startsWith('..') || rel === '' || !rel.includes(sep)) return null;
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
