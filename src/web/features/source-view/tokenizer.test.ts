import { describe, expect, it } from 'vitest';
import { splitIntoLines, toLocalLines } from './lines.js';
import { tokenize } from './tokenizer.js';
import type { Token } from './tokens.js';

const kinds = (source: string): [string, string][] =>
  tokenize(source)
    .filter((token) => token.type !== 'plain' || token.text.trim() !== '')
    .map((token) => [token.type, token.text.trim()]);

describe('tokenize', () => {
  it('finds comments, strings, numbers and keywords', () => {
    expect(kinds("const x = 'a\\'b' + 0x1F; // done")).toEqual([
      ['keyword', 'const'],
      ['plain', 'x ='],
      ['string', "'a\\'b'"],
      ['plain', '+'],
      ['number', '0x1F'],
      ['plain', ';'],
      ['comment', '// done'],
    ]);
  });

  it('keeps a block comment together across lines and survives an unterminated one', () => {
    expect(kinds('a /* x\ny */ b')[1]).toEqual(['comment', '/* x\ny */']);
    expect(kinds('a /* never closed')[1]).toEqual(['comment', '/* never closed']);
  });

  it('treats a template with nested expressions as one token', () => {
    const tokens = tokenize('x = `a ${ f(`in ${y}`) + "}" } b`; z');
    expect(tokens.find((t) => t.type === 'template')?.text).toBe('`a ${ f(`in ${y}`) + "}" } b`');
    expect(tokens.at(-1)?.text).toBe('; z');
  });

  it('takes the first line of a script for a comment', () => {
    expect(kinds('#!/usr/bin/env node\nrun();')).toEqual([
      ['comment', '#!/usr/bin/env node'],
      ['plain', 'run();'],
    ]);
  });

  it('reads the code inside a template like any other code', () => {
    const template = '`${ /* } ` */ text.replace(/[`}]/g, "}") }`';
    expect(tokenize(`x = ${template}; y`)).toEqual([
      { type: 'plain', text: 'x = ' },
      { type: 'template', text: template },
      { type: 'plain', text: '; y' },
    ]);
  });

  it('survives templates that are nested deeper than the call stack goes', () => {
    const source = '`${'.repeat(100_000);
    expect(tokenize(source)).toEqual([{ type: 'template', text: source }]);
  });

  it('ends an unterminated string at the line break', () => {
    expect(kinds("'abc\nnext")[0]).toEqual(['string', "'abc"]);
  });

  it('tells a regex from a division', () => {
    expect(kinds('x = a / b / c').some(([type]) => type === 'regex')).toBe(false);
    expect(kinds('return /ab[/]c/gi.test(s)')[1]).toEqual(['regex', '/ab[/]c/gi']);
    expect(kinds('const r = /x+/;')[2]).toEqual(['regex', '/x+/']);
    expect(kinds('f(1) / 2 / 3').some(([type]) => type === 'regex')).toBe(false);
  });

  it('takes a slash for a division behind x++ and x!, which end a value', () => {
    expect(kinds('i++ / 2 / 3; a.b! / c / d').some(([type]) => type === 'regex')).toBe(false);
    expect(kinds('a && !/x/.test(b)')).toContainEqual(['regex', '/x/']);
  });

  it('finds a regex where a statement or an exported value starts', () => {
    expect(kinds('if (f(a)) /x/.exec(b)')).toContainEqual(['regex', '/x/']);
    expect(kinds('while (a) /x/.exec(b)')).toContainEqual(['regex', '/x/']);
    expect(kinds('if (a) { b } /x/.exec(c)')).toContainEqual(['regex', '/x/']);
    expect(kinds('try { a } finally {} /x/.exec(c)')).toContainEqual(['regex', '/x/']);
    expect(kinds('export default /x/;')).toContainEqual(['regex', '/x/']);
    expect(kinds('call(if_(a) / b / c)').some(([type]) => type === 'regex')).toBe(false);
  });

  it('lets a closing brace end the brackets that were left open inside it', () => {
    expect(tokenize('`${ f([ }`; x')).toEqual([
      { type: 'template', text: '`${ f([ }`' },
      { type: 'plain', text: '; x' },
    ]);
  });

  it('does not take a lone slash at the end for a regex', () => {
    expect(tokenize('x = /').map((t) => t.text).join('')).toBe('x = /');
  });

  it('reads numbers with separators, exponents, bigint and leading dots', () => {
    expect(kinds('1_000 1e-3 .5 10n 0b101')).toEqual([
      ['number', '1_000'],
      ['number', '1e-3'],
      ['number', '.5'],
      ['number', '10n'],
      ['number', '0b101'],
    ]);
  });

  it('merges neighbouring plain text', () => {
    expect(tokenize('a + b')).toEqual([{ type: 'plain', text: 'a + b' }]);
  });
});

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FRAGMENTS = [
  '/*', '*/', '//', '/', '`', '${', '}', '{', "'", '"', '\\', '\n', '\r\n', ' ', 'const', 'return', 'x', '1', '.', '0x', '1e', '[', ']', '(', ')',
  '😀', '\u0000', 'é', '$', '#', '=>', '/=', 'a.b()', 'n', ';', ',', ':', '?', '?.', '!', '++', '=', '@',
  '<', '>', '</', '/>', '<>', '</>', '<a', '<a>', '</a>', '<Card.Header', ' b="', " c='", ' d={', '<T,>', '<T>(', '<T extends ', '<A<', '>>',
  'type ', 'as ', 'is ', 'of ', 'from ', 'async', 'async (', 'delete', 'delete(', 'default:', 'switch (', 'if (', 'get ', 'static ', 'readonly ', 'interface ',
];

