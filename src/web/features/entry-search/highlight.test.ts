import { describe, expect, it } from 'vitest';
import { highlightSegments } from './highlight.js';

describe('highlightSegments', () => {
  it('splits a name into matched and plain runs', () => {
    expect(highlightSegments('parse', [0, 1])).toEqual([
      { text: 'pa', matched: true },
      { text: 'rse', matched: false },
    ]);
  });

  it('keeps a surrogate pair together', () => {
    expect(highlightSegments('\u{1F600}fn', [2, 3])).toEqual([
      { text: '\u{1F600}', matched: false },
      { text: 'fn', matched: true },
    ]);
    expect(highlightSegments('a\u{1F600}b', [1])).toEqual([
      { text: 'a', matched: false },
      { text: '\u{1F600}', matched: true },
      { text: 'b', matched: false },
    ]);
  });

  it('returns the whole name as one plain run when nothing matched', () => {
    expect(highlightSegments('abc', [])).toEqual([{ text: 'abc', matched: false }]);
    expect(highlightSegments('', [])).toEqual([]);
  });
});
