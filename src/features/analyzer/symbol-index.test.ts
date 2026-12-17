import { describe, expect, it } from 'vitest';
import { loadProject } from './project.js';
import { indexSymbols } from './symbol-index.js';
import { fixture } from './test-helpers.js';

const index = (name: string) => {
  const { root, files } = loadProject(fixture(name));
  return indexSymbols(files, root);
};

const kinds = (name: string): Record<string, string> =>
  Object.fromEntries(index(name).symbols.map((s) => [s.id, s.kind]));

describe('loadProject', () => {
  it('loads only the JavaScript files inside the root', () => {
    const { files, root } = loadProject(fixture('esm-basic'));
    expect(files.map((f) => f.getBaseName())).toEqual([
      'format.js',
      'index.js',
      'main.js',
      'parser.js',
    ]);
    expect(files.every((f) => f.getFilePath().startsWith(root))).toBe(true);
  });
});

describe('indexSymbols', () => {
  it('indexes functions and arrow functions', () => {
    expect(kinds('esm-basic')).toMatchObject({
      'main.js#run': 'function',
      'main.js#summarize': 'arrow',
      'main.js#report': 'arrow',
      'parser.js#parseInput': 'function',
      'parser.js#tokenize': 'function',
      'parser.js#normalize': 'arrow',
      'format.js#format': 'arrow',
      'format.js#pad': 'function',
    });
  });

  it('indexes classes, constructors and methods with qualified names', () => {
    expect(kinds('classes')).toMatchObject({
      'repo.js#Repo': 'class',
      'repo.js#Repo.find': 'method',
      'service.js#Service': 'class',
      'service.js#Service.constructor': 'constructor',
      'service.js#Service.validate': 'method',
      'service.js#Plain': 'class',
      'service.js#build': 'function',
    });
  });

  it('records the line range of a symbol', () => {
    const run = index('esm-basic').byId.get('main.js#run')!;
    expect(run.line).toBe(4);
    expect(run.endLine).toBe(9);
  });

  it('covers an arrow function together with its const statement', () => {
    const summarize = index('esm-basic').byId.get('main.js#summarize')!;
    expect(summarize.line).toBe(11);
    expect(summarize.endLine).toBe(11);
  });

  it('creates a module pseudo-symbol only when asked', () => {
    const { root, files } = loadProject(fixture('esm-basic'));
    const idx = indexSymbols(files, root);
    expect(idx.byId.has('main.js#<module>')).toBe(false);
    const main = files.find((f) => f.getBaseName() === 'main.js')!;
    const mod = idx.moduleSymbol(main);
    expect(mod).toMatchObject({ id: 'main.js#<module>', kind: 'module', line: 1 });
    expect(idx.moduleSymbol(main)).toBe(mod);
  });
});
