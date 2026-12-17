#!/usr/bin/env node
import { run } from './features/cli/index.js';

const shutdown = new AbortController();
process.once('SIGINT', () => shutdown.abort());
process.once('SIGTERM', () => shutdown.abort());

// `serve` keeps the event loop alive through its open server; everything else ends on its own.
run(process.argv.slice(2), process, { signal: shutdown.signal }).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`calltrail: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  },
);
