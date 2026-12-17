import { fileURLToPath } from 'node:url';
import type { Edge, Graph } from '../graph/index.js';

/** Absolute path of a fixture project under `__fixtures__`. */
export const fixture = (name: string): string =>
  fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url));

/** Resolved targets of a caller as sorted `kind:target` strings. */
export const resolved = (g: Graph, from: string): string[] =>
  g.edges
    .filter((e) => e.from === from && e.resolution === 'resolved')
    .map((e) => `${e.kind}:${e.to}`)
    .sort();

/** Callee text of the calls from `from` that could not be resolved, sorted. */
export const unresolved = (g: Graph, from: string): string[] =>
  g.edges
    .filter((e) => e.from === from && e.resolution === 'unresolved')
    .map((e) => e.callee)
    .sort();

export const external = (g: Graph, from: string): Edge[] =>
  g.edges.filter((e) => e.from === from && e.resolution === 'external');
