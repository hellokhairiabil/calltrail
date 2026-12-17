import { readFile } from 'node:fs/promises';

/** Reads the version from package.json, three levels above `<package>/{src,dist}/features/cli`. */
export async function readVersion(): Promise<string> {
  const file = new URL('../../../package.json', import.meta.url);
  const pkg = JSON.parse(await readFile(file, 'utf8')) as { version: string };
  return pkg.version;
}
