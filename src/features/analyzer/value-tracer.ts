import { Node, SyntaxKind } from 'ts-morph';
import type { BindingElement, CallExpression, PropertyAccessExpression, SourceFile, Symbol } from 'ts-morph';
import { isUsedAsWritten, modelsIn, ownProperty } from './literals.js';
import type { OutsideCode } from './outside-code.js';
import { isClassNode, isDynamicImport, isFunctionLiteral, isFunctionNode, loadedModule, symbolOf, unwrap } from './syntax.js';
import type { ClassNode, FunctionNode } from './syntax.js';
import { handsBack } from './wrappers.js';
import type { Writes } from './writes.js';

export interface ValueTracer {
  /**
   * The one function, class, object, array or module an expression can evaluate to, or undefined when
   * the code allows more than one. For something outside the project it is the name that leads there.
   *
   * It follows names, object members, destructuring and functions with a single result. It never asks for
   * a type: TypeScript gives `c ? f1 : f2` the type of `f1` when both have the same shape, which would
   * turn a guess into a fact.
   */
  valueOf(expression: Node): Node | undefined;
  /**
   * What a member that a class declares holds on an object of exactly that class. Whether the object may be
   * of a subclass that overrides it is for the caller to find out.
   */
  valueOfInstanceMember(member: Symbol): Node | undefined;
}

/** Modules and namespaces: their members are looked up by symbol, not in an object literal. */
const isNamespace = (node: Node): boolean => Node.isSourceFile(node) || Node.isModuleDeclaration(node);

/** Types say nothing about values, and in JavaScript every `app` in `app.go = f` is listed as a declaration of `app`. */
const holdsNoValue = (declaration: Node): boolean =>
  Node.isInterfaceDeclaration(declaration) || Node.isTypeAliasDeclaration(declaration) || Node.isIdentifier(declaration);

const isLiteralValue = (node: Node): boolean =>
  isFunctionLiteral(node) || isClassNode(node) || Node.isObjectLiteralExpression(node) || Node.isArrayLiteralExpression(node);

const isNothing = (node: Node): boolean => {
  const value = unwrap(node);
  return Node.isNullLiteral(value) || Node.isVoidExpression(value) || (Node.isIdentifier(value) && value.getText() === 'undefined');
};

/** What the `return` statements of a function body give, ignoring `return null` and friends: calling those would throw. */
function resultsIn(body: Node): Node[] {
  const results: Node[] = [];
  body.forEachDescendant((node, traversal) => {
    if (isFunctionNode(node) || isClassNode(node) || Node.isGetAccessorDeclaration(node) || Node.isSetAccessorDeclaration(node)) traversal.skip();
    else if (Node.isReturnStatement(node)) {
      const result = node.getExpression();
      if (result && !isNothing(result)) results.push(result);
    }
  });
  return results;
}

/** The only thing a function can return, or undefined when there is a choice. */
function onlyResult(fn: FunctionNode): Node | undefined {
  const body = fn.getBody();
  if (!body || !Node.isBlock(body)) return body;
  const results = resultsIn(body);
  return results.length === 1 ? results[0] : undefined;
}

/** `X.prototype.m = f` and `this.m = f` declare a member of every instance, unlike `app.m = f`. */
const isAssignedInstanceMember = (declaration: Node): boolean => {
  const target = Node.isBinaryExpression(declaration) ? declaration.getLeft() : declaration;
  if (!Node.isPropertyAccessExpression(target)) return false;
  const owner = target.getExpression();
  return Node.isThisExpression(owner) || (Node.isPropertyAccessExpression(owner) && owner.getName() === 'prototype');
};

/** What the constructor of a class returns in place of the object it builds. */
const replacementsIn = (cls: ClassNode): Node[] => {
  const body = cls.getConstructors()[0]?.getBody();
  return body ? resultsIn(body).filter((result) => !Node.isThisExpression(unwrap(result))) : [];
};

/** True when `new` may give an object of another class, because the constructor returns one. */
const buildsSomethingElse = (cls: ClassNode): boolean =>
  replacementsIn(cls).some((result) => result.getType().getNonNullableType().getSymbol() !== cls.getSymbol());

export interface TracerSources {
  files: SourceFile[];
  writes: Writes;
  outside: Pick<OutsideCode, 'names'>;
  /** True for a node that has an entry of its own in the graph, where tracing can stop. */
  isSymbolBody(node: Node): boolean;
}

