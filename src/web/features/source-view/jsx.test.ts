import { describe, expect, it } from 'vitest';
import { mayHoldJsx } from './jsx.js';
import { tokenize } from './tokenizer.js';
import type { TokenType } from './tokens.js';

const kinds = (source: string): [string, string][] =>
  tokenize(source, { jsx: true })
    .filter((token) => token.text.trim() !== '')
    .map((token) => [token.type, token.text.trim()]);

const textsOf = (type: TokenType, source: string): string[] =>
  tokenize(source, { jsx: true })
    .filter((token) => token.type === type)
    .map((token) => token.text);

describe('mayHoldJsx', () => {
  it.each(['a.tsx', 'src/b.jsx', 'c.js', 'app/(shop)/[id].test.js', 'D.JS'])('is true for %s', (file) => {
    expect(mayHoldJsx(file)).toBe(true);
  });

  it.each(['a.ts', 'b.mts', 'c.cts', 'd.mjs', 'e.cjs', 'f.d.ts', 'js', 'tsx/a.ts', ''])('is false for %s', (file) => {
    expect(mayHoldJsx(file)).toBe(false);
  });
});

describe('JSX tags', () => {
  it('finds the names of opening, closing and self-closing tags', () => {
    expect(kinds('return <Card.Header><svg:rect/><my-tag /></Card.Header>;')).toEqual([
      ['keyword', 'return'],
      ['plain', '<'],
      ['tag', 'Card.Header'],
      ['plain', '><'],
      ['tag', 'svg:rect'],
      ['plain', '/><'],
      ['tag', 'my-tag'],
      ['plain', '/></'],
      ['tag', 'Card.Header'],
      ['plain', '>;'],
    ]);
  });

  it('knows no tags in a file without JSX', () => {
    expect(tokenize('return <Foo>value;', { jsx: false }).some((token) => token.type === 'tag')).toBe(false);
    expect(tokenize('return <Foo>value;').some((token) => token.type === 'tag')).toBe(false);
  });

  it('goes on with code behind the element', () => {
    expect(kinds("const a = <b>it's</b> as c, d = 'e' / 2;")).toEqual([
      ['keyword', 'const'],
      ['plain', 'a = <'],
      ['tag', 'b'],
      ['plain', ">it's</"],
      ['tag', 'b'],
      ['plain', '> as c, d ='],
      ['string', "'e'"],
      ['plain', '/'],
      ['number', '2'],
      ['plain', ';'],
    ]);
  });
});

describe('a "<" in a file with JSX', () => {
  it('opens a tag wherever a value can start', () => {
    for (const before of ['return', 'export default', 'x =', '() =>', 'a &&', 'a ||', 'a ??', 'a ?', '{ b:', 'f(', '[a,', 'yield', 'case 1:', '']) {
      expect(textsOf('tag', `${before} <Foo bar />`), before).toEqual(['Foo']);
      expect(textsOf('tag', `${before} <Foo>it's</Foo>`), before).toEqual(['Foo', 'Foo']);
    }
  });

  it.each([
    'a < b',
    'a <b && c> d',
    'i++ <n',
    'a() <b',
    'a[0] <b',
    'a! <b',
    '1 <<b',
    "useState<string>('')",
    'Array<Foo>',
    'new Map<string, Foo>()',
    'x as Foo<Bar>',
    'a?.<Foo>(b)',
    'const f = <T,>(x: T) => x',
    'const f = <T extends object>(x: T) => x',
    'const f = <T = object>(x: T) => x',
    'const f = async <T, U>(x: T): Promise<U> => x',
    'const f = <const T extends object>(x: T) => x',
    'function f<T>(this: Foo<T>) {}',
    'class A<T> extends B<T> implements C<T> {}',
    'type F = <T>(x: T) => T',
    'type F = { a: <T>(x: T) => T; <T>(x: T): T; new <T>(x: T): T }',
    'type F = A | <T>(x: T) => T',
    'let x = y as <T>(x: T) => T',
  ])('opens no tag in %s', (source) => {
    expect(textsOf('tag', source)).toEqual([]);
    expect(textsOf('string', `${source}; const s = 'x';`)).toContain("'x'");
  });

  it('opens a tag that only resembles type parameters', () => {
    expect(textsOf('tag', '<T extends="a" />')).toEqual(['T']);
    expect(textsOf('tag', '<T extends>it\'s</T>')).toEqual(['T', 'T']);
    expect(textsOf('tag', "<b>(it's optional)</b>")).toEqual(['b', 'b']);
  });

  it('does not take the closing tag of another element for proof', () => {
    expect(textsOf('tag', "type F = <T>(x: T) => T; const a = <Table>it's</Table>")).toEqual(['Table', 'Table']);
  });

  it('opens the type arguments of a component behind its name', () => {
    const source = "<Select<Map<'a' | 'b', { c: () => void }>, () => void> title=\"d\">it's</Select>";
    expect(textsOf('tag', source)).toEqual(['Select', 'Select']);
    expect(textsOf('string', source)).toEqual(["'a'", "'b'", '"d"']);
  });
});

