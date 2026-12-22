import { describe, expect, it } from 'vitest';
import type { SymbolInfo } from '../../../features/graph/index.js';
import type { CallGroups, CallRow, CallerRow } from '../graph-view/index.js';
import { FILTER_KEYS, defaultFilters, filterCallers, filterCalls, filterSymbols, setFilter, toggleFilter } from './filters.js';
import type { FilterState } from './filters.js';

const row = (label: string, resolution: CallRow['resolution'], byReference = false): CallRow => ({
  key: `${resolution}:${label}`,
  resolution,
  target: null,
  label,
  count: 1,
  lines: [1],
  kinds: [byReference ? 'callback' : 'call'],
  byReference,
});
const groups: CallGroups = {
  resolved: [row('a', 'resolved'), row('cb', 'resolved', true)],
  unresolved: [row('u', 'unresolved'), row('ucb', 'unresolved', true)],
  external: [row('e', 'external')],
};
const sym = (name: string, kind: SymbolInfo['kind']): SymbolInfo => ({ id: name, name, kind, file: 'f.js', line: 1, endLine: 1 });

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

describe('filters', () => {
  it('shows everything by default and returns equal groups', () => {
    expect(filterCalls(groups, defaultFilters)).toEqual(groups);
  });

  it('hides each kind of noise independently', () => {
    expect(filterCalls(groups, setFilter(defaultFilters, 'hideExternal', true)).external).toEqual([]);
    expect(filterCalls(groups, setFilter(defaultFilters, 'hideUnresolved', true)).unresolved).toEqual([]);
    const noCallbacks = filterCalls(groups, setFilter(defaultFilters, 'hideCallbacks', true));
    expect(noCallbacks.resolved.map((r) => r.label)).toEqual(['a']);
    expect(noCallbacks.unresolved.map((r) => r.label)).toEqual(['u']);
    expect(noCallbacks.external).toHaveLength(1);
  });

  it('hides module symbols from callers and search but nothing else', () => {
    const on = setFilter(defaultFilters, 'hideModules', true);
    const callers: CallerRow[] = [
      { symbol: sym('<module>', 'module'), count: 1, lines: [1], kinds: ['call'] },
      { symbol: sym('f', 'function'), count: 1, lines: [2], kinds: ['call'] },
    ];
    expect(filterCallers(callers, on).map((c) => c.symbol.name)).toEqual(['f']);
    expect(filterSymbols([sym('<module>', 'module'), sym('f', 'function')], on).map((s) => s.name)).toEqual(['f']);
    expect(filterSymbols([sym('<module>', 'module')], defaultFilters)).toHaveLength(1);
  });

  it('does not touch its input', () => {
    const before = JSON.stringify(groups);
    filterCalls(groups, { hideExternal: true, hideUnresolved: true, hideCallbacks: true, hideModules: true });
    expect(JSON.stringify(groups)).toBe(before);
  });

  it('toggles twice back to where it started', () => {
    expect(toggleFilter(toggleFilter(defaultFilters, 'hideExternal'), 'hideExternal')).toEqual(defaultFilters);
  });

  for (const seed of [3, 14, 159, 2653]) {
    it(`is idempotent for any combination (seed ${seed})`, () => {
      const random = rng(seed);
      for (let round = 0; round < 100; round += 1) {
        let state: FilterState = defaultFilters;
        for (const key of FILTER_KEYS) state = setFilter(state, key, random() < 0.5);
        const context = `seed ${seed} round ${round} ${JSON.stringify(state)}`;
        const once = filterCalls(groups, state);
        expect(filterCalls(once, state), context).toEqual(once);
        for (const key of FILTER_KEYS) expect(setFilter(state, key, state[key]), context).toBe(state);
        const syms = [sym('m', 'module'), sym('f', 'function')];
        const filtered = filterSymbols(syms, state);
        expect(filterSymbols(filtered, state), context).toEqual(filtered);
      }
    });
  }
});
