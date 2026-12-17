import { runAnalyze } from './analyze-command.js';
import { parseCommand } from './parse-args.js';
import { runServe } from './serve-command.js';
import type { Io, RunOptions } from './types.js';
import { USAGE } from './usage.js';
import { readVersion } from './version.js';

/** Runs one calltrail invocation and returns the process exit code (0 ok, 1 failure, 2 bad usage). */
export async function run(argv: string[], io: Io, options: RunOptions = {}): Promise<number> {
  const command = parseCommand(argv);
  switch (command.kind) {
    case 'help':
      io.stdout.write(USAGE);
      return 0;
    case 'version':
      io.stdout.write(`${options.version ?? (await readVersion())}\n`);
      return 0;
    case 'usage-error':
      io.stderr.write(`calltrail: ${command.message}\n\n${USAGE}`);
      return 2;
    case 'analyze':
      return runAnalyze(command, io);
    case 'serve':
      return runServe(command, io, options);
  }
}
