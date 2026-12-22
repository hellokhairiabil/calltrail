import { Node, SyntaxKind } from 'ts-morph';
import type { ClassDeclaration } from 'ts-morph';
import type { SymbolKind } from '../graph/index.js';
import { isFunctionLiteral, unwrap } from './syntax.js';
import type { FunctionLiteral } from './syntax.js';

/** A piece of code that gets an entry of its own in the graph. */
export interface SymbolShape {
  kind: SymbolKind;
  /** Qualified name: `f`, `Cls.method`, `api.users.load`. */
  name: string;
  /** Calls inside this node belong to the symbol. */
  body: Node;
  /** The lines to show, for example the whole `const f = …` statement. */
  range: Node;
}

const kindOf = (fn: FunctionLiteral): SymbolKind => (Node.isArrowFunction(fn) ? 'arrow' : 'function');

const functionIn = (value: Node | undefined): FunctionLiteral | undefined => {
  const inner = value && unwrap(value);
  return isFunctionLiteral(inner) ? inner : undefined;
};

const className = (cls: Node | undefined): string | undefined => {
  if (!Node.isClassDeclaration(cls)) return undefined;
  return cls.getName();
};

function memberShape(node: Node, owner: string | undefined, fn: Node | undefined, kind: SymbolKind): SymbolShape | undefined {
  if (!owner || !fn || !(Node.isMethodDeclaration(node) || Node.isPropertyDeclaration(node))) return undefined;
  return { kind, name: `${owner}.${node.getName()}`, body: fn, range: node };
}

/** The entry a node stands for, if it is one. Overloads, abstract methods and `declare` have no body to read. */
export function shapeOf(node: Node): SymbolShape | undefined {
  if (Node.isFunctionDeclaration(node)) {
    const name = node.getName();
    return name && node.hasBody() ? { kind: 'function', name, body: node, range: node } : undefined;
  }
  if (Node.isClassDeclaration(node)) return classShape(node);
  if (Node.isConstructorDeclaration(node)) {
    const owner = className(node.getParent());
    return owner && node.hasBody() ? { kind: 'constructor', name: `${owner}.constructor`, body: node, range: node } : undefined;
  }
  if (Node.isMethodDeclaration(node)) {
    return memberShape(node, className(node.getParent()), node.hasBody() ? node : undefined, 'method');
  }
  if (Node.isPropertyDeclaration(node)) {
    const fn = functionIn(node.getInitializer());
    return fn && memberShape(node, className(node.getParent()), fn, kindOf(fn));
  }
  if (Node.isVariableDeclaration(node)) {
    const fn = functionIn(node.getInitializer());
    if (!fn || !Node.isIdentifier(node.getNameNode())) return undefined;
    return { kind: kindOf(fn), name: node.getName(), body: fn, range: node.getVariableStatement() ?? node };
  }
  if (Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
    // `app.set = function () {}`, `exports.start = () => {}`: a function stored on a property.
    const target = node.getLeft();
    const fn = functionIn(node.getRight());
    if (!fn || !Node.isPropertyAccessExpression(target)) return undefined;
    const statement = node.getParent();
    return { kind: kindOf(fn), name: target.getText(), body: fn, range: Node.isExpressionStatement(statement) ? statement : node };
  }
  return undefined;
}

function classShape(cls: ClassDeclaration): SymbolShape | undefined {
  const name = className(cls);
  return name && !cls.isAmbient() ? { kind: 'class', name, body: cls, range: cls } : undefined;
}
