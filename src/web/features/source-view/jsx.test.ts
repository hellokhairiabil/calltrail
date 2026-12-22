import { describe, expect, it } from 'vitest';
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
