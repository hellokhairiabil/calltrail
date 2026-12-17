import path from 'node:path';
import { Project, ts } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import { toPosix } from './paths.js';

export interface LoadOptions {
  /** Globs relative to the root. Defaults to every JavaScript file. */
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

const DEFAULT_INCLUDE = ['**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'];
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
  '**/*.test.{js,jsx,mjs,cjs}',
  '**/*.spec.{js,jsx,mjs,cjs}',
];

const defaultExclude = (includeTests: boolean | undefined): string[] =>
  includeTests ? DEFAULT_EXCLUDE : [...DEFAULT_EXCLUDE, ...TEST_EXCLUDE];

export function loadProject(rootDir: string, options: LoadOptions = {}): LoadedProject {
  const root = toPosix(path.resolve(rootDir));

  const project = new Project({
    skipAddingFilesFromTsConfig: true,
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

  const files = project
    .getSourceFiles()
    .filter((sf) => !sf.isDeclarationFile() && toPosix(sf.getFilePath()).startsWith(`${root}/`))
    .sort((a, b) => a.getFilePath().localeCompare(b.getFilePath()));

  return { root, files };
}
