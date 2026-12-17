import { Node, SyntaxKind, ts } from 'ts-morph';
import type { DefinitionInfo, Identifier, SourceFile } from 'ts-morph';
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
   * Names that are assigned to somewhere in a file, after their declaration. Matching by name, not by
   * scope, can only make the analysis more careful: a variable that shares its name with a reassigned
   * one is treated as reassigned too and stays unresolved.
   */
  const assignedCache = new Map<SourceFile, Set<string>>();
  const assignedNames = (sf: SourceFile): Set<string> => {
    let names = assignedCache.get(sf);
    if (!names) {
      names = new Set();
      for (const node of sf.getDescendantsOfKind(SyntaxKind.BinaryExpression)) {
        const kind = node.getOperatorToken().getKind();
        if (kind < SyntaxKind.FirstAssignment || kind > SyntaxKind.LastAssignment) continue;
        const left = node.getLeft();
        if (Node.isIdentifier(left)) names.add(left.getText());
        else if (Node.isArrayLiteralExpression(left) || Node.isObjectLiteralExpression(left)) {
          for (const inner of left.getDescendantsOfKind(SyntaxKind.Identifier)) names.add(inner.getText());
        }
      }
      assignedCache.set(sf, names);
    }
    return names;
  };

  /** A `let` or `var` that is assigned again, so which value it holds depends on the path taken. */
  const isReassignedVariable = (d: Node): boolean => {
    if (!Node.isVariableDeclaration(d)) return false;
    if (d.getVariableStatement()?.getDeclarationKind() === 'const') return false;
    const name = d.getNameNode();
    return Node.isIdentifier(name) && assignedNames(d.getSourceFile()).has(name.getText());
  };

  /**
   * Parameters and variables that hold a value (`const fn = pick()`, `function f(cb) { cb() }`)
   * are dynamic dispatch. TypeScript still "resolves" them to one signature of the inferred
   * type, which would present a guess as a fact, so they stay unresolved. So does a variable that
   * starts as a function but is reassigned.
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
          const isFunction = init && (Node.isArrowFunction(init) || Node.isFunctionExpression(init));
          return !isFunction || isReassignedVariable(d);
        }
        return false;
      })
    );
  };

  /** The variable or parameter a receiver such as `a.b.c` starts from, if it starts from one. */
  const receiverRoot = (receiver: Node): Identifier | undefined => {
    let node = receiver;
    while (Node.isPropertyAccessExpression(node) || Node.isElementAccessExpression(node) || Node.isNonNullExpression(node) || Node.isParenthesizedExpression(node)) {
      node = node.getExpression();
    }
    return Node.isIdentifier(node) ? node : undefined;
  };

  /**
   * For `x.m()` the identifier is `m`, so the receiver's type decides where it goes. That type is only
   * one answer when the receiver is a single known thing: not a union, not a parameter (callers may
   * pass a subclass), not a variable that is assigned again.
   */
  const isAmbiguousReceiver = (id: Identifier): boolean => {
    const access = id.getParent();
    if (!Node.isPropertyAccessExpression(access) || access.getNameNode() !== id) return false;
    const receiver = access.getExpression();
    const type = receiver.getType();
    if (type.isUnion() && type.getUnionTypes().filter((t) => !t.isNull() && !t.isUndefined()).length > 1) return true;
    const root = receiverRoot(receiver);
    const decls = root?.getSymbol()?.getDeclarations() ?? [];
    return decls.some((d) => Node.isParameterDeclaration(d) || isReassignedVariable(d));
  };

  const resolve = (id: Identifier, depth = 0): Resolved => {
    if (depth === 0 && (isValueHolder(id) || isAmbiguousReceiver(id))) return { symbols: [], external: false };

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

    // A property assigned more than once points at whichever assignment ran last, which is unknown.
    if ([...found.keys()].some((id) => index.ambiguous.has(id))) return { symbols: [], external: false };

    return { symbols: [...found.values()], external };
  };

  return { resolve: (id) => resolve(id) };
}
