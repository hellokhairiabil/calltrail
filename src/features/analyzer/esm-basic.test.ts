import { describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';
import { external, fixture, resolved, unresolved } from './test-helpers.js';

describe('esm-basic', () => {
  const g = analyze(fixture('esm-basic'));

  it('resolves calls across files, including through a re-export', () => {
    // `format` is imported from ./index.js, which re-exports ./format.js
    expect(resolved(g, 'main.js#run')).toEqual([
      'call:format.js#format',
      'call:parser.js#parseInput',
    ]);
  });

  it('attributes calls inside anonymous callbacks to the enclosing symbol', () => {
    const fromRun = g.edges.filter((e) => e.from === 'main.js#run' && e.to === 'format.js#format');
    expect(fromRun).toHaveLength(1);
    expect(fromRun[0]!.line).toBe(6);
  });

  it('records functions passed by reference as callback edges', () => {
    expect(resolved(g, 'parser.js#parseInput')).toEqual([
      'call:parser.js#tokenize',
      'callback:parser.js#normalize',
    ]);
  });

  it('follows arrow-function symbols', () => {
    expect(resolved(g, 'main.js#report')).toEqual(['call:main.js#run', 'call:main.js#summarize']);
    expect(resolved(g, 'format.js#format')).toEqual(['call:format.js#pad']);
  });

  it('attributes top-level calls to the module pseudo-symbol', () => {
    expect(resolved(g, 'main.js#<module>')).toEqual(['call:main.js#run']);
  });

  it('marks builtins as external instead of dropping or mislabelling them', () => {
    const callees = external(g, 'main.js#run').map((e) => e.callee);
    expect(callees).toContain('console.log');
    expect(external(g, 'main.js#run').every((e) => e.to === null)).toBe(true);
  });

  it('does not guess on receivers whose type is unknown', () => {
    // `parseInput(s)` takes an untyped `s`, so `tokens` and `out` are `any`
    expect(unresolved(g, 'main.js#run')).toEqual(['out.join', 'tokens.map']);
  });
});
