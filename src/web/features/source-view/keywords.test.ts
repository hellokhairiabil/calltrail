import { describe, expect, it } from 'vitest';
import { tokenize } from './tokenizer.js';

const keywordsIn = (source: string): string[] =>
  tokenize(source, { jsx: true })
    .filter((token) => token.type === 'keyword')
    .map((token) => token.text);

describe('a word behind a dot', () => {
  it.each(['map.get(a)', 'a?.delete(b)', 'Array.from(a).of', 'a.default.class', 'a\n  .catch(b)\n  .finally(c)', 'a.#get', '@static() a', '@default a'])(
    'is a name in %s',
    (source) => {
      expect(keywordsIn(source)).toEqual([]);
    },
  );

  it('is a keyword behind the dots of a spread', () => {
    expect(keywordsIn('[...this.a, ...await b]')).toEqual(['this', 'await']);
  });
});

describe('a reserved word as the name of a member', () => {
  it.each([
    "a = { default: 1, class: 'b', in: c, null: d, true: e, this: f }",
    'a = {\n  // why\n  delete: b,\n  new: c }',
    '({ default: a, new: b = 1 }) => a',
    'default: () => a',
    'a: { default?: string; delete: b\n  import: c }',
    '{ default!: a; delete = b }',
    'f({ if: a, extends: [b], export: c, keyof: d, implements: e })',
    'a = { undefined: 1 }',
  ])('is plain in %s', (source) => {
    expect(keywordsIn(source)).toEqual([]);
  });

  it('is plain behind a modifier', () => {
    expect(keywordsIn('private static delete = a; readonly in: b; public default?: c')).toEqual(['private', 'static', 'readonly', 'public']);
  });

  it('is plain in the braces of an import or export', () => {
    expect(keywordsIn("import { default as a, await as b } from 'c'")).toEqual(['import', 'as', 'as', 'from']);
    expect(keywordsIn("export { a as default, default as b, c as void, do } from 'd'")).toEqual(['export', 'as', 'as', 'as', 'from']);
    expect(keywordsIn('export default { a: void 0 }')).toEqual(['export', 'default', 'void']);
  });

  it('is a keyword in front of any other colon', () => {
    expect(keywordsIn('a ? null : b ? this : undefined')).toEqual(['null', 'this', 'undefined']);
    expect(keywordsIn('switch (a) { case null: b; case this: c; default: d }')).toEqual(['switch', 'case', 'null', 'case', 'this', 'default']);
    expect(keywordsIn('function a(this: Foo) {}')).toEqual(['function', 'this']);
    expect(keywordsIn('a = b\n  ? null\n  : true')).toEqual(['null', 'true']);
  });

  it('tells the default of a switch from a key called default', () => {
    expect(keywordsIn('switch (a) { default: b }')).toEqual(['switch', 'default']);
    expect(keywordsIn('switch (f(a)) {\n  case 1:\n    return { default: b }\n  default:\n    c\n}')).toEqual(['switch', 'case', 'return', 'default']);
    expect(keywordsIn('switch (a) { case 1: { default: b } }')).toEqual(['switch', 'case']);
  });

  it('is a keyword where a value is assigned or exported', () => {
    expect(keywordsIn('export = a')).toEqual(['export']);
    expect(keywordsIn('export default a')).toEqual(['export', 'default']);
    expect(keywordsIn('({ a = null, b = this }) => b')).toEqual(['null', 'this']);
    expect(keywordsIn('a === null; this == b; undefined => c')).toEqual(['null', 'this', 'undefined']);
  });
});

