import { Node, SyntaxKind } from 'ts-morph';
import type { ClassDeclaration, MethodDeclaration, ObjectLiteralExpression, PropertyAssignment, PropertyDeclaration } from 'ts-morph';
import type { SymbolKind } from '../graph/index.js';
import { isFunctionLiteral, propertyKey, unwrap, wrapperOf } from './syntax.js';
import type { FunctionLiteral } from './syntax.js';
import { wrappedFunction } from './wrappers.js';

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

/** What a nameless default export is called, which is also how other files import it. */
const DEFAULT = 'default';

const kindOf = (fn: FunctionLiteral): SymbolKind => (Node.isArrowFunction(fn) ? 'arrow' : 'function');

/** A function as a variable or property holds it, possibly inside wrappers such as `memo(…)`. */
type HeldFunction = Pick<SymbolShape, 'kind' | 'body'>;

/**
 * The function a value holds. `isOnItsOwn` says that no function surrounds it. There a wrapper belongs to
 * the entry as well, and any wrapper counts if its result can be called. Inside a function only wrappers
 * that give the function back do: for `const stop = listen(() => { … })` the code between the braces is
 * better read as part of the function around it.
 */
const functionIn = (value: Node | undefined, isOnItsOwn: boolean): HeldFunction | undefined => {
  const inner = value && unwrap(value);
  if (isFunctionLiteral(inner)) return { kind: kindOf(inner), body: inner };
  const wrapped = Node.isCallExpression(inner) ? wrappedFunction(inner) : undefined;
  if (!inner || !wrapped) return undefined;
  if (isOnItsOwn && (wrapped.handedBack || inner.getType().getCallSignatures().length > 0)) return { kind: kindOf(wrapped.fn), body: inner };
  return wrapped.handedBack ? { kind: kindOf(wrapped.fn), body: wrapped.fn } : undefined;
};

const isTopLevel = (statement: Node | undefined): boolean => {
  const parent = statement?.getParent();
  return Node.isSourceFile(parent) || Node.isModuleBlock(parent);
};

const className = (cls: Node | undefined): string | undefined => {
  if (!Node.isClassDeclaration(cls)) return undefined;
  return cls.getName() ?? (cls.isDefaultExport() ? DEFAULT : undefined);
};

/**
 * The path that reaches an object from the top level of its file, such as `api.users`. Objects inside a
 * function have none: their members are read as part of that function.
 */
function pathOf(object: ObjectLiteralExpression): string | undefined {
  const holder = wrapperOf(object);
  if (Node.isPropertyAssignment(holder)) {
    const outer = pathOf(holder.getParentIfKindOrThrow(SyntaxKind.ObjectLiteralExpression));
    return outer && `${outer}.${propertyKey(holder) ?? holder.getName()}`;
  }
  if (Node.isVariableDeclaration(holder)) return isTopLevel(holder.getVariableStatement()) && Node.isIdentifier(holder.getNameNode()) ? holder.getName() : undefined;
  if (Node.isExportAssignment(holder)) return DEFAULT;
  if (!Node.isBinaryExpression(holder) || holder.getOperatorToken().getKind() !== SyntaxKind.EqualsToken) return undefined;
  const target = holder.getLeft();
  return isTopLevel(holder.getParent()) && Node.isPropertyAccessExpression(target) ? target.getText() : undefined;
}

type Member = MethodDeclaration | PropertyDeclaration | PropertyAssignment;

const memberShape = (member: Member, owner: string | undefined, held: HeldFunction | undefined): SymbolShape | undefined =>
  owner !== undefined && held ? { ...held, name: `${owner}.${propertyKey(member) ?? member.getName()}`, range: member } : undefined;

/** The entry a node stands for, if it is one. Overloads, abstract methods and `declare` have no body to read. */
export function shapeOf(node: Node): SymbolShape | undefined {
  if (Node.isFunctionDeclaration(node)) {
    const name = node.getName() ?? DEFAULT;
    return node.hasBody() ? { kind: 'function', name, body: node, range: node } : undefined;
  }
  if (Node.isClassDeclaration(node)) return classShape(node);
  if (Node.isConstructorDeclaration(node)) {
    const owner = className(node.getParent());
    return owner && node.hasBody() ? { kind: 'constructor', name: `${owner}.constructor`, body: node, range: node } : undefined;
  }
  if (Node.isMethodDeclaration(node)) {
    const parent = node.getParent();
    const owner = Node.isObjectLiteralExpression(parent) ? pathOf(parent) : className(parent);
    return node.hasBody() ? memberShape(node, owner, { kind: 'method', body: node }) : undefined;
  }
  if (Node.isPropertyDeclaration(node)) {
    return memberShape(node, className(node.getParent()), functionIn(node.getInitializer(), true));
  }
  if (Node.isPropertyAssignment(node)) {
    const owner = pathOf(node.getParentIfKindOrThrow(SyntaxKind.ObjectLiteralExpression));
    return owner ? memberShape(node, owner, functionIn(node.getInitializer(), true)) : undefined;
  }
  if (Node.isVariableDeclaration(node)) {
    const statement = node.getVariableStatement();
    const held = Node.isIdentifier(node.getNameNode()) ? functionIn(node.getInitializer(), isTopLevel(statement)) : undefined;
    return held && { ...held, name: node.getName(), range: statement ?? node };
  }
  if (Node.isExportAssignment(node)) {
    const held = functionIn(node.getExpression(), true);
    return held && { ...held, name: DEFAULT, range: node };
  }
  if (Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
    // `app.set = function () {}`, `exports.start = () => {}`: a function stored on a property.
    const target = node.getLeft();
    const statement = node.getParent();
    const held = Node.isPropertyAccessExpression(target) ? functionIn(node.getRight(), isTopLevel(statement)) : undefined;
    return held && { ...held, name: target.getText(), range: Node.isExpressionStatement(statement) ? statement : node };
  }
  return undefined;
}

function classShape(cls: ClassDeclaration): SymbolShape | undefined {
  const name = className(cls);
  return name && !cls.isAmbient() ? { kind: 'class', name, body: cls, range: cls } : undefined;
}
