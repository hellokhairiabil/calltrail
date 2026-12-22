import { Node } from 'ts-morph';
import type { SourceFile, Symbol } from 'ts-morph';
import { writesIn } from './assignments.js';
import type { Write } from './assignments.js';
import { isClassNode, isFunctionNode, unwrap } from './syntax.js';

export interface Writes {
  /** True when anything besides `declaration` may assign to the variable or property, in any file. */
  isRewritten(symbol: Symbol, declaration: Node): boolean;
}

const sameSymbol = (a: Symbol, b: Symbol): boolean => {
  if (a === b) return true;
  const declaration = a.getValueDeclaration();
  return declaration !== undefined && declaration === b.getValueDeclaration();
};

const declaresVariable = (declaration: Node): boolean =>
  Node.isVariableDeclaration(declaration) || Node.isFunctionDeclaration(declaration) || Node.isBindingElement(declaration) || Node.isClassDeclaration(declaration);

/** True when only an interface, or nothing at all, describes the object that was written to: it can be any object. */
const isAnybodys = (written: Symbol[]): boolean =>
  written.flatMap((symbol) => symbol.getDeclarations()).every((d) => Node.isPropertySignature(d) || Node.isMethodSignature(d));

const makesObject = (node: Node): boolean =>
  Node.isObjectLiteralExpression(node) ||
  isFunctionNode(node) ||
  isClassNode(node) ||
  (Node.isPropertyAccessExpression(node) && node.getName() === 'prototype') ||
  (Node.isCallExpression(node) && node.getExpression().getText() === 'Object.create');

/** Finds assignments, so a name that is written after its declaration is never taken for a constant. */
export function trackWrites(files: SourceFile[]): Writes {
  const collect = (): Map<string, Write[]> => {
    const byName = new Map<string, Write[]>();
    for (const write of files.flatMap((file) => [...writesIn(file)])) {
      const known = byName.get(write.name);
      if (known) known.push(write);
      else byName.set(write.name, [write]);
    }
    return byName;
  };

  /** The object literal, function, class or prototype that gets a member, when it cannot be any other object. */
  const madeObject = (owner: Node): Node | undefined => {
    const node = unwrap(owner);
    const symbol = Node.isIdentifier(node) ? node.getSymbol() : undefined;
    const [declaration] = symbol?.getDeclarations() ?? [];
    const initializer = Node.isVariableDeclaration(declaration) ? declaration.getInitializer() : undefined;
    const made = initializer ? unwrap(initializer) : (declaration ?? node);
    if (!makesObject(made)) return undefined;
    return symbol && declaration && isRewritten(symbol, declaration) ? undefined : made;
  };

  /** True when a write may hit `symbol`, which is a member unless `isVariable`. */
  const mayHit = (write: Write, symbol: Symbol, isVariable: boolean): boolean => {
    const { name, owner } = write;
    // In a JavaScript class `this.m = f` declares a second `m` next to a method of that name, so ask the type too.
    const written = [write.symbol(), owner && unwrap(owner).getType().getProperty(name)].filter((s) => s !== undefined);
    if (written.some((other) => sameSymbol(other, symbol))) return true;
    if (!owner || isVariable) return false;
    const made = madeObject(owner);
    if (made) {
      const own = made.getType().getProperty(name);
      return own !== undefined && sameSymbol(own, symbol);
    }
    // `x.run = f` with an `x` of unknown identity may well be the object in question.
    return isAnybodys(written) && write.isFunction();
  };

  let writes: Map<string, Write[]> | undefined;
  const isRewritten = (symbol: Symbol, declaration: Node): boolean => {
    writes ??= collect();
    return (writes.get(symbol.getName()) ?? []).some(
      (write) => write.target !== declaration && write.target.getParent() !== declaration && mayHit(write, symbol, declaresVariable(declaration)),
    );
  };
  return { isRewritten };
}
