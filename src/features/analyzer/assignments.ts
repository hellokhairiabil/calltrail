import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile, Symbol } from 'ts-morph';
import { unwrap } from './syntax.js';

/** A place where a variable, or a member of an object, gets a new value. */
export interface Write {
  name: string;
  /** The left side, `x` or `a.x`. In JavaScript this node can be the declaration itself. */
  target: Node;
  /** What TypeScript calls the left side, if it knows. */
  symbol(): Symbol | undefined;
}

const isAssignment = (operator: SyntaxKind): boolean => operator >= SyntaxKind.FirstAssignment && operator <= SyntaxKind.LastAssignment;

/** Every variable and property a left side writes to, looking inside `[a, { b: c.d }] = …`. */
function* targetsOf(left: Node): Generator<Write> {
  const target = unwrap(left);
  if (Node.isArrayLiteralExpression(target)) {
    for (const element of target.getElements()) yield* targetsOf(element);
  } else if (Node.isObjectLiteralExpression(target)) {
    for (const property of target.getProperties()) {
      if (Node.isShorthandPropertyAssignment(property)) {
        yield { name: property.getName(), target: property, symbol: () => property.getValueSymbol() };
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
    yield { name: target.getText(), target, symbol: () => target.getSymbol() };
  } else if (Node.isPropertyAccessExpression(target)) {
    yield { name: target.getName(), target, symbol: () => target.getNameNode().getSymbol() };
  }
}

/** Every write in a file, but not the variables that are given a value where they are declared. */
export function* writesIn(file: SourceFile): Generator<Write> {
  for (const node of file.forEachDescendantAsArray()) {
    if (Node.isBinaryExpression(node) && isAssignment(node.getOperatorToken().getKind())) yield* targetsOf(node.getLeft());
    else if ((Node.isForOfStatement(node) || Node.isForInStatement(node)) && Node.isExpression(node.getInitializer())) yield* targetsOf(node.getInitializer());
  }
}
