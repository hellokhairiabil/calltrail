import http from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixture } from '../../test-support/fixture.js';
import type { Graph } from '../graph/index.js';
import { run } from './index.js';

function fakeIo() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: { stdout: { write: (s: string) => out.push(s) }, stderr: { write: (s: string) => err.push(s) } },
    out: () => out.join(''),
    err: () => err.join(''),
  };
}

let scratch: string;
beforeAll(async () => {
  scratch = await mkdtemp(path.join(tmpdir(), 'calltrail-cli-'));
});
afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
});

describe('help, version and usage errors', () => {
  it('prints help to stdout', async () => {
    const t = fakeIo();
    expect(await run(['--help'], t.io)).toBe(0);
    expect(t.out()).toContain('Usage: calltrail');
    expect(await run(['-h'], fakeIo().io)).toBe(0);
  });

  it('prints the version from package.json', async () => {
    const t = fakeIo();
    const pkg = JSON.parse(await readFile(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(await run(['--version'], t.io)).toBe(0);
    expect(t.out()).toBe(`${pkg.version}\n`);
  });

  it('uses an injected version', async () => {
    const t = fakeIo();
    await run(['--version'], t.io, { version: '9.9.9' });
    expect(t.out()).toBe('9.9.9\n');
  });

  it.each([[[]], [['bogus']], [['analyze']], [['serve']], [['serve', 'x', '--port', 'nope']], [['analyze', 'x', '--wat']]])(
    'returns 2 with usage on stderr for %j',
    async (argv) => {
      const t = fakeIo();
      expect(await run(argv, t.io)).toBe(2);
      expect(t.err()).toContain('Usage: calltrail');
      expect(t.out()).toBe('');
    },
  );
});

describe('analyze', () => {
  const dir = fixture('esm-basic');

  it('prints the graph JSON to stdout and a summary to stderr', async () => {
    const t = fakeIo();
    expect(await run(['analyze', dir], t.io)).toBe(0);
    const graph = JSON.parse(t.out()) as Graph;
    expect(graph.symbols.map((s) => s.id)).toContain('main.js#run');
    expect(t.err()).toMatch(/^calltrail: \d+ symbols, \d+ edges \(\d+ unresolved\)\n$/);
  });

  it('writes to a file with -o and keeps stdout empty', async () => {
    const file = path.join(scratch, 'graph.json');
    const t = fakeIo();
    expect(await run(['analyze', dir, '-o', file], t.io)).toBe(0);
    expect(t.out()).toBe('');
    expect((JSON.parse(await readFile(file, 'utf8')) as Graph).symbols.length).toBeGreaterThan(0);
    expect(t.err()).toContain('written to');
  });

  it('returns 1 when the output file cannot be written', async () => {
    const t = fakeIo();
    expect(await run(['analyze', dir, '-o', path.join(scratch, 'no', 'such', 'dir.json')], t.io)).toBe(1);
    expect(t.err()).toContain('Cannot write');
  });

  it('honours --include and --exclude', async () => {
    const only = fakeIo();
    await run(['analyze', dir, '--include', 'main.js'], only.io);
    const files = new Set((JSON.parse(only.out()) as Graph).symbols.map((s) => s.file));
    expect([...files]).toEqual(['main.js']);

    const without = fakeIo();
    await run(['analyze', dir, '--exclude', '**/main.js'], without.io);
    const rest = new Set((JSON.parse(without.out()) as Graph).symbols.map((s) => s.file));
    expect(rest.has('main.js')).toBe(false);
    expect(rest.size).toBeGreaterThan(0);
  });

  it('skips test files unless --include-tests is given', async () => {
    const files = async (extra: string[]) => {
      const t = fakeIo();
      await run(['analyze', fixture('with-tests'), ...extra], t.io);
      return [...new Set((JSON.parse(t.out()) as Graph).symbols.map((s) => s.file))].sort();
    };
    expect(await files([])).toEqual(['index.js']);
    expect(await files(['--include-tests'])).toEqual(['__tests__/greet.js', 'index.js', 'index.spec.js', 'test/greet.js']);
  });

  it('returns 1 for a missing directory and for a file', async () => {
    const missing = fakeIo();
    expect(await run(['analyze', path.join(scratch, 'nope')], missing.io)).toBe(1);
    expect(missing.err()).toContain('Directory not found');
    const file = path.join(scratch, 'f.txt');
    await writeFile(file, 'x');
    const notDir = fakeIo();
    expect(await run(['analyze', file], notDir.io)).toBe(1);
    expect(notDir.err()).toContain('Not a directory');
  });
});

describe('serve', () => {
  let webRoot: string;
  beforeAll(async () => {
    webRoot = path.join(scratch, 'web');
    await mkdir(webRoot);
    await writeFile(path.join(webRoot, 'index.html'), '<title>cli</title>');
  });

  async function startServe(extra: string[], signal: AbortSignal, t = fakeIo()) {
    const done = run(['serve', fixture('classes'), '--port', '0', ...extra], t.io, { signal });
    const deadline = Date.now() + 10_000;
    while (!/^http:\/\//m.test(t.out())) {
      if (Date.now() > deadline) throw new Error(`serve did not start: ${t.err()}`);
      await new Promise((r) => setTimeout(r, 10));
    }
    return { done, url: t.out().trim(), t };
  }

  it('serves until the signal aborts, then closes cleanly', async () => {
    const abort = new AbortController();
    const { done, url, t } = await startServe(['--web-root', webRoot], abort.signal);
    const page = await fetch(`${url}/`);
    expect(await page.text()).toBe('<title>cli</title>');
    const graph = (await (await fetch(`${url}/api/graph`)).json()) as Graph;
    expect(graph.symbols.length).toBeGreaterThan(0);
    abort.abort();
    expect(await done).toBe(0);
    expect(t.err()).toContain('stopped');
    await expect(fetch(`${url}/api/graph`)).rejects.toThrow();
  });

  it('uses the default web root when --web-root is missing', async () => {
    const abort = new AbortController();
    const t = fakeIo();
    const done = run(['serve', fixture('classes'), '--port', '0'], t.io, { signal: abort.signal, defaultWebRoot: webRoot });
    while (!/^http:\/\//m.test(t.out())) await new Promise((r) => setTimeout(r, 10));
    expect(await (await fetch(`${t.out().trim()}/`)).text()).toBe('<title>cli</title>');
    abort.abort();
    expect(await done).toBe(0);
  });

  it('fails before listening when the web app is not built', async () => {
    const t = fakeIo();
    const code = await run(['serve', fixture('classes'), '--port', '0', '--web-root', path.join(scratch, 'absent')], t.io, {
      signal: AbortSignal.abort(),
    });
    expect(code).toBe(1);
    expect(t.err()).toContain('not built');
    expect(t.err()).toContain('npm run build');
    expect(t.out()).toBe('');
  });

  it('returns immediately when the signal is already aborted', async () => {
    const t = fakeIo();
    const code = await run(['serve', fixture('classes'), '--port', '0', '--web-root', webRoot], t.io, {
      signal: AbortSignal.abort(),
    });
    expect(code).toBe(0);
  });

  it('returns 1 for a missing directory', async () => {
    const t = fakeIo();
    expect(await run(['serve', path.join(scratch, 'nope'), '--port', '0'], t.io)).toBe(1);
    expect(t.err()).toContain('Directory not found');
  });

  it('returns 1 with a clear message when the port is taken', async () => {
    const blocker = http.createServer().listen(0, '127.0.0.1');
    await new Promise((r) => blocker.once('listening', r));
    const port = (blocker.address() as { port: number }).port;
    try {
      const t = fakeIo();
      const code = await run(['serve', fixture('classes'), '--port', String(port), '--web-root', webRoot], t.io, {
        signal: AbortSignal.abort(),
      });
      expect(code).toBe(1);
      expect(t.err()).toContain(`Port ${port} is already in use`);
    } finally {
      blocker.close();
    }
  });
});
