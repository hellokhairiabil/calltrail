import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

const CLASSES = `class Base {
  run() { this.step(); }
  step() {}
  only() {}
}
class Sub extends Base {
  step() { super.step(); }
}
`;

/** What `user` calls in a one-file program that has `Base` and a `Sub` that overrides `step`. */
const user = (source: string): string[] => outcomes(analyzeFiles({ 'a.js': CLASSES + source }), 'a.js#user');

describe('a method that a subclass overrides', () => {
  it('is not resolved through this, because the object may be the subclass', () => {
    expect(outcomes(analyzeFiles({ 'a.js': CLASSES }), 'a.js#Base.run')).toEqual(['this.step -> unresolved']);
  });

  it('is not resolved on a value that is only known to be the base class', () => {
    expect(user('const c = Math.random() > 0.5;\nfunction make() { return c ? new Sub() : new Base(); }\nfunction user() { const b = make(); b.step(); }')).toEqual([
      'b.step -> unresolved',
      'make -> a.js#make',
    ]);
  });

  it('is resolved on an object that was just built', () => {
    expect(user('function user() { const b = new Base(); b.step(); new Sub().step(); }')).toEqual([
      'Base -> a.js#Base',
      'Sub -> a.js#Sub',
      'b.step -> a.js#Base.step',
      'new Sub().step -> a.js#Sub.step',
    ]);
  });

  it('is resolved through super, which names the parent', () => {
    expect(outcomes(analyzeFiles({ 'a.js': CLASSES }), 'a.js#Sub.step')).toEqual(['super.step -> a.js#Base.step']);
  });

  it('leaves the methods nobody overrides alone', () => {
    expect(user('function make() { return new Sub(); }\nfunction user() { const b = make(); b.only(); b.run(); }')).toEqual([
      'b.only -> a.js#Base.only',
      'b.run -> a.js#Base.run',
      'make -> a.js#make',
    ]);
  });

  it('is found further down the family too', () => {
    const graph = analyzeFiles({ 'a.js': 'class A { go() { this.step(); } step() {} }\nclass B extends A {}\nclass C extends B { step() {} }' });
    expect(outcomes(graph, 'a.js#A.go')).toEqual(['this.step -> unresolved']);
  });
});
