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
    'f({ if: a, extends: [b], export: c })',
    'a = { undefined: 1 }',
  ])('is plain in %s', (source) => {
    expect(keywordsIn(source)).toEqual([]);
  });

  it('is plain where a default export gets or had another name', () => {
    expect(keywordsIn("import { default as a } from 'b'")).not.toContain('default');
    expect(keywordsIn("export { a as default, default as b } from 'c'")).not.toContain('default');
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
