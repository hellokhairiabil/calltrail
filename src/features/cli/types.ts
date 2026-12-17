export interface Writable {
  write(chunk: string): unknown;
}

/** The streams a command writes to, injected so tests need no process globals. */
export interface Io {
  stdout: Writable;
  stderr: Writable;
}

export interface RunOptions {
  /** Aborting it stops a running `serve` cleanly. Without it `serve` runs until the process dies. */
  signal?: AbortSignal;
  /** Where `serve` looks for the built web app when `--web-root` is not given. */
  defaultWebRoot?: string;
  /** Printed by `--version`. Read from package.json when not given. */
  version?: string;
}

export interface ScanOptions {
  dir: string;
  include: string[];
  exclude: string[];
  includeTests: boolean;
}

export type Command =
  | { kind: 'help' }
  | { kind: 'version' }
  | ({ kind: 'analyze'; output: string | undefined } & ScanOptions)
  | ({ kind: 'serve'; port: number; host: string; webRoot: string | undefined } & ScanOptions)
  | { kind: 'usage-error'; message: string };
