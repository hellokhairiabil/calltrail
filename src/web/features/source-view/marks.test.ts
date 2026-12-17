import { describe, expect, it } from 'vitest';
import { changedLines } from './marks.js';

describe('changedLines', () => {
  it('is empty when nothing changed', () => {
    expect(changedLines(new Set([1, 2]), new Set([2, 1]))).toEqual([]);
  });

  it('lists lines that were added or removed, sorted', () => {
    expect(changedLines(new Set([1, 5, 9]), new Set([5, 3, 9, 12]))).toEqual([1, 3, 12]);
  });

  it('lists everything when one side is empty', () => {
    expect(changedLines(new Set(), new Set([4, 2]))).toEqual([2, 4]);
    expect(changedLines(new Set([4, 2]), new Set())).toEqual([2, 4]);
  });
});
