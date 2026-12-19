// Node requires explicit extensions in both ES modules and their declarations.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('dist');
const relativeImport = /((?:from|import)\s+['"]|import\(['"])(\.\.?(?:\/[^'"]*)?)(['"])/g;

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });

for (const file of walk(root).filter((f) => f.endsWith('.js') || f.endsWith('.d.ts'))) {
  const dir = path.dirname(file);
  const original = fs.readFileSync(file, 'utf8');
  const fixed = original.replace(relativeImport, (match, pre, spec, post) => {
    if (fs.existsSync(path.join(dir, `${spec}.js`))) return `${pre}${spec}.js${post}`;
    if (fs.existsSync(path.join(dir, spec, 'index.js'))) return `${pre}${spec}/index.js${post}`;
    if (spec.endsWith('.js')) return match;
    throw new Error(`${file}: cannot resolve '${spec}'`);
  });
  if (fixed !== original) fs.writeFileSync(file, fixed);
}
