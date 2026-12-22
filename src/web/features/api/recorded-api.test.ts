import { describe, expect, it } from 'vitest';
import { createRecordedApi } from './recorded-api.js';

const symbol = { id: 'a.js#f', name: 'f', kind: 'function', file: 'a.js', line: 1, endLine: 1 };
const recording = { graph: { root: 'demo', symbols: [symbol], edges: [] }, sources: { 'a.js#f': 'function f() {}' } };

describe('createRecordedApi', () => {
  it('answers like the server, from one file that is loaded once', async () => {
    const urls: string[] = [];
    const api = createRecordedApi('demo.json', async (url) => {
      urls.push(url);
      return new Response(JSON.stringify(recording));
    });
    expect(await api.graph()).toEqual(recording.graph);
    expect(await api.source('a.js#f')).toEqual({ symbol, code: 'function f() {}' });
    expect(urls).toEqual(['demo.json']);
  });

  it('answers 404 for a symbol that was not recorded', async () => {
    const api = createRecordedApi('demo.json', async () => new Response(JSON.stringify(recording)));
    await expect(api.source('toString')).rejects.toMatchObject({ name: 'ApiError', status: 404 });
  });

  it('says so when the file is missing', async () => {
    const api = createRecordedApi('demo.json', async () => new Response('', { status: 404 }));
    await expect(api.graph()).rejects.toMatchObject({ name: 'ApiError', status: 404 });
  });
});
