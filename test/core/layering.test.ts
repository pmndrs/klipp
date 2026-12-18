/**
 * What a module of the core may load. The namespaces are the part anything can build on, so using one must not bring
 * a class along, nor code for a job it does not do.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../../src/core');

function filesIn(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return filesIn(path);
    return entry.name.endsWith('.ts') && entry.name !== 'index.ts' ? [path] : [];
  });
}

const sources = new Map(filesIn(root).map((path) => [path, readFileSync(path, 'utf8')]));
const name = (path: string) => relative(root, path);

/** The modules of the core `path` loads when it runs. Imports of types alone load nothing. */
function loads(path: string): string[] {
  const found: string[] = [];
  const statements = sources.get(path)!.matchAll(/^(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+'(\.[^']*)';/gms);
  for (const [, typeOnly, names, from] of statements) {
    const listed = names.startsWith('{') ? names.slice(1, -1).split(',') : [names];
    const values = listed.map((item) => item.trim()).filter((item) => item && !item.startsWith('type '));
    if (!typeOnly && values.length > 0) found.push(resolve(dirname(path), `${from}.ts`));
  }
  return found;
}

/** Every module `path` loads, through the ones it loads. */
function reach(path: string, seen = new Set<string>()): Set<string> {
  for (const next of loads(path)) {
    if (seen.has(next)) continue;
    seen.add(next);
    reach(next, seen);
  }
  return seen;
}

const hasClass = (path: string) => /^export (?:abstract )?class /m.test(sources.get(path) ?? '');
const namespaces = [...sources.keys()].filter((path) => !hasClass(path));

describe('the layers of the core', () => {
  it('finds the modules it reads imports from', () => {
    for (const path of sources.keys()) {
      for (const loaded of loads(path)) expect(sources.has(loaded), `${name(path)} loads ${name(loaded)}`).toBe(true);
    }
    expect([...reach(join(root, 'body/follow.ts'))].map(name)).toContain('damping/damping.ts');
  });

  it.each(namespaces.map((path) => [name(path), path]))('%s loads no class', (_name, path) => {
    expect([...reach(path)].filter(hasClass).map(name)).toEqual([]);
  });

  it('cameraState depends only on the schema helper inside core', () => {
    expect([...reach(join(root, 'cameraState.ts'))].map(name)).toEqual(['dataSchema.ts']);
  });
});
