import { readFile, stat } from 'node:fs/promises';
import type { Graph, SymbolInfo } from '../graph/index.js';
import { resolveInsideRoot } from './safe-path.js';
import { sliceLines } from './slice-lines.js';
import type { SourceReadResult, SourceReader } from './types.js';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Reads a file as UTF-8 unless it is too big or cannot be read. */
async function readSmallFile(realPath: string): Promise<string | null> {
  try {
    const info = await stat(realPath);
    if (!info.isFile() || info.size > MAX_FILE_BYTES) return null;
    return await readFile(realPath, 'utf8');
  } catch {
    return null;
  }
}

async function readSymbol(root: string, symbol: SymbolInfo): Promise<SourceReadResult> {
  const safe = await resolveInsideRoot(root, symbol.file);
  if (!safe.ok) return { ok: false, reason: safe.reason };
  const text = await readSmallFile(safe.realPath);
  if (text === null) return { ok: false, reason: 'unreadable' };
  const code = sliceLines(text, symbol.line, symbol.endLine);
  return { ok: true, response: { symbol, code } };
}

/**
 * Creates a reader bound to one graph. The file path comes only from the graph,
 * so a caller can pick a symbol id but never a path.
 */
export function createSourceReader(graph: Graph): SourceReader {
  const byId = new Map(graph.symbols.map((s) => [s.id, s] as const));
  return {
    async read(id) {
      const symbol = byId.get(id);
      if (!symbol) return { ok: false, reason: 'not-found' };
      return readSymbol(graph.root, symbol);
    },
  };
}