describe('as, satisfies, is, of and from', () => {
  it.each<[string, string[]]>([
    ['a as B', ['as']],
    ["a! as B; f() as B; [a] as B; 'a' as B; 1 as B; `a` as B; <a /> as B", ['as', 'as', 'as', 'as', 'as', 'as', 'as']],
    ['a as Array<B> as this', ['as', 'as', 'this']],
    ['{ a: 1 } as const satisfies B', ['as', 'const', 'satisfies']],
    ['this as\n  | A\n  | B', ['this', 'as']],
    ["import { a as b, default as c } from 'd'", ['import', 'as', 'as', 'from']],
    ["import * as a from 'b'; export * from 'c'", ['import', 'as', 'from', 'export', 'from']],
    ["import type from 'a'", ['import', 'from']],
    ['for (const a of b); for (const { a } of b); for (const [a] of b);', ['for', 'const', 'of', 'for', 'const', 'of', 'for', 'const', 'of']],
    ['for (const [a]of(b)); for await (a\n  of /* c */ d);', ['for', 'const', 'of', 'for', 'await', 'of']],
    ['(a): a is B => c; (): this is B => c', ['is', 'this', 'is']],
  ])('are keywords between two values in %s', (source, expected) => {
    expect(keywordsIn(source)).toEqual(expected);
  });

  it.each([
    'as(a); is.a(b); of(c); from(d)',
    'a > as.length && b > of; c > is + 1',
    'a = from - of; from += as; f(of, is)',
    'a * from; a ? as : of; () => of(b)',
    '({ as, is, of, from }) => from',
    'a = { as: A, from: b, is: c }',
    'a: string\n  from: Date\n  of?: b',
    'a = b\nof(c)\nfrom(d)',
    '{ a() {} of(b) {} }',
  ])('are names in %s', (source) => {
    expect(keywordsIn(source)).toEqual([]);
  });
});

describe('a word that is only a keyword in front of a name', () => {
  it.each<[string, string[]]>([
    ['type A = b; type C<D> = E', ['type', 'type']],
    ["export type { A } from 'b'; import type * as C from 'd'", ['export', 'type', 'from', 'import', 'type', 'as', 'from']],
    ["import type A from 'b'; import { type C, type D as E } from 'f'", ['import', 'type', 'from', 'import', 'type', 'type', 'as', 'from']],
    ['interface A extends B {}', ['interface', 'extends']],
    ['class A implements B {}; class C\n  implements\n    D {}', ['class', 'implements', 'class', 'implements']],
    ['enum A {}; const enum B {}; declare enum C {}', ['enum', 'const', 'enum', 'declare', 'enum']],
    ["namespace A.B {}; declare module 'c' {}; declare global {}", ['namespace', 'declare', 'module', 'declare']],
    ['abstract class A { abstract b(): c }', ['abstract', 'class', 'abstract']],
    ['private readonly a = 1; protected static override b() {}', ['private', 'readonly', 'protected', 'static', 'override']],
    ['constructor(public a: B, private readonly c: D) {}', ['public', 'private', 'readonly']],
    ['readonly [a: string]: B; a: readonly string[]; b: readonly (C | D)[]', ['readonly', 'readonly', 'readonly']],
    ["get a() {}; set b(c) {}; get [d]() {}; static get 'e'() {}; set #f(g) {}", ['get', 'set', 'get', 'static', 'get', 'set']],
    ['static { a() }; static async *b() {}; async *[c]() {}; private *d() {}', ['static', 'static', 'async', 'async', 'private']],
    ['static from(a) {}; readonly of: B; static as = 1; get is() {}', ['static', 'readonly', 'static', 'get']],
    ['a: keyof typeof b; c: keyof (D | E); f: keyof { g: H }', ['keyof', 'typeof', 'keyof', 'keyof']],
    ['A extends infer B ? unique symbol : C', ['extends', 'infer', 'unique']],
    ['(a): asserts a is B => c; (d): asserts d => e', ['asserts', 'is', 'asserts']],
    ['using a = b; await using c = d; accessor e = f', ['using', 'await', 'using', 'accessor']],
    ['async function a() {}; async b => c; async <T,>(d: T) => e', ['async', 'function', 'async', 'async']],
  ])('is one in %s', (source, expected) => {
    expect(keywordsIn(source)).toEqual(expected);
  });

  it.each<[string, string[]]>([
    ['type = a.type; f(type, module, declare); type(b); type\nc', []],
    ['({ type, get, set, async, static: a, readonly }) => set(get(type))', []],
    ['type: a; get?: b; abstract: c; async: d; interface: e; enum: f', []],
    ['static(a); readonly(b); async.map(c); module.exports = d; namespace.e', []],
    ['type in a; type instanceof B; type as C; (type) => type is D', ['in', 'instanceof', 'as', 'is']],
    ['for (const type of types); for (const get of [a]);', ['for', 'const', 'of', 'for', 'const', 'of']],
    ["import type from 'a'; import { get as b } from 'c'", ['import', 'from', 'import', 'as', 'from']],
    ['f(type as\n  | A)', ['as']],
    ['type * 2 + get / 2; a = out ? set : using', []],
    ['function async<T>(a: T): b {} function keyof<T>(a: T) {} function type(a) {}; keyof(a)', ['function', 'function', 'function']],
  ])('is a name in %s', (source, others) => {
    expect(keywordsIn(source)).toEqual(others);
  });
});

