import { writeFile } from 'node:fs/promises';
import { analyze } from '../analyzer/index.js';
import type { Graph } from '../graph/index.js';
import { checkDirectory } from './project-dir.js';
import type { Io, ScanOptions } from './types.js';

/** One line such as `12 symbols, 30 edges (4 unresolved)`. */
export function summarize(graph: Graph): string {
  const unresolved = graph.edges.filter((e) => e.resolution === 'unresolved').length;
  return `${graph.symbols.length} symbols, ${graph.edges.length} edges (${unresolved} unresolved)`;
}

/** Runs the analyzer with the user's globs. An empty list keeps the analyzer default. */
export function analyzeDirectory(scan: ScanOptions): Graph {
  return analyze(scan.dir, {
    include: scan.include.length > 0 ? scan.include : undefined,
    exclude: scan.exclude.length > 0 ? scan.exclude : undefined,
    includeTests: scan.includeTests,
  });
}

export async function runAnalyze(scan: ScanOptions & { output: string | undefined }, io: Io): Promise<number> {
  const problem = await checkDirectory(scan.dir);
  if (problem) {
    io.stderr.write(`calltrail: ${problem}\n`);
    return 1;
  }
  const graph = analyzeDirectory(scan);
  const json = JSON.stringify(graph, null, 2) + '\n';
  if (scan.output === undefined) {
    io.stdout.write(json);
  } else {
    try {
      await writeFile(scan.output, json);
    } catch (error) {
      io.stderr.write(`calltrail: Cannot write ${scan.output}: ${error instanceof Error ? error.message : error}\n`);
      return 1;
    }
  }
  io.stderr.write(`calltrail: ${summarize(graph)}${scan.output ? `, written to ${scan.output}` : ''}\n`);
  return 0;
}
