import type { Edge, EdgeKind, Resolution, SymbolInfo } from '../../../features/graph/index.js';
import { onOneLine } from './callee-text.js';

/** One line in a "Calls" list: every edge from one symbol to the same target, folded together. */
export interface CallRow {
  /** Stable within one symbol's list; usable as a DOM key. */
  key: string;
  resolution: Resolution;
  /** The symbol this row opens, or null when the target is not in the project. */
  target: SymbolInfo | null;
  /** The tag of a component, else the target's name, or the callee as written when there is no name to show. */
  label: string;
  /** How many call sites were folded into this row. */
  count: number;
  /** Distinct call-site lines (absolute, 1-based), ascending. */
  lines: number[];
  /** Distinct edge kinds, in a fixed order. */
  kinds: EdgeKind[];
  /** True when every edge only passes the function by reference, nothing calls it here. */
  byReference: boolean;
}

export interface CallGroups {
  resolved: CallRow[];
  unresolved: CallRow[];
  external: CallRow[];
}

/** A symbol that uses the current one, with the lines where it does. */
export interface CallerRow {
  symbol: SymbolInfo;
  count: number;
  lines: number[];
  /** Distinct edge kinds, in a fixed order. */
  kinds: EdgeKind[];
}

const KIND_ORDER: EdgeKind[] = ['call', 'new', 'render', 'callback'];

function ascending(a: number, b: number): number {
  return a - b;
}

function byKind(a: EdgeKind, b: EdgeKind): number {
  return KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b);
}

interface Accumulator {
  /** The label has to wait for the last edge: only a row that is nothing but renders shows a tag. */
  row: Omit<CallRow, 'label'>;
  firstLine: number;
  /** The callee as the first edge writes it. */
  callee: string;
}

/**
 * A component goes by its tag, because its target may have a name nobody writes, such as `Panel.render`. An
 * export without a name is called `default`, which says less than the name its caller gave it.
 */
function labelOf({ row, callee }: Accumulator): string {
  if (row.kinds.every((kind) => kind === 'render')) return `<${callee}>`;
  return row.target && row.target.name !== 'default' ? row.target.name : callee;
}

/**
 * Folds the edges leaving one symbol into rows. Duplicate edges to the same target become one row with a
 * count and their call lines. Rows keep the order in which their first call appears in the source.
 */
export function groupEdges(edges: readonly Edge[], lookup: (id: string) => SymbolInfo | undefined): CallGroups {
  const rows = new Map<string, Accumulator>();

  for (const edge of edges) {
    const target = edge.resolution === 'resolved' && edge.to !== null ? (lookup(edge.to) ?? null) : null;
    // A resolved edge to an id we do not know is shown honestly as unresolved.
    const resolution: Resolution = edge.resolution === 'resolved' && target === null ? 'unresolved' : edge.resolution;
    const callee = onOneLine(edge.callee);
    const key = target ? `resolved:${target.id}` : `${resolution}:${callee}`;

    let entry = rows.get(key);
    if (!entry) {
      entry = {
        firstLine: edge.line,
        callee,
        row: {
          key,
          resolution,
          target,
          count: 0,
          lines: [],
          kinds: [],
          byReference: true,
        },
      };
      rows.set(key, entry);
    }
    const { row } = entry;
    row.count += 1;
    if (!row.lines.includes(edge.line)) row.lines.push(edge.line);
    if (!row.kinds.includes(edge.kind)) row.kinds.push(edge.kind);
    if (edge.kind !== 'callback') row.byReference = false;
    entry.firstLine = Math.min(entry.firstLine, edge.line);
  }

  const groups: CallGroups = { resolved: [], unresolved: [], external: [] };
  const ordered = [...rows.values()].sort((a, b) => a.firstLine - b.firstLine);
  for (const entry of ordered) {
    const { row } = entry;
    row.lines.sort(ascending);
    row.kinds.sort(byKind);
    groups[row.resolution].push({ ...row, label: labelOf(entry) });
  }
  return groups;
}

/** Folds the resolved edges that point at one symbol into one row per caller. */
export function groupCallers(edges: readonly Edge[], lookup: (id: string) => SymbolInfo | undefined): CallerRow[] {
  const rows = new Map<string, CallerRow>();
  for (const edge of edges) {
    const symbol = lookup(edge.from);
    if (!symbol) continue;
    let row = rows.get(symbol.id);
    if (!row) {
      row = { symbol, count: 0, lines: [], kinds: [] };
      rows.set(symbol.id, row);
    }
    row.count += 1;
    if (!row.lines.includes(edge.line)) row.lines.push(edge.line);
    if (!row.kinds.includes(edge.kind)) row.kinds.push(edge.kind);
  }
  const result = [...rows.values()];
  for (const row of result) {
    row.lines.sort(ascending);
    row.kinds.sort(byKind);
  }
  return result.sort(
    (a, b) => a.symbol.file.localeCompare(b.symbol.file) || a.symbol.line - b.symbol.line || a.symbol.id.localeCompare(b.symbol.id),
  );
}
