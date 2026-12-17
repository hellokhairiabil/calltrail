import { Node, ts } from 'ts-morph';
import type { DefinitionInfo, Identifier } from 'ts-morph';
import type { SymbolInfo } from '../graph/index.js';
import { toPosix } from './paths.js';
import { nameKey } from './symbol-index.js';
import type { SymbolIndex } from './symbol-index.js';

export interface Resolved {
  /** Project symbols the identifier points at. Empty when nothing could be established. */
  symbols: SymbolInfo[];
  /** True when at least one definition lives outside the project (node_modules, lib files). */
  external: boolean;
}

export interface Resolver {
  resolve(id: Identifier): Resolved;
}

const MAX_ALIAS_DEPTH = 3;

export function createResolver(index: SymbolIndex, root: string): Resolver {
  /** `new Foo()` should land on the constructor when the class has an explicit one. */
  const classToConstructor = (sym: SymbolInfo): SymbolInfo =>
    sym.kind === 'class' ? (index.byId.get(`${sym.id}.constructor`) ?? sym) : sym;

  /**
   * Parameters and variables that hold a value (`const fn = pick()`, `function f(cb) { cb() }`)
   * are dynamic dispatch. TypeScript still "resolves" them to one signature of the inferred
   * type, which would present a guess as a fact, so they stay unresolved.
   */
  const isValueHolder = (id: Identifier): boolean => {
    const sym = id.getSymbol();
    if (!sym || sym.getFlags() & ts.SymbolFlags.Alias) return false;
    const decls = sym.getDeclarations();
    return (
      decls.length > 0 &&
      decls.every((d) => {
        if (Node.isParameterDeclaration(d)) return true;
        if (Node.isVariableDeclaration(d)) {
          const init = d.getInitializer();
          return !(init && (Node.isArrowFunction(init) || Node.isFunctionExpression(init)));
        }
        return false;
      })
    );
  };

  const resolve = (id: Identifier, depth = 0): Resolved => {
    if (depth === 0 && isValueHolder(id)) return { symbols: [], external: false };

    let defs: DefinitionInfo[];
    try {
      defs = id.getDefinitions();
    } catch {
      return { symbols: [], external: false };
    }

    const found = new Map<string, SymbolInfo>();
    let external = false;

    for (const def of defs) {
      const defFile = def.getSourceFile();
      const file = toPosix(defFile.getFilePath());
      if (defFile.isDeclarationFile() || defFile.isInNodeModules() || !file.startsWith(`${root}/`)) {
        external = true;
        continue;
      }

      const sym = index.byNameKey.get(nameKey(file, def.getTextSpan().getStart()));
      if (sym) {
        const target = classToConstructor(sym);
        found.set(target.id, target);
        continue;
      }

      // `module.exports = { add }` or `{ add: add }`: follow the property to what it points at.
      if (depth < MAX_ALIAS_DEPTH) {
        const decl = def.getDeclarationNode();
        let next: Identifier | undefined;
        if (decl && Node.isShorthandPropertyAssignment(decl)) {
          next = decl.getNameNode();
        } else if (decl && Node.isPropertyAssignment(decl)) {
          const init = decl.getInitializer();
          if (init && Node.isIdentifier(init)) next = init;
        }
        if (next) {
          const inner = resolve(next, depth + 1);
          for (const s of inner.symbols) found.set(s.id, s);
          external ||= inner.external;
        }
      }
    }

    return { symbols: [...found.values()], external };
  };

  return { resolve: (id) => resolve(id) };
}
