import { describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';
import { fixture } from './test-helpers.js';

describe('graph output', () => {
  it('is deterministic and uses root-relative POSIX paths', () => {
    const a = analyze(fixture('esm-basic'));
    const b = analyze(fixture('esm-basic'));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.symbols.every((s) => !s.file.startsWith('/') && !s.file.includes('\\'))).toBe(true);
  });

  it('only references symbols that exist', () => {
    const g = analyze(fixture('classes'));
    const ids = new Set(g.symbols.map((s) => s.id));
    for (const e of g.edges) {
      expect(ids.has(e.from)).toBe(true);
      if (e.to) expect(ids.has(e.to)).toBe(true);
    }
  });

  it('honours include and exclude globs', () => {
    const g = analyze(fixture('esm-basic'), { exclude: ['**/format.js'] });
    expect(g.symbols.some((s) => s.file === 'format.js')).toBe(false);
  });
});

describe('test files', () => {
  const files = (g: ReturnType<typeof analyze>) => [...new Set(g.edges.map((e) => e.file))].sort();

  it('are left out by default because they bury the code under harness calls', () => {
    expect(files(analyze(fixture('with-tests')))).toEqual([]);
  });

  it('come back with includeTests', () => {
    expect(files(analyze(fixture('with-tests'), { includeTests: true }))).toEqual([
      '__tests__/greet.js',
      'index.spec.js',
      'test/greet.js',
    ]);
  });
});