describe('a word in front of parentheses', () => {
  it.each<[string, string[]]>([
    ['delete(a) { b }', []],
    ['delete(a: string, b = c(d)): Promise<e> { f }', []],
    ['delete<T>(a: T): Promise<T> { b }', []],
    ["@Delete(':id')\n  delete(@Param('id') a: string) { b }", []],
    ['a = { import(b) {}, new(c) {}, in(d) { e } }', []],
    ['a: { delete(b: c): d; for(e: string): f }', []],
    ['a() {}\n  catch(b) {}\n  finally(c) {}\n  if(d): e {}', []],
    ['catch<T>(a: T) {}', []],
    ['with(a: number, b: c) {}\n  return(d?: e): Promise<f> {}\n  throw(g): h[] {}', []],
    ['for() {}; for(a) {}; for(b, c = {}) {}; for(d?: e) {}', []],
    ['import(a) { return this.b }; export(c) { if (d) {} }', ['return', 'this', 'if']],
    ['async delete(a) {}; static new(b) {}; public import(c: d): e {}', ['async', 'static', 'public']],
  ])('is the name of a method in %s', (source, others) => {
    expect(keywordsIn(source)).toEqual(others);
  });

  it.each<[string, string[]]>([
    ['if (a) {} for (;;) {} while (b) {} switch (c) {}', ['if', 'for', 'while', 'switch']],
    ['for (0, a(); b; c) {}', ['for']],
    ['try {} catch (a) {} finally {}; try {}\ncatch {}\nfinally {}', ['try', 'catch', 'finally', 'try', 'catch', 'finally']],
    ['for await (const a of b) {}', ['for', 'await', 'const', 'of']],
    ['a = function (b: c): d {}; e = function <T>(f: T) {}', ['function', 'function']],
    ['class A extends (B) {}', ['class', 'extends']],
    ['delete (a.b);\nimport(c);\nsuper(d)\n  this.e', ['delete', 'import', 'super', 'this']],
    ['return (a: b): c => { d }; return (e): { f: g } => h', ['return', 'return']],
    ['export default (a: b): c => d', ['export', 'default']],
    ["a ? import('b') : import('c')", ['import', 'import']],
    ['a: { new (b: c): d; new <T>(e: T): f }', ['new', 'new']],
    ['type A = abstract new (b: c) => d', ['type', 'abstract', 'new']],
    ['switch (a) { case (b): c }', ['switch', 'case']],
  ])('is a keyword in %s', (source, expected) => {
    expect(keywordsIn(source)).toEqual(expected);
  });

  it('is the keyword async only if the parentheses belong to an arrow function', () => {
    expect(keywordsIn('async (a) => b; async (c: () => d): Promise<e> => f; async () => {}')).toEqual(['async', 'async', 'async']);
    expect(keywordsIn('beforeEach(async(() => { a })); async(b, (c) => d); e = { async(f) {} }')).toEqual([]);
  });
});
