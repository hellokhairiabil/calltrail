import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { Project, ts } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import { resolveByNearestConfig } from './module-resolution.js';
import { toPosix } from './paths.js';

export interface LoadOptions {
  /** Globs relative to the root. Defaults to every JavaScript and TypeScript file. */
  include?: string[];
  /** Globs relative to the root. Defaults to node_modules, dist, build, coverage, *.min.js and test files. */
  exclude?: string[];
  /** Keep test files (test/, tests/, __tests__/, *.test.*, *.spec.*) when excluding by default. */
  includeTests?: boolean;
}

export interface LoadedProject {
  /** Absolute, POSIX-style path of the analysed directory. */
  root: string;
  /** Source files inside the root, sorted by path. */
  files: SourceFile[];
}

const EXTENSIONS = '{js,jsx,mjs,cjs,ts,tsx,mts,cts}';
const DEFAULT_INCLUDE = [`**/*.${EXTENSIONS}`];
const DEFAULT_EXCLUDE = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/coverage/**',
  '**/*.min.js',
];

/** Test files are mostly harness calls (`it`, `describe`, `request`) that bury the code under test. */
const TEST_EXCLUDE = [
  '**/test/**',
  '**/tests/**',
  '**/__tests__/**',
  `**/*.test.${EXTENSIONS}`,
  `**/*.spec.${EXTENSIONS}`,
];

const defaultExclude = (includeTests: boolean | undefined): string[] =>
  includeTests ? DEFAULT_EXCLUDE : [...DEFAULT_EXCLUDE, ...TEST_EXCLUDE];

/** A symlink inside the folder may point anywhere, so judge a file by where it really is. */
function staysInside(file: string, realRoot: string): boolean {
  try {
    return toPosix(realpathSync(file)).startsWith(`${realRoot}/`);
  } catch {
    return false;
  }
}

/** The TypeScript files that `file` may have been compiled from: `a.ts` and `a.tsx` for `a.js`. */
function possibleSources(file: string): string[] {
  const [, base, module] = /^(.*)\.([cm]?)jsx?$/.exec(file) ?? [];
  if (base === undefined) return [];
  return module ? [`${base}.${module}ts`] : [`${base}.ts`, `${base}.tsx`];
}

/** Drops JavaScript that sits next to its TypeScript source, as the compiler does, or every function would be there twice. */
function dropCompiledCopies(project: Project): void {
  for (const sf of project.getSourceFiles()) {
    if (possibleSources(sf.getFilePath()).some((source) => project.getSourceFile(source))) project.removeSourceFile(sf);
  }
}

/** Every `node_modules/@types` that applies to the files: next to them or in any folder above. */
function typeRootsOf(files: SourceFile[]): string[] {
  const folders = new Set<string>();
  for (const sf of files) {
    for (let folder: string = sf.getDirectoryPath(); !folders.has(folder); folder = path.dirname(folder)) folders.add(folder);
  }
  return [...folders].map((folder) => path.join(folder, 'node_modules', '@types')).filter((folder) => existsSync(folder));
}

export function loadProject(rootDir: string, options: LoadOptions = {}): LoadedProject {
  const root = toPosix(path.resolve(rootDir));

  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    resolutionHost: resolveByNearestConfig,
    compilerOptions: {
      allowJs: true,
      checkJs: false,
      noEmit: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.Preserve,
    },
  });

  project.addSourceFilesAtPaths([
    ...(options.include ?? DEFAULT_INCLUDE).map((glob) => `${root}/${glob}`),
    ...(options.exclude ?? defaultExclude(options.includeTests)).map((glob) => `!${root}/${glob}`),
  ]);

  dropCompiledCopies(project);

  const realRoot = toPosix(realpathSync(root));
  const files = project
    .getSourceFiles()
    .filter((sf) => !sf.isDeclarationFile() && toPosix(sf.getFilePath()).startsWith(`${root}/`) && staysInside(sf.getFilePath(), realRoot))
    .sort((a, b) => a.getFilePath().localeCompare(b.getFilePath()));

  // Global types, such as those of Node, are imported by nobody, so they have to be asked for.
  project.compilerOptions.set({ types: ['*'], typeRoots: typeRootsOf(files) });

  return { root, files };
}
