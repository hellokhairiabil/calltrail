import { Node, SyntaxKind } from 'ts-morph';
import { initializerOf, isDynamicImport, loadedModule, unwrap } from './syntax.js';

export interface Import {
  /** The module as written: `react`, `@/lib/api`. */
  module: string;
  /** The exported name, `default` for a default import, or `*` for the module as a whole. */
  name: string;
}

const WHOLE_MODULE = '*';

const requiredModule = (value: Node): string | undefined =>
  Node.isCallExpression(value) && !isDynamicImport(value) ? loadedModule(value)?.getLiteralText() : undefined;

/** Where the value of an expression is imported from: `memo`, `React.memo` and `require('react').memo` alike. */
export function importOf(expression: Node): Import | undefined {
  const node = unwrap(expression);
  const required = requiredModule(node);
  if (required !== undefined) return { module: required, name: WHOLE_MODULE };
  if (Node.isPropertyAccessExpression(node)) {
    const owner = importOf(node.getExpression());
    return owner && (owner.name === WHOLE_MODULE || owner.name === 'default') ? { module: owner.module, name: node.getName() } : undefined;
  }
  const declaration = Node.isIdentifier(node) ? node.getSymbol()?.getDeclarations()[0] : undefined;
  if (!declaration) return undefined;

  const statement = declaration.getFirstAncestorByKind(SyntaxKind.ImportDeclaration);
  if (statement) {
    const name = Node.isImportSpecifier(declaration) ? declaration.getName() : Node.isImportClause(declaration) ? 'default' : WHOLE_MODULE;
    return { module: statement.getModuleSpecifierValue(), name };
  }
  const initializer = initializerOf(declaration);
  const module = initializer && requiredModule(unwrap(initializer));
  if (module === undefined) return undefined;
  return { module, name: Node.isBindingElement(declaration) ? (declaration.getPropertyNameNode() ?? declaration.getNameNode()).getText() : WHOLE_MODULE };
}
