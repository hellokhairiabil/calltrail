import path from 'node:path';

/** Normalises Windows separators so ids and keys are identical on every platform. */
export const toPosix = (p: string): string => p.split(path.sep).join('/');

/** Path of `file` relative to `root`, with POSIX separators. */
export const relativePosix = (root: string, file: string): string =>
  toPosix(path.relative(root, file));
