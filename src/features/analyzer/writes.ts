import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile, Symbol } from 'ts-morph';
import { unwrap } from './syntax.js';

export interface Writes {
  /** True when anything besides `declaration` assigns to the variable or property, in any file. */
  isRewritten(symbol: Symbol, declaration: Node): boolean;
}

interface Write {
  /** The left side, `x` or `a.x`. In JavaScript this node can be the declaration itself. */
  target: Node;
  symbol(): Symbol | undefined;
}

const isAssignment = (node: Node): boolean => {
  if (!Node.isBinaryExpression(node)) return false;
  const operator = node.getOperatorToken().getKind();
  return operator >= SyntaxKind.FirstAssignment && operator <= SyntaxKind.LastAssignment;
};

/** Every variable and property a left side writes to, looking inside `[a, { b: c.d }] = …`. */
function* targetsOf(left: Node): Generator<Write & { name: string }> {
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

const sameSymbol = (a: Symbol, b: Symbol): boolean => {
  if (a === b) return true;
  const declaration = a.getValueDeclaration();
  return declaration !== undefined && declaration === b.getValueDeclaration();
};

/** Finds assignments, so a name that is written after its declaration is never taken for a constant. */
export function trackWrites(files: SourceFile[]): Writes {
  const collect = (): Map<string, Write[]> => {
    const byName = new Map<string, Write[]>();
    const add = (left: Node): void => {
      for (const write of targetsOf(left)) {
        const known = byName.get(write.name);
        if (known) known.push(write);
        else byName.set(write.name, [write]);
      }
    };
    for (const sf of files) {
      sf.forEachDescendant((node) => {
        if (Node.isBinaryExpression(node) && isAssignment(node)) add(node.getLeft());
        else if ((Node.isForOfStatement(node) || Node.isForInStatement(node)) && Node.isExpression(node.getInitializer())) add(node.getInitializer());
      });
    }
    return byName;
  };

  let writes: Map<string, Write[]> | undefined;
  return {
    isRewritten(symbol, declaration) {
      writes ??= collect();
      return (writes.get(symbol.getName()) ?? []).some((write) => {
        if (write.target === declaration || write.target.getParent() === declaration) return false;
        const written = write.symbol();
        return written !== undefined && sameSymbol(written, symbol);
      });
    },
  };
}
