import { describe, expect, it } from 'vitest';
import type { Edge, SymbolInfo } from '../../../features/graph/index.js';
import { groupCallers, groupEdges } from './call-groups.js';

const sym = (name: string, file = 'a.js', line = 1): SymbolInfo => ({
  id: `${file}#${name}`,
  name,
  kind: 'function',
  file,
  line,
  endLine: line + 3,
});
const table = new Map(
  [sym('main'), sym('helper', 'b.js'), sym('other', 'c.js', 9), sym('Panel.render', 'd.js'), sym('default', 'e.js'), sym('default.save', 'f.js')].map((s) => [s.id, s]),
);
const lookup = (id: string) => table.get(id);
const edge = (over: Partial<Edge>): Edge => ({
  from: 'a.js#main',
  to: null,
  callee: 'x',
  kind: 'call',
  resolution: 'unresolved',
  file: 'a.js',
  line: 1,
  ...over,
});

describe('groupEdges', () => {
  it('folds duplicate edges to the same target into one row with count and lines', () => {
    const groups = groupEdges(
      [
        edge({ to: 'b.js#helper', resolution: 'resolved', line: 7 }),
        edge({ to: 'b.js#helper', resolution: 'resolved', line: 3 }),
        edge({ to: 'b.js#helper', resolution: 'resolved', line: 7 }),
      ],
      lookup,
    );
    expect(groups.resolved).toHaveLength(1);
    expect(groups.resolved[0]).toMatchObject({ count: 3, lines: [3, 7], label: 'helper', byReference: false });
  });

  it('keeps rows in order of their first call and splits groups by resolution', () => {
    const groups = groupEdges(
      [
        edge({ callee: 'JSON.parse', resolution: 'external', line: 5 }),
        edge({ to: 'c.js#other', resolution: 'resolved', line: 2 }),
        edge({ callee: 'dyn()', resolution: 'unresolved', line: 4 }),
        edge({ to: 'b.js#helper', resolution: 'resolved', line: 1 }),
      ],
      lookup,
    );
    expect(groups.resolved.map((r) => r.label)).toEqual(['helper', 'other']);
    expect(groups.unresolved.map((r) => r.label)).toEqual(['dyn()']);
    expect(groups.external.map((r) => r.label)).toEqual(['JSON.parse']);
    expect(groups.external[0]?.target).toBeNull();
  });

  it('marks a row as by reference only when every edge is a callback', () => {
    const only = groupEdges([edge({ to: 'b.js#helper', resolution: 'resolved', kind: 'callback' })], lookup);
    expect(only.resolved[0]?.byReference).toBe(true);
    const mixed = groupEdges(
      [
        edge({ to: 'b.js#helper', resolution: 'resolved', kind: 'callback', line: 2 }),
        edge({ to: 'b.js#helper', resolution: 'resolved', kind: 'call', line: 3 }),
      ],
      lookup,
    );
    expect(mixed.resolved[0]).toMatchObject({ byReference: false, kinds: ['call', 'callback'] });
  });

  it('lists the kinds of a row in a fixed order, not in the order of the source', () => {
    const groups = groupEdges([edge({ kind: 'callback' }), edge({ kind: 'render' }), edge({ kind: 'new' }), edge({ kind: 'call' })], lookup);
    expect(groups.unresolved[0]?.kinds).toEqual(['call', 'new', 'render', 'callback']);
  });

  it('does not merge unresolved callees that are written differently', () => {
    const groups = groupEdges([edge({ callee: 'a()' }), edge({ callee: 'b()' }), edge({ callee: 'a()', line: 2 })], lookup);
    expect(groups.unresolved.map((r) => [r.label, r.count])).toEqual([
      ['a()', 2],
      ['b()', 1],
    ]);
  });

  it('merges callees that differ only in how the source lays them out', () => {
    const groups = groupEdges(
      [
        edge({ callee: 'db\n    .select()\n    .from', resolution: 'external', line: 2 }),
        edge({ callee: 'db.select().from', resolution: 'external', line: 9 }),
        edge({ callee: 'db\n      .select()\n      .from', resolution: 'external', line: 20 }),
      ],
      lookup,
    );
    expect(groups.external.map((r) => [r.label, r.lines])).toEqual([['db.select().from', [2, 9, 20]]]);
  });

  it('shows a component as the tag its author wrote, wherever it leads', () => {
    const groups = groupEdges(
      [
        edge({ kind: 'render', callee: 'Panel', to: 'd.js#Panel.render', resolution: 'resolved' }),
        edge({ kind: 'render', callee: 'props.icon', resolution: 'unresolved' }),
        edge({ kind: 'render', callee: 'Dialog.Title', resolution: 'external' }),
      ],
      lookup,
    );
    expect(groups.resolved.map((r) => r.label)).toEqual(['<Panel>']);
    expect(groups.unresolved.map((r) => r.label)).toEqual(['<props.icon>']);
    expect(groups.external.map((r) => r.label)).toEqual(['<Dialog.Title>']);
  });

  it('takes the tag from the first use of a component that goes by several names', () => {
    const groups = groupEdges(
      [
        edge({ kind: 'render', callee: 'Card', to: 'b.js#helper', resolution: 'resolved', line: 4 }),
        edge({ kind: 'render', callee: 'Fancy', to: 'b.js#helper', resolution: 'resolved', line: 5 }),
      ],
      lookup,
    );
    expect(groups.resolved.map((r) => [r.label, r.count])).toEqual([['<Card>', 2]]);
  });

  it('keeps the name of the target for a component that is also passed on or called', () => {
    const groups = groupEdges(
      [
        edge({ kind: 'render', callee: 'Card', to: 'b.js#helper', resolution: 'resolved', line: 4 }),
        edge({ kind: 'callback', callee: 'Card', to: 'b.js#helper', resolution: 'resolved', line: 5 }),
      ],
      lookup,
    );
    expect(groups.resolved.map((r) => r.label)).toEqual(['helper']);
  });

  it('shows a nameless default export by the name its caller gave it', () => {
    const groups = groupEdges(
      [
        edge({ callee: 'loadPage', to: 'e.js#default', resolution: 'resolved' }),
        edge({ callee: 'api.save', to: 'f.js#default.save', resolution: 'resolved' }),
      ],
      lookup,
    );
    expect(groups.resolved.map((r) => r.label)).toEqual(['loadPage', 'default.save']);
  });

  it('shows a resolved edge to an unknown symbol as unresolved instead of dropping it', () => {
    const groups = groupEdges([edge({ to: 'gone.js#x', resolution: 'resolved', callee: 'x' })], lookup);
    expect(groups.resolved).toEqual([]);
    expect(groups.unresolved[0]).toMatchObject({ label: 'x', target: null });
  });
});

