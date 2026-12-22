import { Node } from 'ts-morph';
import type { Identifier, PropertyAccessExpression, SourceFile, Symbol } from 'ts-morph';
import type { EdgeKind, SymbolInfo } from '../graph/index.js';
import { indexClassHierarchy } from './class-hierarchy.js';
import { toPosix } from './paths.js';
import type { SymbolIndex } from './symbol-index.js';
import { symbolOf, unwrap } from './syntax.js';
import { createValueTracer } from './value-tracer.js';
import { trackWrites } from './writes.js';

/** Where an expression leads. Only `resolved` names a symbol, and only when it can be no other. */
export type Target = { resolution: 'resolved'; symbol: SymbolInfo } | { resolution: 'external' | 'unresolved' };

export interface Resolver {
  /** Finds what runs when the value of `expression` is used as `use` says. */
  resolve(expression: Node, use: EdgeKind): Target;
}

const EXTERNAL: Target = { resolution: 'external' };
const UNRESOLVED: Target = { resolution: 'unresolved' };

/** The name that decides where an expression leads: `f` in `f`, `m` in `a.b.m`. */
const nameOf = (expression: Node): Node | undefined => {
  if (Node.isIdentifier(expression)) return expression;
  return Node.isPropertyAccessExpression(expression) ? expression.getNameNode() : undefined;
};

/** The variable or parameter a receiver such as `a.b.c` starts from, if it starts from one. */
const receiverRoot = (receiver: Node): Identifier | undefined => {
  let node = unwrap(receiver);
  while (Node.isPropertyAccessExpression(node) || Node.isElementAccessExpression(node)) node = unwrap(node.getExpression());
  return Node.isIdentifier(node) ? node : undefined;
};

/** True for `x` in `function f(x) {}` and in `function f({ a: [x] }) {}`. */
const isParameter = (declaration: Node): boolean => {
  let node: Node | undefined = declaration;
  while (Node.isBindingElement(node)) node = node.getParent().getParent();
  return Node.isParameterDeclaration(node);
};

/** `X.prototype.m = f` and `this.m = f` declare a member of every instance, unlike `app.m = f`. */
const isAssignedInstanceMember = (declaration: Node): boolean => {
  const target = Node.isBinaryExpression(declaration) ? declaration.getLeft() : declaration;
  if (!Node.isPropertyAccessExpression(target)) return false;
  const owner = target.getExpression();
  return Node.isThisExpression(owner) || (Node.isPropertyAccessExpression(owner) && owner.getName() === 'prototype');
};

export function createResolver(files: SourceFile[], index: SymbolIndex, root: string): Resolver {
  const writes = trackWrites(files);
  const tracer = createValueTracer(writes, (node) => index.byBody.has(node));
  const classes = indexClassHierarchy(files);

  /** The symbol whose code runs when a known value is used. `new Foo()` lands on an explicit constructor. */
  const entryOf = (value: Node, use: EdgeKind): SymbolInfo | undefined => {
    if (use === 'new' && (Node.isClassDeclaration(value) || Node.isClassExpression(value))) {
      const [constructor] = value.getConstructors();
      const symbol = constructor && index.byBody.get(constructor);
      if (symbol) return symbol;
    }
    return index.byBody.get(value);
  };

  const isOutside = (symbol: Symbol): boolean => {
    const declarations = symbol.compilerSymbol.declarations ?? [];
    return (
      declarations.length > 0 &&
      declarations.every((declaration) => {
        const file = declaration.getSourceFile();
        const path = toPosix(file.fileName);
        return file.isDeclarationFile || !path.startsWith(`${root}/`) || path.slice(root.length).includes('/node_modules/');
      })
    );
  };

  /**
   * The type of a parameter, or of a variable that is assigned again, is only what TypeScript inferred
   * from one place. Another call may pass something else.
   */
  const isInferred = (receiver: Node): boolean => {
    const symbol = receiverRoot(receiver)?.getSymbol();
    return (symbol?.getDeclarations() ?? []).some((d) => isParameter(d) || (Node.isVariableDeclaration(d) && writes.isRewritten(symbol!, d)));
  };

  /** False when the receiver is exactly one class: `new Foo().m()`, `super.m()`. */
  const mayBeSubclass = (receiver: Node, name: string): boolean => {
    if (Node.isSuperExpression(receiver) || Node.isNewExpression(tracer.valueOf(receiver))) return false;
    const type = receiver.getType().getNonNullableType().getSymbol();
    return type !== undefined && classes.isOverriddenBelow(type, name);
  };

  /** What `x.m()` runs when `m` is declared once by the class of `x`. */
  const instanceMember = (access: PropertyAccessExpression, member: Symbol): Node | undefined => {
    const declarations = member.getDeclarations();
    const candidates = declarations.every(Node.isMethodDeclaration) ? declarations.filter((m) => m.hasBody()) : declarations;
    const [declaration] = candidates;
    if (!declaration || candidates.length !== 1) return undefined;
    const parent = declaration.getParent();
    if (!Node.isClassDeclaration(parent) && !Node.isClassExpression(parent) && !isAssignedInstanceMember(declaration)) return undefined;
    if (writes.isRewritten(member, declaration) || mayBeSubclass(access.getExpression(), access.getName())) return undefined;
    return tracer.valueOfDeclaration(declaration);
  };

  return {
    resolve(expression, use) {
      const callee = unwrap(expression);
      const value = tracer.valueOf(callee);
      const known = value && entryOf(value, use);
      if (known) return { resolution: 'resolved', symbol: known };

      const name = nameOf(callee);
      const symbol = name && symbolOf(name);
      if (!symbol) return UNRESOLVED;
      if (!Node.isPropertyAccessExpression(callee)) return isOutside(symbol) ? EXTERNAL : UNRESOLVED;

      if (isInferred(callee.getExpression())) return UNRESOLVED;
      if (isOutside(symbol)) return EXTERNAL;
      const member = instanceMember(callee, symbol);
      const target = member && entryOf(member, use);
      return target ? { resolution: 'resolved', symbol: target } : UNRESOLVED;
    },
  };
}
