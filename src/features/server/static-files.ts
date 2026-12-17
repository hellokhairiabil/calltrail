import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

function decodePath(rawPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  return decoded.includes('\0') || decoded.includes('\\') ? null : decoded;
}

export interface StaticFile {
  realPath: string;
  size: number;
}

/**
 * Maps a raw request path to a regular file under `webRoot`, or null.
 * `/` means index.html. The decoded path is resolved lexically and again
 * through realpath, so neither `..` nor a symlink can leave the root.
 */
export async function findStaticFile(webRoot: string, rawPath: string): Promise<StaticFile | null> {
  const decoded = decodePath(rawPath);
  if (decoded === null) return null;
  try {
    const realRoot = await realpath(webRoot);
    const relative = decoded === '/' ? 'index.html' : '.' + decoded;
    const candidate = path.resolve(realRoot, relative);
    if (!isInside(realRoot, candidate)) return null;
    const realPath = await realpath(candidate);
    if (!isInside(realRoot, realPath)) return null;
    const info = await stat(realPath);
    return info.isFile() ? { realPath, size: info.size } : null;
  } catch {
    return null;
  }
}
