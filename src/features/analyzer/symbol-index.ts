import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import type { SymbolInfo, SymbolKind } from '../graph/index.js';
import { relativePosix, toPosix } from './paths.js';

export interface SymbolIndex {
  /** Every symbol, including `<module>` pseudo-symbols once they have been requested. */
  readonly symbols: SymbolInfo[];
  readonly byId: Map<string, SymbolInfo>;
  /** Lookup by where the symbol's name is declared, see {@link nameKey}. */
  readonly byNameKey: Map<string, SymbolInfo>;
  /** Lookup by the node whose subtree belongs to the symbol. */
  readonly byBody: Map<Node, SymbolInfo>;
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

  const add = (
    sf: SourceFile,
    kind: SymbolKind,
    qualified: string,
    nameNode: Node,
    bodyNode: Node,
    rangeNode: Node,
  ): void => {
    const file = relativePosix(root, sf.getFilePath());
    const line = rangeNode.getStartLineNumber();
    let id = `${file}#${qualified}`;
    if (byId.has(id)) id = `${id}@${line}`;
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

  return { symbols, byId, byNameKey, byBody, moduleSymbol };
}
