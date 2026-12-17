import type { Edge, Graph, SymbolInfo } from '../../../features/graph/index.js';
import { groupCallers, groupEdges } from './call-groups.js';
import type { CallGroups, CallerRow } from './call-groups.js';

/** Read model of a `Graph`, built once. All lookups are map reads. */
export interface GraphView {
  readonly symbols: readonly SymbolInfo[];
  get(id: string): SymbolInfo | undefined;
  has(id: string): boolean;
  /** What the symbol calls, grouped by how well the target is known. */
  calls(id: string): CallGroups;
  /** Symbols with a resolved edge to this one, sorted by file and line. */
  callers(id: string): CallerRow[];
  /** Good places to start reading: symbols nothing calls that call into the project. */
  entryPoints(limit: number): SymbolInfo[];
}

const EMPTY_GROUPS: CallGroups = { resolved: [], unresolved: [], external: [] };

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function buildGraphView(graph: Graph): GraphView {
  const byId = new Map<string, SymbolInfo>();
  for (const symbol of graph.symbols) byId.set(symbol.id, symbol);

  const edgesFrom = new Map<string, Edge[]>();
  const edgesTo = new Map<string, Edge[]>();
  for (const edge of graph.edges) {
    pushTo(edgesFrom, edge.from, edge);
    if (edge.resolution === 'resolved' && edge.to !== null) pushTo(edgesTo, edge.to, edge);
  }

  const get = (id: string): SymbolInfo | undefined => byId.get(id);
  const callsCache = new Map<string, CallGroups>();
  const callersCache = new Map<string, CallerRow[]>();

  return {
    symbols: graph.symbols,
    get,
    has: (id) => byId.has(id),
    calls(id) {
      let groups = callsCache.get(id);
      if (!groups) {
        const edges = edgesFrom.get(id);
        groups = edges ? groupEdges(edges, get) : EMPTY_GROUPS;
        callsCache.set(id, groups);
      }
      return groups;
    },
    callers(id) {
      let rows = callersCache.get(id);
      if (!rows) {
        rows = groupCallers(edgesTo.get(id) ?? [], get);
        callersCache.set(id, rows);
      }
      return rows;
    },
    entryPoints(limit) {
      const candidates = graph.symbols.filter((symbol) => symbol.kind !== 'module');
      const outgoing = (symbol: SymbolInfo): number => {
        const targets = new Set<string>();
        for (const edge of edgesFrom.get(symbol.id) ?? []) {
          if (edge.resolution === 'resolved' && edge.to !== null && edge.to !== symbol.id) targets.add(edge.to);
        }
        return targets.size;
      };
      const notCalled = (symbol: SymbolInfo): boolean =>
        (edgesTo.get(symbol.id) ?? []).every((edge) => edge.from === symbol.id);

      const roots = candidates
        .filter((symbol) => notCalled(symbol) && outgoing(symbol) > 0)
        .sort((a, b) => outgoing(b) - outgoing(a) || a.file.localeCompare(b.file) || a.line - b.line);
      if (roots.length >= limit) return roots.slice(0, limit);
      const rest = candidates.filter((symbol) => !roots.includes(symbol));
      return [...roots, ...rest].slice(0, limit);
    },
  };
}
