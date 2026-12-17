import http from 'node:http';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyze } from '../analyzer/index.js';
import { fixture } from '../../test-support/fixture.js';
import type { ErrorResponse, Graph, SourceResponse } from '../graph/index.js';
import { startServer } from './index.js';
import type { RunningServer } from './index.js';

const SECRET = 'SECRET-OUTSIDE-THE-WEB-ROOT';

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

/** Sends a request with an untouched path and optional Host header (fetch cannot do either). */
function raw(url: string, rawPath: string, options: { method?: string; host?: string } = {}): Promise<RawResponse> {
  const { port, hostname } = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: hostname,
        port,
        path: rawPath,
        method: options.method ?? 'GET',
        headers: options.host === undefined ? {} : { Host: options.host },
        agent: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('server', () => {
  let base: string;
  let webRoot: string;
  let graph: Graph;
  let server: RunningServer;

  beforeAll(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'calltrail-server-'));
    webRoot = path.join(base, 'web');
    await mkdir(path.join(webRoot, 'assets'), { recursive: true });
    await writeFile(path.join(webRoot, 'index.html'), '<!doctype html><title>calltrail</title>');
    await writeFile(path.join(webRoot, 'assets', 'app.js'), 'console.log(1);');
    await writeFile(path.join(webRoot, 'assets', 'app.css'), 'body{}');
    await writeFile(path.join(webRoot, 'assets', 'logo.svg'), '<svg/>');
    await writeFile(path.join(webRoot, 'assets', 'font.woff2'), 'w');
    await writeFile(path.join(base, 'package.json'), `{"secret":"${SECRET}"}`);
    await writeFile(path.join(base, 'outside.txt'), SECRET);
    await symlink(path.join(base, 'outside.txt'), path.join(webRoot, 'link.txt'));
    await symlink(base, path.join(webRoot, 'outdir'));
    graph = analyze(fixture('esm-basic'));
    server = await startServer({ graph, webRoot, port: 0, host: '127.0.0.1' });
  });

  afterAll(async () => {
    await server.close();
    await rm(base, { recursive: true, force: true });
  });

  it('reports the real port in its url', () => {
    expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  });

  it('serves the graph without exposing the absolute root', async () => {
    const res = await fetch(`${server.url}/api/graph`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const body = (await res.json()) as Graph;
    expect(body.symbols).toEqual(graph.symbols);
    expect(body.edges).toEqual(graph.edges);
    expect(JSON.stringify(body)).not.toContain(graph.root);
  });

  it('serves the source of a symbol', async () => {
    const res = await fetch(`${server.url}/api/source?id=${encodeURIComponent('main.js#summarize')}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as SourceResponse;
    expect(body.symbol.id).toBe('main.js#summarize');
    expect(body.code).toBe('const summarize = (list) => list.length;');
  });

  it('answers 404 for an unknown symbol id', async () => {
    const res = await fetch(`${server.url}/api/source?id=nope`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as ErrorResponse).error).toEqual(expect.any(String));
  });

  it('answers 400 for a missing or empty id', async () => {
    for (const query of ['', '?id=']) {
      const res = await fetch(`${server.url}/api/source${query}`);
      expect(res.status).toBe(400);
      expect(((await res.json()) as ErrorResponse).error).toEqual(expect.any(String));
    }
  });

  it('answers 404 with a JSON error for an unknown /api path', async () => {
    const res = await fetch(`${server.url}/api/nothing`);
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(((await res.json()) as ErrorResponse).error).toEqual(expect.any(String));
  });

  it('answers 405 to anything but GET and HEAD', async () => {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      const res = await fetch(`${server.url}/api/graph`, { method });
      expect(res.status, method).toBe(405);
      expect(res.headers.get('allow')).toBe('GET, HEAD');
    }
    const res = await fetch(`${server.url}/`, { method: 'POST' });
    expect(res.status).toBe(405);
  });

  it('supports HEAD with headers and no body', async () => {
    const api = await raw(server.url, '/api/graph', { method: 'HEAD' });
    expect(api.status).toBe(200);
    expect(api.body).toBe('');
    expect(Number(api.headers['content-length'])).toBeGreaterThan(0);
    const file = await raw(server.url, '/assets/app.js', { method: 'HEAD' });
    expect(file.status).toBe(200);
    expect(file.body).toBe('');
    expect(file.headers['content-length']).toBe('15');
  });

  it('refuses a Host header that is not loopback with the bound port', async () => {
    const port = new URL(server.url).port;
    for (const host of ['evil.example', `evil.example:${port}`, 'localhost:1', 'localhost']) {
      const res = await raw(server.url, '/api/graph', { host });
      expect(res.status, host).toBe(403);
    }
    for (const host of [`localhost:${port}`, `127.0.0.1:${port}`]) {
      expect((await raw(server.url, '/api/graph', { host })).status, host).toBe(200);
    }
  });

  it('sends no-store on a Host-rejected /api response', async () => {
    const res = await raw(server.url, '/api/graph', { host: 'evil.example' });
    expect(res.status).toBe(403);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('sends no-store on the 500 handler for /api', async () => {
    const broken = await startServer({
      graph: { ...graph, extra: BigInt(1) } as unknown as Graph,
      webRoot,
      port: 0,
      host: '127.0.0.1',
    });
    try {
      const res = await raw(broken.url, '/api/graph');
      expect(res.status).toBe(500);
      expect(res.headers['cache-control']).toBe('no-store');
    } finally {
      await broken.close();
    }
  });

  it('accepts its own Host when bound to a non-default loopback address', async () => {
    const other = await startServer({ graph, webRoot, port: 0, host: '127.0.0.2' });
    try {
      const port = new URL(other.url).port;
      expect(other.url).toBe(`http://127.0.0.2:${port}`);
      expect((await raw(other.url, '/api/graph', { host: `127.0.0.2:${port}` })).status).toBe(200);
      expect((await raw(other.url, '/api/graph', { host: `evil.com:${port}` })).status).toBe(403);
      expect((await raw(other.url, '/api/graph', { host: '127.0.0.2' })).status).toBe(403);
      expect((await raw(other.url, '/api/graph', { host: `127.0.0.2.:${port}` })).status).toBe(403);
      expect((await raw(other.url, '/api/graph', { host: `127.0.0.2:${port},evil.com` })).status).toBe(403);
    } finally {
      await other.close();
    }
  });

  it('serves index.html at /', async () => {
    const res = await fetch(`${server.url}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.text()).toContain('<title>calltrail</title>');
  });

  it('serves static files with the right content type', async () => {
    const expected: Record<string, string> = {
      '/assets/app.js': 'text/javascript; charset=utf-8',
      '/assets/app.css': 'text/css; charset=utf-8',
      '/assets/logo.svg': 'image/svg+xml; charset=utf-8',
      '/assets/font.woff2': 'font/woff2',
    };
    for (const [url, type] of Object.entries(expected)) {
      const res = await fetch(`${server.url}${url}`);
      expect(res.status, url).toBe(200);
      expect(res.headers.get('content-type'), url).toBe(type);
      expect(res.headers.get('cache-control'), url).toBeNull();
    }
  });

  it('answers 404 for a missing file and for a directory', async () => {
    expect((await fetch(`${server.url}/missing.js`)).status).toBe(404);
    expect((await fetch(`${server.url}/assets`)).status).toBe(404);
  });

  it('answers 404 to traversal, plain and percent-encoded', async () => {
    const paths = [
      '/../package.json',
      '/assets/../../package.json',
      '/%2e%2e/package.json',
      '/%2E%2E%2Fpackage.json',
      '/..%2fpackage.json',
      '/assets/%2e%2e/%2e%2e/package.json',
      '/%252e%252e/package.json',
      '/..%5cpackage.json',
      '/%00',
      '/%',
    ];
    for (const p of paths) {
      const res = await raw(server.url, p);
      expect(res.status, p).toBe(404);
      expect(res.body, p).not.toContain(SECRET);
    }
  });

  it('does not follow symlinks out of the web root', async () => {
    for (const p of ['/link.txt', '/outdir/outside.txt', '/outdir/package.json']) {
      const res = await raw(server.url, p);
      expect(res.status, p).toBe(404);
      expect(res.body, p).not.toContain(SECRET);
    }
  });

  it('never returns bytes from outside the web root for hostile paths', async () => {
    const seed = Number(process.env.SEED ?? 424242);
    let state = seed;
    const rand = () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const parts = [
      '..', '.', '%2e%2e', '%2E%2E', '%252e%252e', '%2f', '%5c', '%00', '%c0%ae', '%', 'assets', 'outdir',
      'link.txt', 'outside.txt', 'package.json', 'index.html', '', 'web', ...'abc'.split(''),
    ];
    const seps = ['/', '/', '%2f', '%5c', ''];
    for (let i = 0; i < 300; i++) {
      const n = 1 + Math.floor(rand() * 6);
      let p = '';
      for (let j = 0; j < n; j++) p += seps[Math.floor(rand() * seps.length)] + parts[Math.floor(rand() * parts.length)];
      p = '/' + p.replace(/^\/+/, '');
      const res = await raw(server.url, p);
      if (res.body.includes(SECRET)) throw new Error(`leak with seed ${seed} on path ${p}`);
    }
  });

  it('never puts an absolute path in an API body', async () => {
    for (const p of ['/api/graph', '/api/source?id=nope', '/api/source', '/api/zzz']) {
      expect((await raw(server.url, p)).body, p).not.toContain(graph.root);
    }
  });
});

describe('server lifecycle', () => {
  const graph: Graph = { root: '/nonexistent', symbols: [], edges: [] };

  it('rejects with a clear message when the port is in use', async () => {
    const first = await startServer({ graph, webRoot: tmpdir(), port: 0, host: '127.0.0.1' });
    try {
      const port = Number(new URL(first.url).port);
      await expect(startServer({ graph, webRoot: tmpdir(), port, host: '127.0.0.1' })).rejects.toThrow(
        `Port ${port} is already in use`,
      );
    } finally {
      await first.close();
    }
  });

  it('closes even while a keep-alive connection is open', async () => {
    const running = await startServer({ graph, webRoot: tmpdir(), port: 0, host: '127.0.0.1' });
    const agent = new http.Agent({ keepAlive: true });
    const { port } = new URL(running.url);
    await new Promise<void>((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/api/graph', agent }, (res) => {
          res.resume();
          res.on('end', resolve);
        })
        .on('error', reject);
    });
    await running.close();
    agent.destroy();
  });
});
