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
