import { describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';
import { fixture, resolved } from './test-helpers.js';

describe('cjs', () => {
  const g = analyze(fixture('cjs'));

  it('resolves destructured require() and module.exports member calls', () => {
    expect(resolved(g, 'app.js#compute')).toEqual(['call:math.js#add', 'call:math.js#mul']);
  });

  it('does not treat require() itself as a call edge', () => {
    expect(g.edges.some((e) => e.callee.startsWith('require'))).toBe(false);
  });

  it('resolves plain calls inside a module', () => {
    expect(resolved(g, 'math.js#mul')).toEqual(['call:math.js#add']);
  });
});
