import { parseArgs } from 'node:util';
import type { Command } from './types.js';

const DEFAULT_PORT = 4173;
const DEFAULT_HOST = '127.0.0.1';

const SCAN_OPTIONS = {
  include: { type: 'string', multiple: true },
  exclude: { type: 'string', multiple: true },
  'include-tests': { type: 'boolean' },
} as const;

const usageError = (message: string): Command => ({ kind: 'usage-error', message });

function parsePort(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const port = Number(text);
  return port <= 65535 ? port : null;
}

function parseAnalyze(args: string[]): Command {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { ...SCAN_OPTIONS, output: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return { kind: 'help' };
  const [dir, ...extra] = positionals;
  if (dir === undefined) return usageError('analyze needs a directory.');
  if (extra.length > 0) return usageError(`Unexpected argument: ${extra[0]}`);
  return {
    kind: 'analyze',
    dir,
    output: values.output,
    include: values.include ?? [],
    exclude: values.exclude ?? [],
    includeTests: values['include-tests'] ?? false,
  };
}

function parseServe(args: string[]): Command {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ...SCAN_OPTIONS,
      port: { type: 'string' },
      host: { type: 'string' },
      'web-root': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return { kind: 'help' };
  const [dir, ...extra] = positionals;
  if (dir === undefined) return usageError('serve needs a directory.');
  if (extra.length > 0) return usageError(`Unexpected argument: ${extra[0]}`);
  const port = values.port === undefined ? DEFAULT_PORT : parsePort(values.port);
  if (port === null) return usageError(`Invalid port: ${values.port}`);
  return {
    kind: 'serve',
    dir,
    port,
    host: values.host ?? DEFAULT_HOST,
    webRoot: values['web-root'],
    include: values.include ?? [],
    exclude: values.exclude ?? [],
    includeTests: values['include-tests'] ?? false,
  };
}

/** Turns argv (without node and the script) into a command. Never throws. */
export function parseCommand(argv: string[]): Command {
  const [first, ...rest] = argv;
  if (first === undefined) return usageError('Missing command.');
  if (first === '--help' || first === '-h') return { kind: 'help' };
  if (first === '--version') return { kind: 'version' };
  try {
    if (first === 'analyze') return parseAnalyze(rest);
    if (first === 'serve') return parseServe(rest);
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }
  return usageError(`Unknown command: ${first}`);
}
