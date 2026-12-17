import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server/index.js';
import { analyzeDirectory, summarize } from './analyze-command.js';
import { checkDirectory } from './project-dir.js';
import type { Io, ScanOptions } from './types.js';

/**
 * Default location of the built web app.
 *
 * This file compiles to `<package>/dist/features/cli/serve-command.js`, and the
 * web build writes to `<package>/dist/public`, so the app is two directories up
 * from here: `dist/features/cli` -> `../../public`. It is derived from the file
 * location, not the working directory, so it works from any cwd and when the
 * package is installed globally.
 */
export const DEFAULT_WEB_ROOT = fileURLToPath(new URL('../../public', import.meta.url));

export interface ServeCommand extends ScanOptions {
  port: number;
  host: string;
  webRoot: string | undefined;
}

async function hasIndex(webRoot: string): Promise<boolean> {
  try {
    return (await stat(path.join(webRoot, 'index.html'))).isFile();
  } catch {
    return false;
  }
}

function waitForAbort(signal: AbortSignal | undefined): Promise<void> {
  if (signal === undefined) return new Promise(() => undefined);
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
}

export async function runServe(
  command: ServeCommand,
  io: Io,
  options: { signal?: AbortSignal; defaultWebRoot?: string },
): Promise<number> {
  const problem = await checkDirectory(command.dir);
  if (problem) {
    io.stderr.write(`calltrail: ${problem}\n`);
    return 1;
  }
  const webRoot = path.resolve(command.webRoot ?? options.defaultWebRoot ?? DEFAULT_WEB_ROOT);
  if (!(await hasIndex(webRoot))) {
    io.stderr.write(`calltrail: The web app is not built (no index.html in ${webRoot}). Run "npm run build" or pass --web-root.\n`);
    return 1;
  }
  const graph = analyzeDirectory(command);
  io.stderr.write(`calltrail: ${summarize(graph)}\n`);
  let server;
  try {
    server = await startServer({ graph, webRoot, port: command.port, host: command.host });
  } catch (error) {
    io.stderr.write(`calltrail: ${error instanceof Error ? error.message : error}\n`);
    return 1;
  }
  io.stdout.write(`${server.url}\n`);
  io.stderr.write('calltrail: press Ctrl+C to stop.\n');
  await waitForAbort(options.signal);
  await server.close();
  io.stderr.write('calltrail: stopped.\n');
  return 0;
}
