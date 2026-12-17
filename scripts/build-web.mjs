#!/usr/bin/env node
// Builds the browser app into dist/public: type-checks and emits JS with tsc, copies the static files,
// lays the emitted modules out so `./app/main.js` resolves, and checks that every relative import exists.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const paths = {
  tsc: join(root, 'node_modules', '.bin', 'tsc'),
  tsconfig: 'tsconfig.web.json',
  emitted: join(root, 'dist', 'web-js'),
  entrySource: join(root, 'src', 'web', 'app', 'main.ts'),
  staticDir: join(root, 'src', 'web', 'static'),
  out: join(root, 'dist', 'public'),
};

export function compile(cwd = root) {
  // On Windows the .bin shim is a .cmd file, which only runs through a shell, so the path needs quoting.
  const windows = process.platform === 'win32';
  const result = spawnSync(windows ? `"${paths.tsc}"` : paths.tsc, ['-p', paths.tsconfig], {
    cwd,
    encoding: 'utf8',
    shell: windows,
  });
  if (result.error) throw new Error(`Could not start tsc: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`tsc failed (exit ${result.status}).\n${result.stdout}${result.stderr}`);
}

export function cleanOutput(out = paths.out) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
}

export function copyStatic(from = paths.staticDir, out = paths.out) {
  if (!existsSync(from)) throw new Error(`Static directory not found: ${from}`);
  cpSync(from, out, { recursive: true });
}

/** tsc emits src/web/** to <emitted>/web/**; the page serves those files from the root, so `./app/main.js` works. */
export function copyScripts(emitted = paths.emitted, out = paths.out) {
  const webDir = join(emitted, 'web');
  if (!existsSync(webDir)) throw new Error(`tsc did not emit ${webDir}.`);
  cpSync(webDir, out, { recursive: true });
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const IMPORT = /(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[\s;}])import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;

/** Returns every relative import in `out` that does not resolve to a file inside `out`. */
export function findBrokenImports(out = paths.out) {
  const broken = [];
  for (const file of walk(out).filter((f) => f.endsWith('.js'))) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMPORT)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (!specifier || !specifier.startsWith('.')) {
        if (specifier) broken.push(`${relative(out, file)}: non-relative import "${specifier}"`);
        continue;
      }
      const target = resolve(dirname(file), specifier);
      const inside = !relative(out, target).startsWith('..');
      if (!inside || !existsSync(target) || !statSync(target).isFile()) broken.push(`${relative(out, file)}: "${specifier}" does not resolve inside dist/public`);
    }
  }
  return broken;
}

export function build() {
  if (!existsSync(paths.entrySource)) throw new Error(`The browser entry point is missing: ${relative(root, paths.entrySource)}. Write it before building the web app.`);
  compile();
  cleanOutput();
  copyStatic();
  copyScripts();
  if (!existsSync(join(paths.out, 'app', 'main.js'))) throw new Error('dist/public/app/main.js was not produced.');
  const broken = findBrokenImports();
  if (broken.length > 0) throw new Error(`Unresolved imports in dist/public:\n  ${broken.join('\n  ')}`);
  console.log(`Built ${relative(root, paths.out)} (${walk(paths.out).length} files).`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    build();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
