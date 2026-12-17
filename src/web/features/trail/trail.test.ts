import { describe, expect, it } from 'vitest';
import {
  clampSelection,
  closeFrom,
  closeLast,
  emptyTrail,
  focusPanel,
  moveSelection,
  openCallee,
  openCaller,
  prune,
  resetTo,
  select,
  sharedPrefix,
  trailFromIds,
} from './trail.js';
import type { TrailState } from './trail.js';

describe('trail transitions', () => {
  it('resets to a single panel', () => {
    const state = resetTo(trailFromIds(['a', 'b', 'c']), 'x');
    expect(state).toEqual({ ids: ['x'], focus: 0, selection: -1 });
  });

  it('opens a callee to the right and discards what was further right', () => {
    const state = openCallee(trailFromIds(['a', 'b', 'c']), 0, 'z');
    expect(state.ids).toEqual(['a', 'z']);
    expect(state.focus).toBe(1);
  });

  it('opens from the last panel by appending', () => {
    expect(openCallee(trailFromIds(['a', 'b']), 1, 'c').ids).toEqual(['a', 'b', 'c']);
  });

  it('is harmless to open the same callee twice and keeps the deeper panels', () => {
    const start = trailFromIds(['a', 'b', 'c']);
    const once = openCallee(start, 0, 'b');
    expect(once.ids).toEqual(['a', 'b', 'c']);
    expect(once.focus).toBe(1);
    expect(openCallee(once, 0, 'b')).toBe(once);
  });

  it('never stacks a recursive call on top of itself', () => {
    const start = trailFromIds(['a']);
    expect(openCallee(start, 0, 'a')).toBe(start);
  });

  it('allows the same symbol twice when they are not neighbours', () => {
    expect(openCallee(trailFromIds(['a', 'b']), 1, 'a').ids).toEqual(['a', 'b', 'a']);
  });

  it('walks up to a caller as [caller, current]', () => {
    const state = openCaller(trailFromIds(['x', 'y', 'cur']), 2, 'caller');
    expect(state.ids).toEqual(['caller', 'cur']);
    expect(state.focus).toBe(0);
    expect(openCaller(state, 1, 'caller')).toEqual({ ...state });
  });

  it('closes the last panel and everything right of a panel', () => {
    expect(closeLast(trailFromIds(['a', 'b'])).ids).toEqual(['a']);
    expect(closeFrom(trailFromIds(['a', 'b', 'c']), 1).ids).toEqual(['a']);
    expect(closeLast(trailFromIds(['a']))).toBe(emptyTrail);
    expect(closeLast(emptyTrail)).toBe(emptyTrail);
  });

  it('prunes unknown ids and collapses the neighbours that become equal', () => {
    const state = prune(trailFromIds(['a', 'gone', 'a', 'b']), (id) => id !== 'gone');
    expect(state.ids).toEqual(['a', 'b']);
    expect(state.focus).toBe(1);
    const same = trailFromIds(['a']);
    expect(prune(same, () => true)).toBe(same);
    expect(prune(same, () => false)).toBe(emptyTrail);
  });

  it('clamps and moves the selection without wrapping', () => {
    let state = trailFromIds(['a']);
    state = moveSelection(state, 1, 3);
    expect(state.selection).toBe(0);
    state = moveSelection(moveSelection(moveSelection(state, 1, 3), 1, 3), 1, 3);
    expect(state.selection).toBe(2);
    expect(moveSelection(state, -1, 3).selection).toBe(1);
    expect(select(state, 99, 3).selection).toBe(2);
    expect(select(state, 1, 0).selection).toBe(-1);
    expect(clampSelection(state, 2).selection).toBe(1);
    expect(clampSelection(trailFromIds(['a']), 2).selection).toBe(-1);
  });

  it('resets the selection when focus moves to another panel', () => {
    const state = select(trailFromIds(['a', 'b']), 1, 4);
    expect(focusPanel(state, 0).selection).toBe(-1);
    expect(focusPanel(state, 1)).toBe(state);
    expect(focusPanel(state, 7)).toBe(state);
  });

  it('measures the shared prefix of two trails', () => {
    expect(sharedPrefix(['a', 'b', 'c'], ['a', 'b', 'd'])).toBe(2);
    expect(sharedPrefix([], ['a'])).toBe(0);
    expect(sharedPrefix(['a'], ['a'])).toBe(1);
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

function check(state: TrailState, context: string): void {
  const { ids, focus, selection } = state;
  for (let i = 1; i < ids.length; i += 1) expect(ids[i], context).not.toBe(ids[i - 1]);
  if (ids.length === 0) expect(focus, context).toBe(-1);
  else {
    expect(focus, context).toBeGreaterThanOrEqual(0);
    expect(focus, context).toBeLessThan(ids.length);
  }
  expect(selection, context).toBeGreaterThanOrEqual(-1);
  expect(Number.isInteger(selection), context).toBe(true);
}

describe('trail invariants under random transitions', () => {
  for (const seed of [1, 2, 3, 42, 2024, 99991]) {
    it(`keeps every invariant (seed ${seed})`, () => {
      const random = rng(seed);
      const pick = (n: number): number => Math.floor(random() * n);
      const ids = ['a', 'b', 'c', 'd'];
      let state = emptyTrail;
      const log: string[] = [];
      for (let step = 0; step < 400; step += 1) {
        const id = ids[pick(ids.length)] ?? 'a';
        const index = pick(6) - 1;
        const rows = pick(5);
        const op = pick(10);
        log.push(`${op}:${id}:${index}:${rows}`);
        const context = `seed ${seed} step ${step} log ${log.slice(-6).join(' ')}`;
        if (op === 0) state = resetTo(state, id);
        else if (op === 1) state = openCallee(state, index, id);
        else if (op === 2) state = openCaller(state, index, id);
        else if (op === 3) state = closeFrom(state, index);
        else if (op === 4) state = closeLast(state);
        else if (op === 5) state = focusPanel(state, index);
        else if (op === 6) state = moveSelection(state, pick(2) === 0 ? -1 : 1, rows);
        else if (op === 7) state = select(state, index, rows);
        else if (op === 8) state = prune(state, (candidate) => candidate !== id);
        else state = clampSelection(state, rows);
        check(state, context);
        if (op === 6 || op === 7) {
          if (state.focus >= 0) expect(state.selection, context).toBeLessThan(Math.max(rows, 1));
        }
      }
    });
  }
});
