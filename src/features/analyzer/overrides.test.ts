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

const FAMILY = 'class K { m() {} n() {} }\nclass L extends K { m() {} }\n';
/** What `user` calls in a one-file TypeScript program where `L` overrides the `m` of `K`. */
const typed = (source: string): string[] => outcomes(analyzeFiles({ 'a.ts': FAMILY + source }), 'a.ts#user');

describe('an object that was built from a known class', () => {
  it('is looked up in that class, whatever type it is given', () => {
    expect(typed('function user() { const k: K = new L(); k.m(); k.n(); (new L() as K).m(); }')).toEqual([
      '(new L() as K).m -> a.ts#L.m',
      'L -> a.ts#L',
      'L -> a.ts#L',
      'k.m -> a.ts#L.m',
      'k.n -> a.ts#K.n',
    ]);
  });

  it('is looked up in that class behind functions, properties and exports', () => {
    expect(typed('function make(): K { return new L(); }\nconst service: { k: K } = { k: new L() };\nfunction user() { make().m(); service.k.m(); }')).toEqual([
      'make -> a.ts#make',
      'make().m -> a.ts#L.m',
      'service.k.m -> a.ts#L.m',
    ]);
    const graph = analyzeFiles({ 'log.ts': `${FAMILY}export const log: K = new L();`, 'use.ts': "import { log } from './log';\nexport function user() { log.m(); }" });
    expect(outcomes(graph, 'use.ts#user')).toEqual(['log.m -> log.ts#L.m']);
  });

  it('may be replaced while it is built', () => {
    const graph = analyzeFiles({
      'a.js': 'class Real { m() {} }\nclass A { constructor() { return new Real(); } m() {} }\nfunction user() { new A().m(); const a = new A(); a.m(); }',
    });
    expect(outcomes(graph, 'a.js#user').filter((o) => o.includes('.m'))).toEqual(['a.m -> unresolved', 'new A().m -> unresolved']);
  });

  it('may be an earlier instance of the same class', () => {
    const graph = analyzeFiles({ 'a.ts': 'class One { static one?: One; constructor() { if (One.one) return One.one; } m() {} }\nfunction user() { new One().m(); }' });
    expect(outcomes(graph, 'a.ts#user')).toEqual(['One -> a.ts#One.constructor', 'new One().m -> a.ts#One.m']);
  });

  it('may be an earlier instance of a subclass', () => {
    const graph = analyzeFiles({
      'a.ts': 'class One { static one?: One; constructor() { if (One.one) return One.one; } m() {} }\nclass Two extends One { m() {} }\nclass Three extends One {}\nfunction user() { new One().m(); new Three().m(); }',
    });
    expect(outcomes(graph, 'a.ts#user').filter((o) => o.includes('.m'))).toEqual(['new One().m -> unresolved', 'new Three().m -> a.ts#One.m']);
  });
});

describe('a type that only leads to the class', () => {
  it('is not enough when a subclass overrides the method', () => {
    expect(typed('function user<T extends K>(a: T, b: Readonly<K>, c: Pick<K, "m">, d: Partial<K>) { a.m(); b.m(); c.m(); d.m?.(); a.n(); }')).toEqual([
      'a.m -> unresolved',
      'a.n -> a.ts#K.n',
      'b.m -> unresolved',
      'c.m -> unresolved',
      'd.m -> unresolved',
    ]);
    expect(typed('interface IK extends K {}\nfunction user(k: IK) { k.m(); }')).toEqual(['k.m -> unresolved']);
  });
});

describe('other ways to override', () => {
  it('a static method called through this may be the one of a subclass', () => {
    const graph = analyzeFiles({ 'a.ts': 'class A { static boot() { this.hook(); A.hook(); } static hook() {} }\nclass B extends A { static hook() {} }' });
    expect(outcomes(graph, 'a.ts#A.boot')).toEqual(['A.hook -> a.ts#A.hook', 'this.hook -> unresolved']);
  });

  it('a mixin may extend any class', () => {
    const graph = analyzeFiles({ 'a.js': 'class A { run() { this.step(); this.other(); } step() {} other() {} }\nconst loud = (Base) => class extends Base { step() {} };\nclass C extends loud(A) {}' });
    expect(outcomes(graph, 'a.js#A.run')).toEqual(['this.other -> a.js#A.other', 'this.step -> unresolved']);
  });

  it('a field of the parent hides a method of the child', () => {
    const graph = analyzeFiles({ 'a.js': 'class A { m = () => {}; }\nclass B extends A { m() {} go() { this.m(); } }\nfunction user() { new B().m(); }' });
    expect(outcomes(graph, 'a.js#user')).toEqual(['B -> a.js#B', 'new B().m -> unresolved']);
    expect(outcomes(graph, 'a.js#B.go')).toEqual(['this.m -> unresolved']);
  });

  it('a constructor may put another function in the place of a method', () => {
    const graph = analyzeFiles({ 'a.js': 'class A { constructor() { this.m = () => {}; } m() {} go() { this.m(); } }\nfunction user() { new A().m(); }' });
    expect(outcomes(graph, 'a.js#A.go')).toEqual(['this.m -> unresolved']);
    expect(outcomes(graph, 'a.js#user')).toEqual(['A -> a.js#A.constructor', 'new A().m -> unresolved']);
  });

  it('constructor functions inherit through their prototypes', () => {
    const graph = analyzeFiles({
      'a.js': `function Animal() {}
Animal.prototype.speak = function () {};
Animal.prototype.eat = function () {};
Animal.prototype.go = function () { this.speak(); this.eat(); };
function Dog() {}
Dog.prototype = Object.create(Animal.prototype);
Dog.prototype.speak = function () {};`,
    });
    expect(outcomes(graph, 'a.js#Animal.prototype.go')).toEqual(['this.eat -> a.js#Animal.prototype.eat', 'this.speak -> unresolved']);
  });
});
