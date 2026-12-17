import { describe, expect, it } from 'vitest';
import type { Edge, Graph, SymbolInfo } from '../../../features/graph/index.js';
import { buildGraphView } from './graph-view.js';

const sym = (id: string, kind: SymbolInfo['kind'] = 'function'): SymbolInfo => ({
  id,
  name: id.split('#')[1] ?? id,
  kind,
  file: id.split('#')[0] ?? '',
  line: 1,
  endLine: 2,
});
const call = (from: string, to: string | null, line = 1): Edge => ({
  from,
  to,
  callee: to ?? 'ext',
  kind: 'call',
  resolution: to ? 'resolved' : 'external',
  file: 'f.js',
  line,
});

const graph: Graph = {
  root: '/r',
  symbols: [sym('f.js#<module>', 'module'), sym('f.js#main'), sym('f.js#a'), sym('f.js#b'), sym('f.js#lonely')],
  edges: [call('f.js#main', 'f.js#a', 2), call('f.js#main', 'f.js#b', 3), call('f.js#a', 'f.js#b', 5), call('f.js#a', null, 6)],
};

describe('buildGraphView', () => {
  const view = buildGraphView(graph);

  it('looks symbols up by id', () => {
    expect(view.has('f.js#main')).toBe(true);
    expect(view.has('nope')).toBe(false);
    expect(view.get('f.js#a')?.name).toBe('a');
  });

  it('groups what a symbol calls and returns the same object on repeat', () => {
    const groups = view.calls('f.js#a');
    expect(groups.resolved.map((r) => r.label)).toEqual(['b']);
    expect(groups.external).toHaveLength(1);
    expect(view.calls('f.js#a')).toBe(groups);
  });

  it('returns empty groups for a symbol without edges', () => {
    expect(view.calls('f.js#lonely')).toEqual({ resolved: [], unresolved: [], external: [] });
  });

  it('indexes callers from resolved edges only', () => {
    expect(view.callers('f.js#b').map((r) => r.symbol.name)).toEqual(['a', 'main']);
    expect(view.callers('f.js#main')).toEqual([]);
  });

  it('suggests uncalled symbols that call into the project first, never modules', () => {
    expect(view.entryPoints(1).map((s) => s.name)).toEqual(['main']);
    const filled = view.entryPoints(10).map((s) => s.name);
    expect(filled[0]).toBe('main');
    expect(filled).not.toContain('<module>');
    expect(new Set(filled).size).toBe(filled.length);
  });

  it('copes with an empty graph', () => {
    const empty = buildGraphView({ root: '/r', symbols: [], edges: [] });
    expect(empty.entryPoints(5)).toEqual([]);
    expect(empty.calls('x').resolved).toEqual([]);
  });
});
