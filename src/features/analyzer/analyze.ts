import type { Graph } from '../graph/index.js';
import { collectEdges } from './call-edges.js';
import { createResolver } from './call-resolution.js';
import { loadProject } from './project.js';
import type { LoadOptions } from './project.js';
import { indexSymbols } from './symbol-index.js';

export type AnalyzeOptions = LoadOptions;

/** Reads a JavaScript project and returns its symbols and the calls between them. */
export function analyze(rootDir: string, options: AnalyzeOptions = {}): Graph {
  const { root, files } = loadProject(rootDir, options);
  const index = indexSymbols(files, root);
  const edges = collectEdges(files, index, createResolver(files, index, root), root);

  // Stable output so the graph can be diffed and snapshot-tested.
  const symbols = [...index.symbols].sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.id.localeCompare(b.id),
  );
  edges.sort(
    (a, b) =>
      a.from.localeCompare(b.from) ||
      a.line - b.line ||
      (a.to ?? '').localeCompare(b.to ?? '') ||
      a.kind.localeCompare(b.kind),
  );

  return { root, symbols, edges };
}
