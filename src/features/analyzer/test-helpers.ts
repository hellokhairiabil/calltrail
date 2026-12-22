import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Edge, Graph } from '../graph/index.js';
import { analyze } from './analyze.js';
import type { AnalyzeOptions } from './analyze.js';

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

/**
 * Analyses a throwaway project written as file name to source text, so a test shows its whole program.
 * `folder` analyses only that part of it.
 */
export function analyzeFiles(files: Record<string, string>, options?: AnalyzeOptions, folder = '.'): Graph {
  const dir = mkdtempSync(path.join(tmpdir(), 'calltrail-inline-'));
  try {
    for (const [file, text] of Object.entries(files)) {
      const target = path.join(dir, file);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, text);
    }
    return analyze(path.join(dir, folder), options);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Everything `from` calls, as sorted `callee -> target` strings, or how the call failed to resolve. */
export const outcomes = (g: Graph, from: string): string[] =>
  g.edges
    .filter((e) => e.from === from)
    .map((e) => `${e.callee} -> ${e.to ?? e.resolution}`)
    .sort();
