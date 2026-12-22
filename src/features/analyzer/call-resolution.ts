import { Node } from 'ts-morph';
import type { Identifier, PropertyAccessExpression, SourceFile, Symbol } from 'ts-morph';
import type { EdgeKind, SymbolInfo } from '../graph/index.js';
import { indexClassHierarchy } from './class-hierarchy.js';
import { createOutsideCode } from './outside-code.js';
import { readPackages } from './packages.js';
import type { SymbolIndex } from './symbol-index.js';
import { isClassNode, isFunctionNode, symbolOf, unwrap } from './syntax.js';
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

/** The class, interface or constructor function that a member declaration belongs to. */
const ownerOf = (declaration: Node | undefined): Symbol | undefined => {
  if (!Node.isPropertyAccessExpression(declaration)) {
    const owner = declaration?.getParent();
    // Libraries spread an interface over several files. Only its name leads to the symbol for all of them.
    return (Node.isInterfaceDeclaration(owner) ? owner.getNameNode() : owner)?.getSymbol();
  }
  const owner = declaration.getExpression(); // `F.prototype.m = …`
  return Node.isPropertyAccessExpression(owner) ? symbolOf(owner.getExpression()) : undefined;
};

/** `f.call(x)` and `f.apply(x)` run `f`, unless a library object has a method of its own by that name. */
const isInvoker = (callee: Node, member: Symbol | undefined): callee is PropertyAccessExpression =>
  Node.isPropertyAccessExpression(callee) &&
  /^(call|apply)$/.test(callee.getName()) &&
  (member?.getDeclarations() ?? []).every((d) => /^(Callable|Newable)?Function$/.test(ownerOf(d)?.getName() ?? ''));

/** True for `x` in `function f(x) {}` and in `function f({ a: [x] }) {}`. */
const isParameter = (declaration: Node): boolean => {
  let node: Node | undefined = declaration;
  while (Node.isBindingElement(node)) node = node.getParent().getParent();
  return Node.isParameterDeclaration(node);
};

const isTypeScript = (node: Node): boolean => /\.[cm]?tsx?$/.test(node.getSourceFile().getFilePath());

export function createResolver(files: SourceFile[], index: SymbolIndex, root: string): Resolver {
  const writes = trackWrites(files);
  const outside = createOutsideCode(root, writes, readPackages(files.map((sf) => sf.getFilePath())));
  const tracer = createValueTracer({ files, writes, outside, isSymbolBody: (node) => index.byBody.has(node) });
  const classes = indexClassHierarchy(files, tracer, outside);

  /**
   * The symbol whose code runs when a known value is used. `new Foo()` lands on an explicit constructor and
   * `<Foo />` on the render method of a class component.
   */
  const entryOf = (value: Node, use: EdgeKind): SymbolInfo | undefined => {
    if (isClassNode(value)) {
      const member = use === 'new' ? value.getConstructors()[0] : use === 'render' ? value.getInstanceMethod('render') : undefined;
      const symbol = member && index.byBody.get(member);
      if (symbol) return symbol;
    }
    return index.byBody.get(value);
  };

  /**
   * True when the type of a receiver is only what TypeScript inferred from one place, so another call or
   * assignment may bring something else. In a TypeScript file the compiler holds every call to the type of
   * a parameter, which leaves the variables that are assigned again without declaring a type.
   */
  const isInferred = (receiver: Node): boolean => {
    const symbol = receiverRoot(receiver)?.getSymbol();
    const checked = isTypeScript(receiver);
    return (symbol?.getDeclarations() ?? []).some((d) => {
      if (isParameter(d)) return !checked;
      return Node.isVariableDeclaration(d) && !(checked && d.getTypeNode()) && writes.isRewritten(symbol!, d);
    });
  };

  /**
   * True when `x.m()` may run the `m` of a class below the one that the type of `x` names. A type that is no
   * class, such as `T extends Base` or `Readonly<Base>`, says as much as the class that declares `m`.
   */
  const mayBeOverridden = (receiver: Node, member: Symbol, name: string): boolean => {
    if (name.startsWith('#') || Node.isSuperExpression(receiver)) return false;
    const type = receiver.getType().getNonNullableType().getSymbol();
    const [declaration] = member.getDeclarations();
    const base = type?.getDeclarations().some(isClassNode) ? type : ownerOf(declaration);
    const isStatic = (Node.isMethodDeclaration(declaration) || Node.isPropertyDeclaration(declaration)) && declaration.isStatic();
    return base !== undefined && classes.isOverriddenBelow(base, name, isStatic);
  };

  const resolve = (expression: Node, use: EdgeKind): Target => {
    const callee = unwrap(expression);
    const value = tracer.valueOf(callee);
    const known = value && entryOf(value, use);
    if (known) return { resolution: 'resolved', symbol: known };
    // The function is known, but it is outside or, like one inside a local object, no entry of its own.
    if (isFunctionNode(value)) return outside.contains(value) ? EXTERNAL : UNRESOLVED;

    const name = nameOf(callee);
    const symbol = name && symbolOf(name);
    if (value && outside.names(value)) return EXTERNAL;
    if (use === 'call' && isInvoker(callee, symbol)) return resolve(callee.getExpression(), use);
    if (!symbol) return UNRESOLVED;
    if (outside.makesFunction(callee)) return EXTERNAL;
    if (!Node.isPropertyAccessExpression(callee)) return UNRESOLVED;

    const receiver = callee.getExpression();
    if (outside.declares(symbol)) {
      // An inferred library type is good enough where the compiler checks what is assigned.
      const certain = outside.isLibraryMethod(symbol) && (isTypeScript(receiver) || !isInferred(receiver));
      return certain && !mayBeOverridden(receiver, symbol, callee.getName()) ? EXTERNAL : UNRESOLVED;
    }
    // Where the object was built is known, the tracer has already looked into its class.
    const isTraced = Node.isNewExpression(tracer.valueOf(receiver)) && !callee.getName().startsWith('#');
    if (isTraced || isInferred(receiver) || mayBeOverridden(receiver, symbol, callee.getName())) return UNRESOLVED;
    const member = tracer.valueOfInstanceMember(symbol);
    const target = member && entryOf(member, use);
    return target ? { resolution: 'resolved', symbol: target } : UNRESOLVED;
  };

  return { resolve };
}