export function createValueTracer({ files, writes, outside, isSymbolBody }: TracerSources): ValueTracer {
  const known = new Map<Node, Node | undefined>();
  let models: Set<Node | undefined> | undefined;

  const valueOf = (expression: Node): Node | undefined => {
    const node = unwrap(expression);
    if (known.has(node)) return known.get(node);
    known.set(node, undefined); // Something defined in terms of itself has no answer.
    const value = trace(node);
    known.set(node, value);
    return value;
  };

  const trace = (node: Node): Node | undefined => {
    if (isSymbolBody(node) || isLiteralValue(node) || outside.names(node)) return node;
    if (Node.isIdentifier(node)) {
      const symbol = symbolOf(node);
      return symbol && valueOfSymbol(symbol);
    }
    if (Node.isPropertyAccessExpression(node)) return valueOfMember(node);
    if (Node.isNewExpression(node)) return isFresh(valueOf(node.getExpression())) ? node : undefined;
    if (Node.isThisExpression(node)) return valueOfThis(node);
    if (Node.isCallExpression(node)) return valueOfCall(node, false);
    if (Node.isAwaitExpression(node)) {
      const inner = unwrap(node.getExpression());
      return Node.isCallExpression(inner) ? valueOfCall(inner, true) : valueOf(inner);
    }
    if (Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.EqualsToken) return valueOf(node.getRight());
    return undefined;
  };

  const valueOfSymbol = (symbol: Symbol): Node | undefined => {
    const all = symbol.getDeclarations().filter((d) => !holdsNoValue(d));
    if (all.length > 0 && all.every(isNamespace)) return all[0];
    // A namespace can only merge with a function or class, which is then the value.
    const declarations = all.filter((d) => !isNamespace(d));
    const functions = declarations.filter(Node.isFunctionDeclaration);
    // Overload signatures have no body. Two bodies are two functions.
    const candidates = functions.length === declarations.length ? functions.filter((f) => f.hasBody()) : declarations;
    const [declaration] = candidates;
    if (!declaration || candidates.length !== 1 || writes.isRewritten(symbol, declaration)) return undefined;
    return valueOfDeclaration(declaration);
  };

  const valueOfDeclaration = (declaration: Node): Node | undefined => {
    if (isFunctionNode(declaration) || isClassNode(declaration) || isLiteralValue(declaration)) return declaration;
    if (Node.isVariableDeclaration(declaration) || Node.isPropertyAssignment(declaration) || Node.isPropertyDeclaration(declaration)) {
      const initializer = declaration.getInitializer();
      return initializer && valueOf(initializer);
    }
    if (Node.isBindingElement(declaration)) return valueOfBinding(declaration);
    if (Node.isShorthandPropertyAssignment(declaration)) {
      const target = declaration.getValueSymbol();
      const symbol = target?.isAlias() ? target.getAliasedSymbol() : target;
      return symbol && valueOfSymbol(symbol);
    }
    if (Node.isExportAssignment(declaration)) return valueOf(declaration.getExpression());
    // JavaScript declares members by assigning them: `exports.a = b`, `this.a = b`.
    if (Node.isBinaryExpression(declaration)) return valueOf(declaration.getRight());
    if (Node.isPropertyAccessExpression(declaration)) {
      const assignment = declaration.getParent();
      return Node.isBinaryExpression(assignment) && assignment.getLeft() === declaration ? valueOf(assignment.getRight()) : undefined;
    }
    return undefined;
  };

  const valueOfMember = (access: PropertyAccessExpression): Node | undefined => {
    const owner = valueOf(access.getExpression());
    return owner && memberOf(owner, access.getName(), symbolOf(access.getNameNode()));
  };

  /** Member `name` of a known object. `symbol` is what TypeScript calls that member, if it knows it. */
  const memberOf = (owner: Node, name: string, symbol: Symbol | undefined): Node | undefined => {
    if (isNamespace(owner)) return symbol && valueOfSymbol(symbol);
    if (Node.isObjectLiteralExpression(owner)) {
      const property = ownProperty(owner, name);
      if (property) {
        const own = property.getSymbol();
        const rewritten = [own, symbol].some((s) => s && writes.isRewritten(s, property));
        return rewritten ? undefined : valueOfDeclaration(property);
      }
    }
    // Ask the class that was built or named, because `symbol` may come from a wider type: `const k: Base = new Sub()`.
    if (Node.isNewExpression(owner)) return valueOfClassMember(owner.getType().getProperty(name), symbol);
    if (isClassNode(owner)) return valueOfClassMember(owner.getSymbol()?.getTypeAtLocation(owner).getProperty(name), symbol);
    // `app.go = f` adds a member to exactly the object that `app` holds.
    const [declaration, ...others] = symbol?.getDeclarations() ?? [];
    if (!symbol || !Node.isPropertyAccessExpression(declaration) || others.length > 0 || writes.isRewritten(symbol, declaration)) return undefined;
    return valueOf(declaration.getExpression()) === owner ? valueOfDeclaration(declaration) : undefined;
  };

  /** False when `new` may give an earlier object instead, as a singleton does. That one can be of a subclass. */
  const isFresh = (cls: Node | undefined): boolean => !isClassNode(cls) || (replacementsIn(cls).length === 0 && isFresh(parentOf(cls)));

  const parentOf = (cls: ClassNode): Node | undefined => {
    const extended = cls.getExtends()?.getExpression();
    return extended && valueOf(extended);
  };

  const valueOfClassMember = (member: Symbol | undefined, written: Symbol | undefined): Node | undefined => {
    const [declaration] = member?.getDeclarations() ?? [];
    if (!member || !declaration || (written && writes.isRewritten(written, declaration))) return undefined;
    return valueOfInstanceMember(member);
  };

  const valueOfInstanceMember = (member: Symbol): Node | undefined => {
    const declarations = member.getDeclarations();
    // Overload signatures and abstract methods have no body.
    const candidates = declarations.every(Node.isMethodDeclaration) ? declarations.filter((method) => method.hasBody()) : declarations;
    const [declaration] = candidates;
    if (!declaration || candidates.length !== 1 || writes.isRewritten(member, declaration)) return undefined;
    const cls = declaration.getParent();
    const isCertain = isClassNode(cls) ? !buildsSomethingElse(cls) && !isHiddenByField(cls, member.getName()) : isAssignedInstanceMember(declaration);
    return isCertain ? valueOfDeclaration(declaration) : undefined;
  };

  /** A field lives on the object itself, so one that a parent class sets hides a method of the child. */
  const isHiddenByField = (cls: ClassNode, name: string): boolean => {
    const parent = parentOf(cls);
    if (!isClassNode(parent)) return false;
    return parent.getInstanceProperties().some((field) => Node.isPropertyDeclaration(field) && field.getName() === name) || isHiddenByField(parent, name);
  };

  const valueOfBinding = (element: BindingElement): Node | undefined => {
    if (element.getDotDotDotToken()) return undefined;
    const pattern = element.getParent();
    const holder = pattern.getParent();
    const initializer = Node.isVariableDeclaration(holder) ? holder.getInitializer() : undefined;
    const source = initializer ? valueOf(initializer) : Node.isBindingElement(holder) ? valueOfBinding(holder) : undefined;
    if (!source) return undefined;

    if (Node.isArrayBindingPattern(pattern)) {
      if (!Node.isArrayLiteralExpression(source)) return undefined;
      const index = pattern.getElements().findIndex((e) => e === element);
      const upTo = source.getElements().slice(0, index + 1);
      const item = upTo[index];
      return item && !upTo.some(Node.isSpreadElement) ? valueOf(item) : undefined;
    }
    const key = element.getPropertyNameNode() ?? element.getNameNode();
    if (!Node.isIdentifier(key)) return undefined;
    const name = key.getText();
    const member = isNamespace(source) ? source.getSymbol()?.getExport(name) : pattern.getType().getProperty(name);
    return memberOf(source, name, member?.isAlias() ? member.getAliasedSymbol() : member);
  };

  /** Inside `const o = { a() { this } }` and `o.a = function () { this }`, `this` is `o`. */
  const valueOfThis = (node: Node): Node | undefined => {
    const holder = node.getFirstAncestor(
      (a) => (isFunctionNode(a) && !Node.isArrowFunction(a)) || Node.isPropertyDeclaration(a) || Node.isConstructorDeclaration(a) || Node.isClassStaticBlockDeclaration(a) || Node.isGetAccessorDeclaration(a) || Node.isSetAccessorDeclaration(a),
    );
    const parent = holder?.getParent();
    const object = Node.isFunctionExpression(holder) && Node.isPropertyAssignment(parent) ? parent.getParent() : parent;
    if (Node.isObjectLiteralExpression(object)) return isUsedAsWritten(object) && !isModel(object) ? object : undefined;
    if (!Node.isFunctionExpression(holder)) return undefined;
    if (!Node.isBinaryExpression(parent)) return undefined;
    const left = parent.getLeft();
    return Node.isPropertyAccessExpression(left) || Node.isElementAccessExpression(left) ? valueOf(left.getExpression()) : undefined;
  };

  /** True when another object takes over the members of this one, and `this` in them with it. */
  const isModel = (object: Node): boolean => {
    models ??= new Set([...modelsIn(files)].map(valueOf));
    return models.has(object);
  };

  /** What loading a module gives: whatever it assigns to `module.exports`, otherwise its exports. */
  const valueOfModule = (specifier: Node, isImport: boolean): Node | undefined => {
    const module = specifier.getSymbol();
    const assigned = module?.getExport('export=');
    if (!assigned) return module?.getDeclarations().find(Node.isSourceFile);
    // `import()` wraps `module.exports` in an object of its own.
    return isImport ? undefined : valueOfSymbol(assigned.isAlias() ? assigned.getAliasedSymbolOrThrow() : assigned);
  };

  const valueOfCall = (call: CallExpression, awaited: boolean): Node | undefined => {
    const specifier = loadedModule(call);
    if (specifier) return isDynamicImport(call) === awaited ? valueOfModule(specifier, awaited) : undefined;
    const callee = unwrap(call.getExpression());
    if (Node.isPropertyAccessExpression(callee) && callee.getName() === 'bind') {
      const bound = valueOf(callee.getExpression());
      if (isFunctionNode(bound)) return bound;
    }
    const [first] = call.getArguments();
    if (first && handsBack(call)) return valueOf(first);
    const fn = valueOf(callee);
    if (!isFunctionNode(fn)) return undefined;
    const isGenerator = !Node.isArrowFunction(fn) && fn.isGenerator();
    if (isGenerator || (fn.isAsync() && !awaited)) return undefined;
    const result = onlyResult(fn);
    return result && valueOf(result);
  };

  return { valueOf, valueOfInstanceMember };
}
