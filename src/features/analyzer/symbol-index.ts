import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import type { SymbolInfo, SymbolKind } from '../graph/index.js';
import { relativePosix } from './paths.js';
import { isFunctionLiteral, unwrap } from './syntax.js';

export interface SymbolIndex {
  /** Every symbol, including `<module>` pseudo-symbols once they have been requested. */
  readonly symbols: SymbolInfo[];
  readonly byId: Map<string, SymbolInfo>;
  /** Lookup by the function or class whose subtree belongs to the symbol. */
  readonly byBody: Map<Node, SymbolInfo>;
  /** The pseudo-symbol that owns top-level statements of a file. Created on first use. */
  moduleSymbol(sf: SourceFile): SymbolInfo;
}

export function indexSymbols(files: SourceFile[], root: string): SymbolIndex {
  const symbols: SymbolInfo[] = [];
  const byId = new Map<string, SymbolInfo>();
  const byBody = new Map<Node, SymbolInfo>();
  const modules = new Map<string, SymbolInfo>();

  const add = (sf: SourceFile, kind: SymbolKind, qualified: string, bodyNode: Node, rangeNode: Node): void => {
    const file = relativePosix(root, sf.getFilePath());
    const line = rangeNode.getStartLineNumber();
    const base = `${file}#${qualified}`;
    let id = base;
    // The same name can repeat, even on one line, so keep asking until the id is free.
    for (let n = 1; byId.has(id); n += 1) id = n === 1 ? `${base}@${line}` : `${base}@${line}#${n}`;
    const info: SymbolInfo = {
      id,
      name: qualified,
      kind,
      file,
      line,
      endLine: rangeNode.getEndLineNumber(),
    };
    symbols.push(info);
    byId.set(id, info);
    byBody.set(bodyNode, info);
  };

  // Overload signatures, abstract methods and `declare` have no body, so there is nothing to read there.
  for (const sf of files) {
    sf.forEachDescendant((node) => {
      if (Node.isFunctionDeclaration(node)) {
        const name = node.getName();
        if (name && node.hasBody()) add(sf, 'function', name, node, node);
      } else if (Node.isClassDeclaration(node)) {
        const name = node.getName();
        if (name && !node.isAmbient()) add(sf, 'class', name, node, node);
      } else if (Node.isMethodDeclaration(node)) {
        const cls = node.getParent();
        if (Node.isClassDeclaration(cls) && cls.getName() && node.hasBody()) add(sf, 'method', `${cls.getName()}.${node.getName()}`, node, node);
      } else if (Node.isConstructorDeclaration(node)) {
        const cls = node.getParent();
        if (Node.isClassDeclaration(cls) && cls.getName() && node.hasBody()) add(sf, 'constructor', `${cls.getName()}.constructor`, node, node);
      } else if (Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
        // `app.set = function () {}`, `exports.start = () => {}`: a function stored on a property.
        const left = node.getLeft();
        const right = unwrap(node.getRight());
        if (Node.isPropertyAccessExpression(left) && isFunctionLiteral(right)) {
          const statement = node.getParent();
          const range = Node.isExpressionStatement(statement) ? statement : node;
          add(sf, Node.isArrowFunction(right) ? 'arrow' : 'function', left.getText(), right, range);
        }
      } else if (Node.isVariableDeclaration(node)) {
        const initializer = node.getInitializer();
        const init = initializer && unwrap(initializer);
        if (isFunctionLiteral(init) && Node.isIdentifier(node.getNameNode())) {
          add(sf, 'arrow', node.getName(), init, node.getVariableStatement() ?? node);
        }
      }
    });
  }

  const moduleSymbol = (sf: SourceFile): SymbolInfo => {
    const file = relativePosix(root, sf.getFilePath());
    let sym = modules.get(file);
    if (!sym) {
      sym = {
        id: `${file}#<module>`,
        name: '<module>',
        kind: 'module',
        file,
        line: 1,
        endLine: sf.getEndLineNumber(),
      };
      modules.set(file, sym);
      symbols.push(sym);
      byId.set(sym.id, sym);
    }
    return sym;
  };

  return { symbols, byId, byBody, moduleSymbol };
}
