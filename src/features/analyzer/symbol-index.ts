import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import type { SymbolInfo, SymbolKind } from '../graph/index.js';
import { relativePosix, toPosix } from './paths.js';
import { textOf } from './text.js';

export interface SymbolIndex {
  /** Every symbol, including `<module>` pseudo-symbols once they have been requested. */
  readonly symbols: SymbolInfo[];
  readonly byId: Map<string, SymbolInfo>;
  /** Lookup by where the symbol's name is declared, see {@link nameKey}. */
  readonly byNameKey: Map<string, SymbolInfo>;
  /** Lookup by the node whose subtree belongs to the symbol. */
  readonly byBody: Map<Node, SymbolInfo>;
  /** Ids of functions stored on a property that is assigned more than once in its file. */
  readonly ambiguous: Set<string>;
  /** The pseudo-symbol that owns top-level statements of a file. Created on first use. */
  moduleSymbol(sf: SourceFile): SymbolInfo;
}

/** Key that identifies a declaration by file and the start offset of its name. */
export const nameKey = (file: string, start: number): string => `${file}:${start}`;

export function indexSymbols(files: SourceFile[], root: string): SymbolIndex {
  const symbols: SymbolInfo[] = [];
  const byId = new Map<string, SymbolInfo>();
  const byNameKey = new Map<string, SymbolInfo>();
  const byBody = new Map<Node, SymbolInfo>();
  const modules = new Map<string, SymbolInfo>();
  const assignedTo = new Map<string, string[]>();
  const ambiguous = new Set<string>();

  const add = (
    sf: SourceFile,
    kind: SymbolKind,
    qualified: string,
    nameNode: Node,
    bodyNode: Node,
    rangeNode: Node,
  ): SymbolInfo => {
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
    byNameKey.set(nameKey(toPosix(sf.getFilePath()), nameNode.getStart()), info);
    byBody.set(bodyNode, info);
    return info;
  };

  for (const sf of files) {
    sf.forEachDescendant((node) => {
      if (Node.isFunctionDeclaration(node)) {
        const nameNode = node.getNameNode();
        if (nameNode) add(sf, 'function', nameNode.getText(), nameNode, node, node);
      } else if (Node.isClassDeclaration(node)) {
        const nameNode = node.getNameNode();
        if (nameNode) add(sf, 'class', nameNode.getText(), nameNode, node, node);
      } else if (Node.isMethodDeclaration(node)) {
        const cls = node.getParent();
        if (Node.isClassDeclaration(cls) && cls.getName()) {
          const nameNode = node.getNameNode();
          add(sf, 'method', `${cls.getName()}.${nameNode.getText()}`, nameNode, node, node);
        }
      } else if (Node.isConstructorDeclaration(node)) {
        const cls = node.getParent();
        const keyword = node.getFirstChildByKind(SyntaxKind.ConstructorKeyword);
        if (Node.isClassDeclaration(cls) && cls.getName() && keyword) {
          add(sf, 'constructor', `${cls.getName()}.constructor`, keyword, node, node);
        }
      } else if (Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
        // `app.set = function () {}`, `exports.start = () => {}`: a function stored on a property.
        const left = node.getLeft();
        const right = node.getRight();
        if (Node.isPropertyAccessExpression(left) && (Node.isArrowFunction(right) || Node.isFunctionExpression(right))) {
          const statement = node.getParent();
          const range = Node.isExpressionStatement(statement) ? statement : node;
          const info = add(sf, Node.isArrowFunction(right) ? 'arrow' : 'function', textOf(left), left.getNameNode(), right, range);
          const slot = `${info.file}#${info.name}`;
          const same = [...(assignedTo.get(slot) ?? []), info.id];
          assignedTo.set(slot, same);
          if (same.length > 1) for (const sibling of same) ambiguous.add(sibling);
          // TypeScript points a call at the function's own name when it has one, at the property otherwise.
          const ownName = Node.isFunctionExpression(right) ? right.getNameNode() : undefined;
          if (ownName) byNameKey.set(nameKey(toPosix(sf.getFilePath()), ownName.getStart()), info);
        }
      } else if (Node.isVariableDeclaration(node)) {
        const init = node.getInitializer();
        const nameNode = node.getNameNode();
        if (
          init &&
          (Node.isArrowFunction(init) || Node.isFunctionExpression(init)) &&
          Node.isIdentifier(nameNode)
        ) {
          add(sf, 'arrow', nameNode.getText(), nameNode, init, node.getVariableStatement() ?? node);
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

  return { symbols, byId, byNameKey, byBody, ambiguous, moduleSymbol };
}
