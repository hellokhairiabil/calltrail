import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = path.dirname(fileURLToPath(import.meta.url));
const RELATIVE_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"](\.[^'"]+)['"]/gm;

/** `features/x` or `web/features/x` for a path inside a feature folder, otherwise null. */
function featureOf(file: string): string | null {
  const match = /^(web\/features\/[^/]+|features\/[^/]+)\//.exec(path.relative(src, file).split(path.sep).join('/'));
  return match?.[1] ?? null;
}

/** Relative imports in `file` that reach past another feature's `index.ts`. */
function reachesInside(file: string, text: string): string[] {
  return [...text.matchAll(RELATIVE_IMPORT)].flatMap(([, specifier]) => {
    const target = path.resolve(path.dirname(file), specifier!);
    const feature = featureOf(target);
    if (feature === null || feature === featureOf(file) || path.basename(target) === 'index.js') return [];
    return [`${path.relative(src, file)} imports ${specifier}`];
  });
}

const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts') && !name.includes('__fixtures__'))
  .map((name) => path.join(src, name));

describe('feature boundaries', () => {
  it('spots an import that reaches inside another feature', () => {
    const from = path.join(src, 'features', 'cli', 'run.ts');
    expect(reachesInside(from, "import { x } from '../server/reply.js';")).toHaveLength(1);
    expect(reachesInside(from, "const m = await import('../server/reply.js');")).toHaveLength(1);
    expect(reachesInside(from, "import { x } from '../server/index.js';")).toEqual([]);
    expect(reachesInside(from, "import { x } from './types.js';")).toEqual([]);
  });

  it('imports other features only through their index.ts', () => {
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.flatMap((file) => reachesInside(file, readFileSync(file, 'utf8')))).toEqual([]);
  });
});
