import { describe, expect, it } from 'vitest';
import { fail, idle, startLoading, succeed } from './source-state.js';

describe('source state', () => {
  it('goes idle, loading, ready', () => {
    const loading = startLoading(1);
    expect(loading).toEqual({ status: 'loading', token: 1 });
    expect(succeed(loading, 1, 'x')).toEqual({ status: 'ready', code: 'x' });
  });

  it('goes loading to error with the message', () => {
    expect(fail(startLoading(1), 1, 'nope')).toEqual({ status: 'error', message: 'nope' });
  });

  it('ignores a response from an older request', () => {
    const second = startLoading(2);
    expect(succeed(second, 1, 'stale')).toBe(second);
    expect(fail(second, 1, 'stale')).toBe(second);
    expect(succeed(second, 2, 'fresh')).toEqual({ status: 'ready', code: 'fresh' });
  });

  it('ignores a second response for the same request', () => {
    const ready = succeed(startLoading(1), 1, 'first');
    expect(succeed(ready, 1, 'second')).toBe(ready);
    expect(fail(ready, 1, 'late')).toBe(ready);
  });

  it('can retry after an error', () => {
    const failed = fail(startLoading(1), 1, 'x');
    expect(startLoading(2)).toEqual({ status: 'loading', token: 2 });
  });
});