describe('groupCallers', () => {
  it('folds edges per caller and sorts by file then line', () => {
    const rows = groupCallers(
      [
        edge({ from: 'c.js#other', to: 'a.js#main', resolution: 'resolved', line: 12 }),
        edge({ from: 'a.js#main', to: 'a.js#main', resolution: 'resolved', line: 2 }),
        edge({ from: 'c.js#other', to: 'a.js#main', resolution: 'resolved', line: 10 }),
        edge({ from: 'missing#x', to: 'a.js#main', resolution: 'resolved' }),
      ],
      lookup,
    );
    expect(rows.map((r) => [r.symbol.id, r.count, r.lines])).toEqual([
      ['a.js#main', 1, [2]],
      ['c.js#other', 2, [10, 12]],
    ]);
  });

  it('says in which ways each caller uses the symbol', () => {
    const rows = groupCallers(
      [
        edge({ from: 'b.js#helper', to: 'a.js#main', resolution: 'resolved', kind: 'callback', line: 2 }),
        edge({ from: 'b.js#helper', to: 'a.js#main', resolution: 'resolved', kind: 'render', line: 3 }),
        edge({ from: 'b.js#helper', to: 'a.js#main', resolution: 'resolved', kind: 'render', line: 4 }),
        edge({ from: 'c.js#other', to: 'a.js#main', resolution: 'resolved', kind: 'call', line: 10 }),
      ],
      lookup,
    );
    expect(rows.map((r) => r.kinds)).toEqual([['render', 'callback'], ['call']]);
  });
});
