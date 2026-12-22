import { describe, expect, it } from 'vitest';
import { sliceLines } from './slice-lines.js';

describe('sliceLines', () => {
  const text = 'a\nb\nc\nd';

  it('returns an inclusive 1-based range', () => {
    expect(sliceLines(text, 2, 3)).toBe('b\nc');
    expect(sliceLines(text, 1, 1)).toBe('a');
  });

  it('clamps an end past the file length', () => {
    expect(sliceLines(text, 3, 99)).toBe('c\nd');
  });

  it('gives the same lines for CRLF files', () => {
    expect(sliceLines('a\r\nb\r\nc\r\nd', 2, 3)).toBe('b\nc');
  });

  it('returns an empty string when the range is past the end', () => {
    expect(sliceLines(text, 10, 12)).toBe('');
  });
});
