import { mkdir, mkdtemp, rm, symlink, writeFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyze } from '../analyzer/index.js';
import { fixture } from '../../test-support/fixture.js';
import type { Graph, SymbolInfo } from '../graph/index.js';
import { createSourceReader } from './index.js';

const SECRET = 'TOP-SECRET-OUTSIDE-THE-ROOT';

describe('source reader on a real graph', () => {
  const graph = analyze(fixture('esm-basic'));
  const reader = createSourceReader(graph);

  it('returns exactly the lines of a function', async () => {
    const result = await reader.read('main.js#run');
    if (!result.ok) throw new Error(result.reason);
    expect(result.response.symbol.id).toBe('main.js#run');
    expect(result.response.code).toBe(
      [
        'export function run(input) {',
        '  const tokens = parseInput(input);',
        '  const out = tokens.map((t) => format(t));',
        '  console.log(out.join(\',\'));',
        '  return out;',
        '}',
      ].join('\n'),
    );
  });

  it('returns the range of an arrow function', async () => {
    const result = await reader.read('main.js#summarize');
    if (!result.ok) throw new Error(result.reason);
    expect(result.response.code).toBe('const summarize = (list) => list.length;');
  });

  it('reports an unknown id as not-found', async () => {
    expect(await reader.read('nope.js#nothing')).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('source reader on a doctored graph', () => {
  let base: string;
  let root: string;

  const symbol = (file: string, line = 1, endLine = 1): SymbolInfo => ({
    id: `${file}#x`,
    name: 'x',
    kind: 'function',
    file,
    line,
    endLine,
  });
  const graphOf = (...symbols: SymbolInfo[]): Graph => ({ root, symbols, edges: [] });
  const readOf = (s: SymbolInfo) => createSourceReader(graphOf(s)).read(s.id);

  beforeAll(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'calltrail-source-'));
    root = path.join(base, 'root');
    await mkdir(path.join(root, 'sub'), { recursive: true });
    await writeFile(path.join(base, 'secret.txt'), SECRET);
    await writeFile(path.join(root, 'a.js'), 'one\ntwo\nthree');
    await writeFile(path.join(root, 'big.js'), 'x'.repeat(5 * 1024 * 1024 + 1));
    await writeFile(path.join(root, 'locked.js'), 'locked');
    await chmod(path.join(root, 'locked.js'), 0o000);
    await symlink(path.join(base, 'secret.txt'), path.join(root, 'link.js'));
    await symlink(base, path.join(root, 'out'));
    await symlink(path.join(root, 'a.js'), path.join(root, 'inside-link.js'));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('clamps a range that runs past the end of the file', async () => {
    const result = await readOf(symbol('a.js', 2, 50));
    expect(result).toMatchObject({ ok: true, response: { code: 'two\nthree' } });
  });

  it('follows a symlink that stays inside the root', async () => {
    const result = await readOf(symbol('inside-link.js', 1, 1));
    expect(result).toMatchObject({ ok: true, response: { code: 'one' } });
  });

  it('refuses a parent-directory path', async () => {
    expect(await readOf(symbol('../../etc/passwd'))).toEqual({ ok: false, reason: 'forbidden' });
    expect(await readOf(symbol('../secret.txt'))).toEqual({ ok: false, reason: 'forbidden' });
  });

  it('refuses a symlink pointing out of the root', async () => {
    expect(await readOf(symbol('link.js'))).toEqual({ ok: false, reason: 'forbidden' });
    expect(await readOf(symbol('out/secret.txt'))).toEqual({ ok: false, reason: 'forbidden' });
  });

  it('reports a missing file as unreadable', async () => {
    expect(await readOf(symbol('missing.js'))).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('reports a directory as unreadable', async () => {
    expect(await readOf(symbol('sub'))).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('refuses files over 5 MB', async () => {
    expect(await readOf(symbol('big.js'))).toEqual({ ok: false, reason: 'unreadable' });
  });

  // Root reads anything, and Windows chmod cannot remove read permission.
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('reports a file without read permission as unreadable', async () => {
    expect(await readOf(symbol('locked.js'))).toEqual({ ok: false, reason: 'unreadable' });
  });

  describe('hostile file strings', () => {
    /** Small seeded PRNG (mulberry32) so a failure can be replayed. */
    const prng = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    it('never returns content from outside the root', async () => {
      const seed = Number(process.env.SEED ?? 20240607);
      const rand = prng(seed);
      const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)]!;
      const parts = [
        '..', '../', '..\\', '%2e%2e', '%2e%2e%2f', '..%2f', '/', '\\', '//', './', 'secret.txt',
        'link.js', 'out', 'out/', 'a.js', 'sub', '\0', 'x'.repeat(5000), path.join(base, 'secret.txt'),
        '/etc/passwd', 'C:\\', '....//', '.', ' ', '%00',
      ];
      for (let i = 0; i < 400; i++) {
        const count = 1 + Math.floor(rand() * 5);
        const file = Array.from({ length: count }, () => pick(parts)).join(rand() < 0.5 ? '/' : '');
        const result = await readOf(symbol(file, 1, 1 + Math.floor(rand() * 3)));
        if (result.ok && result.response.code.includes(SECRET)) {
          throw new Error(`leak with seed ${seed}, file ${JSON.stringify(file)}`);
        }
      }
    });

    it('refuses the known escapes explicitly', async () => {
      const hostile = [path.join(base, 'secret.txt'), '%2e%2e/secret.txt', 'a\0.js', '..\\secret.txt'];
      for (const file of hostile) {
        const result = await readOf(symbol(file));
        expect(result.ok, file).toBe(false);
      }
    });
  });
});
