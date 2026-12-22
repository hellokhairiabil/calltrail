import { Node } from 'ts-morph';
import type { ObjectLiteralExpression } from 'ts-morph';
import { propertyKey, unwrap, wrapperOf } from './syntax.js';

/** The property an object literal ends up with, or undefined when a spread or computed key may decide it. */
export function ownProperty(object: ObjectLiteralExpression, name: string): Node | undefined {
  // The last one wins, so look from the end and stop at anything that could define any name.
  for (const property of [...object.getProperties()].reverse()) {
    const key = Node.isSpreadAssignment(property) ? undefined : propertyKey(property);
    if (key === undefined) return undefined;
    if (key === name) return property;
  }
  return undefined;
}

/**
 * True when an object literal stays the object it is written as. One that is an argument, as in
 * `mix({ a() { this.b() } })`, may have its methods copied to another object, and `this` with them.
 */
export function isUsedAsWritten(object: Node): boolean {
  const parent = wrapperOf(object);
  if (Node.isPropertyAssignment(parent)) return isUsedAsWritten(parent.getParent());
  return (
    Node.isVariableDeclaration(parent) ||
    Node.isReturnStatement(parent) ||
    Node.isExportAssignment(parent) ||
    Node.isArrowFunction(parent) ||
    (Node.isBinaryExpression(parent) && unwrap(parent.getRight()) === object)
  );
}
