import { realpath } from 'node:fs/promises';
import path from 'node:path';

export type SafePathResult =
  | { ok: true; realPath: string }
  | { ok: false; reason: 'forbidden' | 'unreadable' };

/** True when `child` is `parent` itself or lies below it. Both must be absolute and normalized. */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

/**
 * Resolves a graph-supplied relative file against the root and proves the real
 * location (symlinks followed) is still inside the real root.
 *
 * `forbidden` means the path escapes the root, lexically or through a symlink.
 * `unreadable` means it stays inside but cannot be resolved (missing file, ...).
 */
export async function resolveInsideRoot(root: string, file: string): Promise<SafePathResult> {
  if (file === '' || file.includes('\0') || path.isAbsolute(file) || file.includes('\\')) {
    return { ok: false, reason: 'forbidden' };
  }
  let realRoot: string;
  try {
    realRoot = await realpath(root);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  const candidate = path.resolve(realRoot, file);
  if (!isInside(realRoot, candidate)) return { ok: false, reason: 'forbidden' };
  try {
    const realPath = await realpath(candidate);
    return isInside(realRoot, realPath) ? { ok: true, realPath } : { ok: false, reason: 'forbidden' };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}
