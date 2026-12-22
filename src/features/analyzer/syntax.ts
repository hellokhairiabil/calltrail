import { Node, SyntaxKind } from 'ts-morph';
import type {
  ArrowFunction,
  CallExpression,
  ClassDeclaration,
  ClassExpression,
  FunctionDeclaration,
  FunctionExpression,
  MethodDeclaration,
  ObjectLiteralElementLike,
  PropertyDeclaration,
  SpreadAssignment,
  StringLiteral,
  Symbol,
} from 'ts-morph';

export type FunctionLiteral = ArrowFunction | FunctionExpression;
export type FunctionNode = FunctionLiteral | FunctionDeclaration | MethodDeclaration;

export const isFunctionLiteral = (node: Node | undefined): node is FunctionLiteral =>
  Node.isArrowFunction(node) || Node.isFunctionExpression(node);

export type ClassNode = ClassDeclaration | ClassExpression;

export const isClassNode = (node: Node | undefined): node is ClassNode => Node.isClassDeclaration(node) || Node.isClassExpression(node);

export const isFunctionNode = (node: Node | undefined): node is FunctionNode =>
  isFunctionLiteral(node) || Node.isFunctionDeclaration(node) || Node.isMethodDeclaration(node);

/** The expression inside parentheses and type-only syntax (`as T`, `!`), none of which exists at run time. */
export function unwrap(node: Node): Node {
  let inner = node;
  while (
    Node.isParenthesizedExpression(inner) ||
    Node.isAsExpression(inner) ||
    Node.isSatisfiesExpression(inner) ||
    Node.isTypeAssertion(inner) ||
    Node.isNonNullExpression(inner)
  ) {
    inner = inner.getExpression();
  }
  return inner;
}

/** The node around parentheses and type-only syntax, the opposite of `unwrap`. */
export function wrapperOf(node: Node): Node | undefined {
  let outer = node.getParent();
  while (outer && unwrap(outer) !== outer) outer = outer.getParent();
  return outer;
}

/** The name of a property or method as it is used, without quotes. Undefined for `[computed]` names. */
export function propertyKey(property: Exclude<ObjectLiteralElementLike, SpreadAssignment> | PropertyDeclaration): string | undefined {
  const key = property.getNameNode();
  if (Node.isComputedPropertyName(key)) return undefined;
  return Node.isStringLiteral(key) || Node.isNoSubstitutionTemplateLiteral(key) ? key.getLiteralText() : key.getText();
}

/** The value a variable starts with. For `const { a: [b] } = x`, that of `b` is `x`. */
export function initializerOf(declaration: Node): Node | undefined {
  let node = declaration;
  while (Node.isBindingElement(node)) node = node.getParent().getParent();
  return Node.isVariableDeclaration(node) ? node.getInitializer() : undefined;
}

/** The symbol a name stands for, with imports and re-exports followed to where it is declared. */
export function symbolOf(name: Node): Symbol | undefined {
  const symbol = name.getSymbol();
  return symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;
}

export const isDynamicImport = (call: CallExpression): boolean => call.getExpression().getKind() === SyntaxKind.ImportKeyword;

/** The `'./x'` in `require('./x')` and `import('./x')`, or undefined for any other call. */
export function loadedModule(call: CallExpression): StringLiteral | undefined {
  const callee = call.getExpression();
  const [specifier, ...rest] = call.getArguments();
  const loads = isDynamicImport(call) || (Node.isIdentifier(callee) && callee.getText() === 'require' && rest.length === 0);
  return loads && Node.isStringLiteral(specifier) ? specifier : undefined;
}
