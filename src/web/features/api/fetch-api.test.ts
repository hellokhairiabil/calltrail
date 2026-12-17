import { describe, expect, it } from 'vitest';
import { ApiError } from './api.js';
import { createFetchApi } from './fetch-api.js';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('createFetchApi', () => {
  it('requests the graph with a relative url', async () => {
    const urls: string[] = [];
    const api = createFetchApi(async (url) => {
      urls.push(url);
      return json({ root: '/r', symbols: [], edges: [] });
    });
    expect(await api.graph()).toEqual({ root: '/r', symbols: [], edges: [] });
    expect(urls).toEqual(['api/graph']);
  });

  it('encodes the symbol id in the source url', async () => {
    const urls: string[] = [];
    const api = createFetchApi(async (url) => {
      urls.push(url);
      return json({ symbol: {}, code: 'x' });
    });
    await api.source('a b#c,d@3%');
    expect(urls).toEqual(['api/source?id=a%20b%23c%2Cd%403%25']);
  });

  it('turns an error response into an ApiError with the server message', async () => {
    const api = createFetchApi(async () => json({ error: 'Unknown symbol' }, 404));
    await expect(api.source('x')).rejects.toMatchObject({ name: 'ApiError', status: 404, message: 'Unknown symbol' });
  });

  it('falls back to the status text when the error body is not json', async () => {
    const api = createFetchApi(async () => new Response('boom', { status: 500, statusText: 'Server Error' }));
    await expect(api.graph()).rejects.toMatchObject({ status: 500, message: 'Server Error' });
  });

  it('reports an unreachable server with status 0', async () => {
    const api = createFetchApi(async () => {
      throw new TypeError('fetch failed');
    });
    const error = await api.graph().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
  });

  it('rethrows an abort untouched so callers can tell it from a failure', async () => {
    const controller = new AbortController();
    controller.abort();
    const abort = new DOMException('aborted', 'AbortError');
    const api = createFetchApi(async () => {
      throw abort;
    });
    await expect(api.graph(controller.signal)).rejects.toBe(abort);
  });

  it('rejects a successful response that is not json', async () => {
    const api = createFetchApi(async () => new Response('<html>', { status: 200 }));
    await expect(api.graph()).rejects.toThrow(/not valid JSON/);
  });
});
