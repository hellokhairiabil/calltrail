import { describe, expect, it } from 'vitest';
import type { Graph } from '../../../features/graph/index.js';
import { createFakeApi } from '../api/index.js';
import { createSourceStore } from './source-store.js';

const graph: Graph = {
  root: '/r',
  symbols: [
    { id: 'a#x', name: 'x', kind: 'function', file: 'a', line: 1, endLine: 1 },
    { id: 'a#y', name: 'y', kind: 'function', file: 'a', line: 2, endLine: 2 },
  ],
  edges: [],
};

describe('createSourceStore', () => {
  it('fetches once per symbol and serves repeats from the cache', async () => {
    const api = createFakeApi({ graph, sources: { 'a#x': 'code x' } });
    const store = createSourceStore(api);
    expect(store.peek('a#x')).toBeUndefined();
    expect(await store.load('a#x')).toBe('code x');
    expect(await store.load('a#x')).toBe('code x');
    expect(store.peek('a#x')).toBe('code x');
    expect(api.sourceCalls).toEqual(['a#x']);
  });

  it('shares one request between concurrent callers', async () => {
    const api = createFakeApi({ graph, sources: { 'a#x': 'code x' } });
    const store = createSourceStore(api);
    const [first, second] = await Promise.all([store.load('a#x'), store.load('a#x')]);
    expect([first, second]).toEqual(['code x', 'code x']);
    expect(api.sourceCalls).toHaveLength(1);
  });

  it('does not remember a failure, so a retry asks again', async () => {
    const sources: Record<string, string> = {};
    const api = createFakeApi({ graph, sources });
    const store = createSourceStore(api);
    await expect(store.load('a#y')).rejects.toMatchObject({ status: 404 });
    sources['a#y'] = 'now there';
    expect(await store.load('a#y')).toBe('now there');
    expect(api.sourceCalls).toEqual(['a#y', 'a#y']);
  });

  it('swallows failures when prefetching', async () => {
    const api = createFakeApi({ graph });
    const store = createSourceStore(api);
    store.prefetch('a#x');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.peek('a#x')).toBeUndefined();
  });
});
