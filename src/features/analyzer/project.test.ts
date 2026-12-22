import { describe, expect, it } from 'vitest';
import { analyzeFiles } from './test-helpers.js';
import type { AnalyzeOptions } from './analyze.js';

const FN = 'export function f() {}\n';

/** Files that end up in the graph when the project holds these, each declaring one function. */
const read = (names: string[], options?: AnalyzeOptions): string[] => {
  const graph = analyzeFiles(Object.fromEntries(names.map((name) => [name, FN])), options);
  return [...new Set(graph.symbols.map((s) => s.file))].sort();
};

describe('which files are read', () => {
  it('are JavaScript and TypeScript in all their extensions', () => {
    const names = ['a.js', 'b.jsx', 'c.mjs', 'd.cjs', 'e.ts', 'f.tsx', 'g.mts', 'h.cts'];
    expect(read(names)).toEqual(names);
  });

  it('are not type declarations, which hold no code to read', () => {
    const graph = analyzeFiles({ 'a.ts': FN, 'types.d.ts': 'export declare function typed(): void;' });
    expect(graph.symbols.map((s) => s.name)).toEqual(['f']);
  });

  it('are not tests, in either language', () => {
    const tests = ['a.test.ts', 'b.spec.tsx', 'c.test.mts', 'd.spec.js', '__tests__/e.ts', 'test/f.ts', 'tests/g.tsx'];
    expect(read(['main.ts', ...tests])).toEqual(['main.ts']);
    expect(read(['main.ts', ...tests], { includeTests: true })).toHaveLength(tests.length + 1);
  });

  it('are the sources, not the JavaScript compiled next to them', () => {
    expect(read(['a.ts', 'a.js', 'b.tsx', 'b.js', 'c.mts', 'c.mjs', 'd.js'])).toEqual(['a.ts', 'b.tsx', 'c.mts', 'd.js']);
  });

  it('are exactly what include asks for, compiled or not', () => {
    expect(read(['a.ts', 'a.js'], { include: ['**/*.js'] })).toEqual(['a.js']);
  });
});
