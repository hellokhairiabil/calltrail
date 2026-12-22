import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

const config = (compilerOptions: object, rest: object = {}): string => JSON.stringify({ compilerOptions, ...rest });
const ALIAS = { paths: { '@/*': ['./src/*'] } };
const LIB = 'export function f() {}';
const USE = "import { f } from '@/lib';\nexport function user() { f(); }";

describe('import aliases', () => {
  it('come from tsconfig.json', () => {
    const graph = analyzeFiles({ 'tsconfig.json': config(ALIAS), 'src/lib.ts': LIB, 'src/use.ts': USE });
    expect(outcomes(graph, 'src/use.ts#user')).toEqual(['f -> src/lib.ts#f']);
  });

  it('come from jsconfig.json in a JavaScript project', () => {
    const graph = analyzeFiles({ 'jsconfig.json': config(ALIAS), 'src/lib.js': LIB, 'src/use.js': USE });
    expect(outcomes(graph, 'src/use.js#user')).toEqual(['f -> src/lib.js#f']);
  });

  it('can be plain folders below baseUrl', () => {
    const graph = analyzeFiles({
      'tsconfig.json': config({ baseUrl: '.' }),
      'lib/shop/index.ts': LIB,
      'use.ts': "import { f } from 'lib/shop';\nexport function user() { f(); }",
    });
    expect(outcomes(graph, 'use.ts#user')).toEqual(['f -> lib/shop/index.ts#f']);
  });

  it('can be inherited, with paths relative to the file that declares them', () => {
    const graph = analyzeFiles({
      'config/base.json': config({ paths: { '@/*': ['../src/*'] } }),
      'tsconfig.json': config({}, { extends: './config/base.json' }),
      'src/lib.ts': LIB,
      'src/use.ts': USE,
    });
    expect(outcomes(graph, 'src/use.ts#user')).toEqual(['f -> src/lib.ts#f']);
  });

  it('can live in a referenced config of the same folder, as Vite sets it up', () => {
    const graph = analyzeFiles({
      'tsconfig.json': JSON.stringify({ files: [], references: [{ path: './tsconfig.node.json' }, { path: './tsconfig.app.json' }] }),
      'tsconfig.node.json': config({}, { include: ['vite.config.ts'] }),
      'tsconfig.app.json': config(ALIAS, { include: ['src'] }),
      'src/lib.ts': LIB,
      'src/use.ts': USE,
    });
    expect(outcomes(graph, 'src/use.ts#user')).toEqual(['f -> src/lib.ts#f']);
  });

  it('are found above the folder when only a part of the project is read', () => {
    const graph = analyzeFiles({ 'tsconfig.json': config(ALIAS), 'src/lib.ts': LIB, 'src/use.ts': USE }, {}, 'src');
    expect(outcomes(graph, 'use.ts#user')).toEqual(['f -> lib.ts#f']);
  });

  it('belong to the app that declares them when several apps use the same one', () => {
    const app = (name: string): Record<string, string> => ({
      [`${name}/tsconfig.json`]: config(ALIAS),
      [`${name}/src/lib.ts`]: LIB,
      [`${name}/src/use.ts`]: USE,
    });
    const graph = analyzeFiles({ ...app('.'), ...app('docs'), ...app('apps/admin') });
    expect(outcomes(graph, 'src/use.ts#user')).toEqual(['f -> src/lib.ts#f']);
    expect(outcomes(graph, 'docs/src/use.ts#user')).toEqual(['f -> docs/src/lib.ts#f']);
    expect(outcomes(graph, 'apps/admin/src/use.ts#user')).toEqual(['f -> apps/admin/src/lib.ts#f']);
  });

  it('do not leak into a nested project with a config of its own', () => {
    const graph = analyzeFiles({ 'tsconfig.json': config(ALIAS), 'src/lib.ts': LIB, 'docs/tsconfig.json': config({}), 'docs/use.ts': USE });
    expect(outcomes(graph, 'docs/use.ts#user')).toEqual(['f -> unresolved']);
  });

  it('may point outside the folder that is read', () => {
    const graph = analyzeFiles({ 'app/tsconfig.json': config({ paths: { '@/*': ['../shared/*'] } }), 'shared/lib.ts': LIB, 'app/use.ts': USE }, {}, 'app');
    expect(outcomes(graph, 'use.ts#user')).toEqual(['f -> external']);
  });

  it('are ignored when the config cannot be read, and the rest still works', () => {
    const graph = analyzeFiles({ 'tsconfig.json': '{ "compilerOptions": { "paths": ', 'src/lib.ts': LIB, 'src/use.ts': `${USE}\nimport { f as g } from './lib';\nexport function other() { g(); }` });
    expect(outcomes(graph, 'src/use.ts#user')).toEqual(['f -> unresolved']);
    expect(outcomes(graph, 'src/use.ts#other')).toEqual(['g -> src/lib.ts#f']);
  });
});
