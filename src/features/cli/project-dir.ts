import { stat } from 'node:fs/promises';

/** Null when `dir` is a directory, otherwise the message to show the user. */
export async function checkDirectory(dir: string): Promise<string | null> {
  try {
    const info = await stat(dir);
    return info.isDirectory() ? null : `Not a directory: ${dir}`;
  } catch {
    return `Directory not found: ${dir}`;
  }
}