/** The pieces must add up to the source, whatever it is, and lines must stay lines. */
function expectWhole(source: string, where: string): void {
  for (const jsx of [false, true]) {
    let tokens: Token[] = [];
    expect(() => {
      tokens = tokenize(source, { jsx });
    }, where).not.toThrow();
    expect(tokens.map((t) => t.text).join(''), where).toBe(source);
    expect(tokens.every((token) => token.text !== ''), where).toBe(true);
    expect(tokens.some((token, index) => token.type === 'plain' && tokens[index + 1]?.type === 'plain'), where).toBe(false);
    const lines = splitIntoLines(tokens);
    expect(lines.length, where).toBe(source.split('\n').length);
    expect(lines.map((line) => line.map((t) => t.text).join('')).join('\n'), where).toBe(source);
  }
}

describe('tokenize on random input', () => {
  for (const seed of [1, 5, 11, 303, 8675309]) {
    it(`never throws and always reproduces the input (seed ${seed})`, () => {
      const random = rng(seed);
      for (let round = 0; round < 400; round += 1) {
        const pieces = 1 + Math.floor(random() * 30);
        let source = '';
        for (let i = 0; i < pieces; i += 1) source += FRAGMENTS[Math.floor(random() * FRAGMENTS.length)];
        expectWhole(source, `seed ${seed} round ${round} source ${JSON.stringify(source)}`);
      }
    });
  }
});

describe('tokenize on a component that is cut somewhere', () => {
  const component = `export async function List<T extends Item>({ items, as: Tag = 'ul' }: Props<T>): Promise<JSX.Element> {
  const get = (item: T) => map.get(item.id)! as Row; // it's cached
  switch (items.length) { default: return <Tag<T> title="it's
    long" {...rest}>Don't {/* here */} {items.map((item) => <li key={\`a\${get(item)}\`}>{item.name}</li>)} <>or</> here</Tag>;
  }
}`;

  it('reproduces every part of it', () => {
    for (let at = 0; at <= component.length; at += 1) {
      expectWhole(component.slice(0, at), `up to ${at}`);
      expectWhole(component.slice(at), `from ${at}`);
    }
  });
});

describe('tokenize on endless repetition', () => {
  // Functions that call each other would overflow the stack here, and searching ahead every time would exceed the time limit.
  it.each(['`${', '<a>', '<a b={', '<a b=', '<a<', '<T>(', '{', '(', '[}', '(}', 'async(', 'if(', '<a "', "'", '</a>', 'x!', 'type '])('copes with %s', (piece) => {
    const source = piece.repeat(40_000);
    expect(tokenize(source, { jsx: true }).reduce((length, token) => length + token.text.length, 0)).toBe(source.length);
  });
});

describe('splitIntoLines', () => {
  it('continues multi-line tokens on the next line and keeps empty lines', () => {
    const lines = splitIntoLines(tokenize('a\n/* x\n\ny */ b'));
    expect(lines).toHaveLength(4);
    expect(lines[1]).toEqual([{ type: 'comment', text: '/* x' }]);
    expect(lines[2]).toEqual([]);
    expect(lines[3]?.[0]).toEqual({ type: 'comment', text: 'y */' });
  });
});

describe('toLocalLines', () => {
  it('maps absolute lines into the symbol and drops the rest', () => {
    expect(toLocalLines([9, 10, 12, 14], 10, 3)).toEqual([1, 3]);
  });
});
