import { Node, SyntaxKind } from 'ts-morph';
import type { CallExpression, SourceFile, Symbol } from 'ts-morph';
import { isFunctionLiteral, propertyKey, unwrap } from './syntax.js';

/** A place where a variable, or a member of an object, gets a new value. */
export interface Write {
  name: string;
  /** What holds the new value: the left side `x` or `a.x`, or a property that is copied to another object. */
  target: Node;
  /** What TypeScript calls the left side, if it knows. */
  symbol(): Symbol | undefined;
  /** The object that gets the member. A variable has none. */
  owner?: Node;
  /** True when the new value is known to be a function. */
  isFunction(): boolean;
}

const isAssignment = (operator: SyntaxKind): boolean => operator >= SyntaxKind.FirstAssignment && operator <= SyntaxKind.LastAssignment;

const holdsFunction = (value: Node | undefined): boolean =>
  value !== undefined && (isFunctionLiteral(unwrap(value)) || value.getType().getCallSignatures().length > 0);

const unknown = (): undefined => undefined;

/** Every variable and property a left side writes to, looking inside `[a, { b: c.d }] = …`. */
function* targetsOf(left: Node, value?: Node): Generator<Write> {
  const target = unwrap(left);
  const isFunction = (): boolean => holdsFunction(value);
  if (Node.isArrayLiteralExpression(target)) {
    for (const element of target.getElements()) yield* targetsOf(element);
  } else if (Node.isObjectLiteralExpression(target)) {
    for (const property of target.getProperties()) {
      if (Node.isShorthandPropertyAssignment(property)) {
        yield { name: property.getName(), target: property, symbol: () => property.getValueSymbol(), isFunction };
      } else if (Node.isPropertyAssignment(property)) {
        const inner = property.getInitializer();
        if (inner) yield* targetsOf(inner);
      } else if (Node.isSpreadAssignment(property)) {
        yield* targetsOf(property.getExpression());
      }
    }
  } else if (Node.isSpreadElement(target)) {
    yield* targetsOf(target.getExpression());
  } else if (Node.isBinaryExpression(target)) {
    yield* targetsOf(target.getLeft()); // `[a = 1] = …`
  } else if (Node.isIdentifier(target)) {
    yield { name: target.getText(), target, symbol: () => target.getSymbol(), isFunction };
  } else if (Node.isPropertyAccessExpression(target)) {
    yield { name: target.getName(), target, symbol: () => target.getNameNode().getSymbol(), owner: target.getExpression(), isFunction };
  } else if (Node.isElementAccessExpression(target)) {
    const key = target.getArgumentExpression();
    if (Node.isStringLiteral(key)) yield { name: key.getLiteralText(), target, symbol: unknown, owner: target.getExpression(), isFunction };
  }
}

/** The members that `source` brings along when it is copied to `owner`. */
function* copiesOf(source: Node, owner: Node): Generator<Write> {
  if (Node.isObjectLiteralExpression(source)) {
    for (const property of source.getProperties()) {
      const name = Node.isSpreadAssignment(property) ? undefined : propertyKey(property);
      if (name !== undefined) yield { name, target: property, symbol: unknown, owner, isFunction: () => holdsFunction(property) };
    }
    return;
  }
  for (const member of source.getType().getProperties()) {
    const [declaration] = member.getDeclarations();
    const isFunction = (): boolean => member.getTypeAtLocation(source).getCallSignatures().length > 0;
    if (declaration) yield { name: member.getName(), target: declaration, symbol: unknown, owner, isFunction };
  }
}

/** The members that `Object.assign(o, x)`, `Object.defineProperty(o, 'm', …)` and `Reflect.set(o, 'm', …)` write. */
function* definedBy(call: CallExpression): Generator<Write> {
  const callee = call.getExpression();
  if (!Node.isPropertyAccessExpression(callee) || !/^(Object|Reflect)$/.test(callee.getExpression().getText())) return;
  const [owner, ...rest] = call.getArguments();
  if (!owner) return;
  if (/^(assign|defineProperties)$/.test(callee.getName())) {
    for (const source of rest) yield* copiesOf(unwrap(source), owner);
  } else if (/^(defineProperty|set)$/.test(callee.getName())) {
    const [key] = rest;
    // Nobody takes the long way for plain data, so expect a function.
    if (Node.isStringLiteral(key)) yield { name: key.getLiteralText(), target: key, symbol: unknown, owner, isFunction: () => true };
  }
}

/** Every write in a file, but not the variables that are given a value where they are declared. */
export function* writesIn(file: SourceFile): Generator<Write> {
  for (const node of file.forEachDescendantAsArray()) {
    if (Node.isBinaryExpression(node) && isAssignment(node.getOperatorToken().getKind())) yield* targetsOf(node.getLeft(), node.getRight());
    else if (Node.isCallExpression(node)) yield* definedBy(node);
    else if ((Node.isForOfStatement(node) || Node.isForInStatement(node)) && Node.isExpression(node.getInitializer())) yield* targetsOf(node.getInitializer());
  }
}
