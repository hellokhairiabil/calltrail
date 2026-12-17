import { describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';
import { fixture, resolved, unresolved } from './test-helpers.js';

describe('classes', () => {
  const g = analyze(fixture('classes'));

  it('resolves this.method() calls', () => {
    expect(resolved(g, 'service.js#Service.constructor')).toEqual(['call:service.js#Service.init']);
    expect(resolved(g, 'service.js#Service.save')).toEqual(['call:service.js#Service.validate']);
  });

  it('resolves new X() to the explicit constructor, or to the class when there is none', () => {
    const targets = resolved(g, 'service.js#build');
    expect(targets).toContain('new:service.js#Service.constructor');
    expect(targets).toContain('new:service.js#Plain');
    expect(targets).toContain('new:repo.js#Repo');
  });

  it('resolves methods on locally inferred instances', () => {
    const targets = resolved(g, 'service.js#build');
    expect(targets).toContain('call:repo.js#Repo.find');
    expect(targets).toContain('call:service.js#Service.save');
  });

  it('marks calls on an any-typed receiver as unresolved rather than guessing', () => {
    // `this.repo` is assigned from an untyped constructor parameter
    expect(unresolved(g, 'service.js#Service.fetch')).toEqual(['this.repo.find']);
    expect(resolved(g, 'service.js#Service.fetch')).toEqual([]);
  });
});
