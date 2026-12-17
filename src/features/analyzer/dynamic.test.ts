import { describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';
import { fixture, resolved, unresolved } from './test-helpers.js';

describe('dynamic calls (known limits)', () => {
  const g = analyze(fixture('dynamic'));

  it('marks computed member calls and function-valued variables as unresolved', () => {
    expect(unresolved(g, 'dispatch.js#dispatch')).toEqual(['fn', 'handlers[key]']);
  });

  it('still resolves the static call next to them', () => {
    expect(resolved(g, 'dispatch.js#dispatch')).toEqual(['call:dispatch.js#pick']);
  });
});