describe('JSX attributes', () => {
  it('have plain names, whatever they are called', () => {
    expect(kinds('x = <input type="text" for=\'a\' data-in={1} xlink:href="b" default />')).toEqual([
      ['plain', 'x = <'],
      ['tag', 'input'],
      ['plain', 'type='],
      ['string', '"text"'],
      ['plain', 'for='],
      ['string', "'a'"],
      ['plain', 'data-in={'],
      ['number', '1'],
      ['plain', '} xlink:href='],
      ['string', '"b"'],
      ['plain', 'default />'],
    ]);
  });

  it('hold strings that may span lines and know no escapes', () => {
    expect(textsOf('string', '<a title="one\n  // two\\" rel=\'"\' />')).toEqual(['"one\n  // two\\"', "'\"'"]);
  });

  it('end an unterminated string at the line break', () => {
    expect(textsOf('string', '<a title="one\n  href={x} />')).toEqual(['"one']);
  });

  it('hold code in braces, with everything that code can hold', () => {
    const source = "<Row style={{ width: '1px' }} onClick={() => go(a > b)} {...rest} icon={<Icon name=\"x\" />}>don't</Row>";
    expect(textsOf('string', source)).toEqual(["'1px'", '"x"']);
    expect(textsOf('tag', source)).toEqual(['Row', 'Icon', 'Row']);
  });

  it('hold elements and fragments, with or without braces', () => {
    expect(textsOf('tag', "<A b=<B c={<>it's</>} /> d={<D>it's</D>}>it's</A>")).toEqual(['A', 'B', 'D', 'D', 'A']);
    expect(textsOf('string', "<A b=<B c={<>it's</>} /> d={<D>it's</D>}>it's</A>")).toEqual([]);
  });

  it('may have comments between them', () => {
    expect(textsOf('comment', "<a // it's\n href={x} /* > */ />")).toEqual(["// it's", '/* > */']);
  });
});

describe('JSX text', () => {
  it('is plain whatever it contains', () => {
    const text = `Don't visit https://example.com for \`free\`, "in" /* 24 */ hours > now`;
    expect(kinds(`<p>${text}</p>`)).toEqual([
      ['plain', '<'],
      ['tag', 'p'],
      ['plain', `>${text}</`],
      ['tag', 'p'],
      ['plain', '>'],
    ]);
  });

  it('is plain between elements as well', () => {
    expect(kinds("<p><b>one</b> and <i>two</i> aren't three</p>").every(([type]) => type === 'plain' || type === 'tag')).toBe(true);
    expect(textsOf('tag', "<p><b>one</b> and <i>two</i> aren't three</p>")).toEqual(['p', 'b', 'b', 'i', 'i', 'p']);
  });

  it('switches to code inside braces and back behind them', () => {
    expect(kinds("<li>it's {a / b} of {fn({ c: 'x' })}, isn't it</li>")).toEqual([
      ['plain', '<'],
      ['tag', 'li'],
      ['plain', ">it's {a / b} of {fn({ c:"],
      ['string', "'x'"],
      ['plain', "})}, isn't it</"],
      ['tag', 'li'],
      ['plain', '>'],
    ]);
  });

  it('nests code in text in code', () => {
    const source = "<ul>{on ? items.map((x) => <li>won't {`a ${<b>isn't</b>}`} {'y'}</li>) : <i>don't</i>}</ul>";
    expect(textsOf('tag', source)).toEqual(['ul', 'li', 'li', 'i', 'i', 'ul']);
    expect(textsOf('template', source)).toEqual(["`a ${<b>isn't</b>}`"]);
    expect(textsOf('string', source)).toEqual(["'y'"]);
  });

  it('finds a comment in braces', () => {
    expect(textsOf('comment', "<p>{/* it's <b> */}{// one\n}</p>")).toEqual(["/* it's <b> */", '// one']);
  });

  it('is found in fragments', () => {
    expect(kinds("x = <>don't<br/> stop</>;")).toEqual([
      ['plain', "x = <>don't<"],
      ['tag', 'br'],
      ['plain', '/> stop</>;'],
    ]);
  });
});
