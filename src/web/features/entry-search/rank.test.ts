import { describe, expect, it } from 'vitest';
import type { SymbolInfo } from '../../../features/graph/index.js';
import { createSearchIndex, rank } from './rank.js';

const sym = (name: string, file = 'src/a.js', kind: SymbolInfo['kind'] = 'function'): SymbolInfo => ({
  id: `${file}#${name}`,
  name,
  kind,
  file,
  line: 1,
  endLine: 2,
});
const names = (symbols: SymbolInfo[], query: string, limit = 50): string[] =>
  rank(createSearchIndex(symbols), query, { limit }).map((r) => r.symbol.name);

describe('rank', () => {
  const symbols = [
    sym('parseConfig', 'src/config.js'),
    sym('config', 'src/other.js'),
    sym('reconfigure', 'src/x.js'),
    sym('pCfg', 'src/y.js'),
    sym('render', 'lib/config/render.js'),
    sym('Service.config', 'src/s.js'),
  ];

  it('orders name matches exact, prefix, substring, subsequence, then path matches', () => {
    expect(names(symbols, 'config')).toEqual(['config', 'parseConfig', 'reconfigure', 'Service.config', 'render']);
    expect(names(symbols, 'pcfg')).toEqual(['pCfg', 'parseConfig']);
  });

  it('ignores case in the query and in the symbols', () => {
    expect(names(symbols, 'CONFIG')[0]).toBe('config');
    expect(names(symbols, 'PCFG')[0]).toBe('pCfg');
  });

  it('matches paths in prefix, substring and subsequence order after names', () => {
    const list = [sym('zzz', 'src/deep/util.js'), sym('yyy', 'util/a.js'), sym('xxx', 'u/t/i/l.js')];
    expect(names(list, 'util')).toEqual(['yyy', 'zzz', 'xxx']);
    expect(names(list, 'util.js')[0]).toBe('zzz');
    expect(names(list, 'uil')).toEqual(['zzz', 'yyy', 'xxx']);
  });

  it('keeps input order for equal matches', () => {
    const list = [sym('go', 'a.js'), sym('go', 'b.js'), sym('go', 'c.js')];
    expect(rank(createSearchIndex(list), 'go', { limit: 10 }).map((r) => r.symbol.file)).toEqual(['a.js', 'b.js', 'c.js']);
  });

  it('returns nothing when nothing matches', () => {
    expect(names(symbols, 'qqq')).toEqual([]);
  });

  it('lists the first symbols for an empty query and honours the limit', () => {
    expect(names(symbols, '   ', 2)).toEqual(['parseConfig', 'config']);
  });

  it('leaves out excluded symbols', () => {
    const list = [sym('<module>', 'a.js', 'module'), sym('mod', 'a.js')];
    const result = rank(createSearchIndex(list), 'mod', { limit: 5, exclude: (s) => s.kind === 'module' });
    expect(result.map((r) => r.symbol.name)).toEqual(['mod']);
  });

  it('reports the matched positions in the name', () => {
    const [first] = rank(createSearchIndex(symbols), 'pcfg', { limit: 1 });
    expect(first?.positions).toEqual([0, 1, 2, 3]);
    const [sub] = rank(createSearchIndex([sym('abcdef')]), 'cde', { limit: 1 });
    expect(sub?.positions).toEqual([2, 3, 4]);
  });
});

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('rank properties', () => {
  for (const seed of [2, 4, 8, 16, 32768]) {
    it(`never lists a non-matching symbol and never ranks a worse tier first (seed ${seed})`, () => {
      const random = rng(seed);
      const letters = 'abcXYZ_.$';
      const word = (n: number): string => Array.from({ length: n }, () => letters[Math.floor(random() * letters.length)]).join('');
      const list = Array.from({ length: 60 }, () => sym(word(1 + Math.floor(random() * 8)), `${word(2)}/${word(4)}.js`));
      const index = createSearchIndex(list);
      for (let round = 0; round < 80; round += 1) {
        const query = word(1 + Math.floor(random() * 3));
        const results = rank(index, query, { limit: 100 });
        const context = `seed ${seed} round ${round} query ${JSON.stringify(query)}`;
        const q = query.toLowerCase();
        const isSub = (text: string): boolean => {
          let at = 0;
          for (const c of q) {
            at = text.indexOf(c, at);
            if (at === -1) return false;
            at += 1;
          }
          return true;
        };
        for (const r of results) {
          const ok = isSub(r.symbol.name.toLowerCase()) || isSub(r.symbol.file.toLowerCase());
          expect(ok, context).toBe(true);
        }
        const expected = list.filter((s) => isSub(s.name.toLowerCase()) || isSub(s.file.toLowerCase())).length;
        expect(results.length, context).toBe(expected);
        expect(rank(index, query, { limit: 100 }).map((r) => r.symbol.id), context).toEqual(results.map((r) => r.symbol.id));
        const first = results[0];
        if (first && first.tier.startsWith('path')) {
          for (const r of results) expect(r.tier.startsWith('path'), context).toBe(true);
        }
      }
    });
  }
});

describe('rank positions', () => {
  const positionsOf = (name: string, query: string): number[] => {
    const [result] = rank(createSearchIndex([sym(name)]), query, { limit: 5 });
    return result?.positions ?? [];
  };

  it('reports UTF-16 indexes of the original name when it holds an emoji', () => {
    expect(positionsOf('\u{1F600}fn', 'fn')).toEqual([2, 3]);
    expect(positionsOf('a\u{1F600}b', 'ab')).toEqual([0, 3]);
  });

  it('maps positions back when lowercasing changes the length', () => {
    const name = '\u0130x';
    expect(name.toLowerCase().length).toBeGreaterThan(name.length);
    expect(positionsOf(name, 'x')).toEqual([1]);
    for (const query of ['i', 'x', 'ix', '\u0130']) {
      for (const at of positionsOf(name, query)) expect(at).toBeLessThan(name.length);
    }
  });
});

