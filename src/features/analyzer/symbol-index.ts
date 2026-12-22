import type { Node, SourceFile } from 'ts-morph';
import type { SymbolInfo } from '../graph/index.js';
import { relativePosix } from './paths.js';
import { shapeOf } from './symbol-shapes.js';
import type { SymbolShape } from './symbol-shapes.js';

export interface SymbolIndex {
  /** Every symbol, including `<module>` pseudo-symbols once they have been requested. */
  readonly symbols: SymbolInfo[];
  readonly byId: Map<string, SymbolInfo>;
  /** Lookup by the function or class whose subtree belongs to the symbol. */
  readonly byBody: Map<Node, SymbolInfo>;
  /** The pseudo-symbol that owns top-level statements of a file. Created on first use. */
  moduleSymbol(sf: SourceFile): SymbolInfo;
}

export function indexSymbols(files: SourceFile[], root: string): SymbolIndex {
  const symbols: SymbolInfo[] = [];
  const byId = new Map<string, SymbolInfo>();
  const byBody = new Map<Node, SymbolInfo>();
  const modules = new Map<string, SymbolInfo>();

  const add = (sf: SourceFile, { kind, name, body, range }: SymbolShape): void => {
    const file = relativePosix(root, sf.getFilePath());
    const line = range.getStartLineNumber();
    const base = `${file}#${name}`;
    let id = base;
    // The same name can repeat, even on one line, so keep asking until the id is free.
    for (let n = 1; byId.has(id); n += 1) id = n === 1 ? `${base}@${line}` : `${base}@${line}#${n}`;
    const info: SymbolInfo = { id, name, kind, file, line, endLine: range.getEndLineNumber() };
    symbols.push(info);
    byId.set(id, info);
    byBody.set(body, info);
  };

  for (const sf of files) {
    sf.forEachDescendant((node) => {
      const shape = shapeOf(node);
      if (shape) add(sf, shape);
    });
  }

  const moduleSymbol = (sf: SourceFile): SymbolInfo => {
    const file = relativePosix(root, sf.getFilePath());
    let sym = modules.get(file);
    if (!sym) {
      sym = {
        id: `${file}#<module>`,
        name: '<module>',
        kind: 'module',
        file,
        line: 1,
        endLine: sf.getEndLineNumber(),
      };
      modules.set(file, sym);
      symbols.push(sym);
      byId.set(sym.id, sym);
    }
    return sym;
  };

  return { symbols, byId, byBody, moduleSymbol };
}
