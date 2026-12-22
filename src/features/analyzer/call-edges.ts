import { Node, SyntaxKind } from 'ts-morph';
import type { Identifier, SourceFile } from 'ts-morph';
import type { Edge, EdgeKind, SymbolInfo } from '../graph/index.js';
import { relativePosix } from './paths.js';
import type { Resolver } from './call-resolution.js';
import type { SymbolIndex } from './symbol-index.js';
import { textOf } from './text.js';

const MAX_CALLEE_TEXT = 80;

const truncate = (s: string): string =>
  s.length > MAX_CALLEE_TEXT ? `${s.slice(0, MAX_CALLEE_TEXT - 1)}…` : s;

/** The name being called: `f` in `f()`, `m` in `a.b.m()`. Undefined for computed callees. */
const calleeName = (expr: Node): Identifier | undefined => {
  if (Node.isIdentifier(expr)) return expr;
  if (Node.isPropertyAccessExpression(expr)) {
    const name = expr.getNameNode();
    return Node.isIdentifier(name) ? name : undefined;
  }
  if (Node.isParenthesizedExpression(expr)) return calleeName(expr.getExpression());
  return undefined;
};

/** `require('x')` and `import('x')` load modules, they are not calls worth tracing. */
const isModuleLoad = (node: Node): boolean => {
  if (!Node.isCallExpression(node)) return false;
  const expr = node.getExpression();
  if (expr.getKind() === SyntaxKind.ImportKeyword) return true;
  const args = node.getArguments();
  return (
    Node.isIdentifier(expr) &&
    expr.getText() === 'require' &&
    args.length === 1 &&
    Node.isStringLiteral(args[0]!)
  );
};

/** Walks every file and records one edge per call site, plus callbacks passed by reference. */
export function collectEdges(
  files: SourceFile[],
  index: SymbolIndex,
  resolver: Resolver,
  root: string,
): Edge[] {
  const edges: Edge[] = [];

  const recordCall = (node: Node, current: SymbolInfo | undefined, sf: SourceFile): void => {
    if (!Node.isCallExpression(node) && !Node.isNewExpression(node)) return;
    if (isModuleLoad(node)) return;
    const expr = node.getExpression();
    if (expr.getKind() === SyntaxKind.SuperKeyword) return;

    const from = current ?? index.moduleSymbol(sf);
    const file = relativePosix(root, sf.getFilePath());
    const line = node.getStartLineNumber();
    const kind: EdgeKind = Node.isNewExpression(node) ? 'new' : 'call';
    const callee = truncate(textOf(expr));

    const name = calleeName(expr);
    const resolved = name ? resolver.resolve(name) : { symbols: [], external: false };

    if (resolved.symbols.length > 0) {
      for (const target of resolved.symbols) {
        edges.push({ from: from.id, to: target.id, callee, kind, resolution: 'resolved', file, line });
      }
    } else {
      edges.push({
        from: from.id,
        to: null,
        callee,
        kind,
        resolution: resolved.external ? 'external' : 'unresolved',
        file,
        line,
      });
    }

    // Functions passed by reference (`list.map(normalize)`) are calls in spirit.
    for (const arg of node.getArguments()) {
      const argName = Node.isIdentifier(arg)
        ? arg
        : Node.isPropertyAccessExpression(arg)
          ? arg.getNameNode()
          : undefined;
      if (!argName || !Node.isIdentifier(argName)) continue;
      for (const target of resolver.resolve(argName).symbols) {
        if (target.kind === 'class' || target.kind === 'module') continue;
        edges.push({
          from: from.id,
          to: target.id,
          callee: truncate(textOf(arg)),
          kind: 'callback',
          resolution: 'resolved',
          file,
          line: arg.getStartLineNumber(),
        });
      }
    }
  };

  const visit = (node: Node, current: SymbolInfo | undefined, sf: SourceFile): void => {
    const owner = index.byBody.get(node) ?? current;
    recordCall(node, owner, sf);
    node.forEachChild((child) => visit(child, owner, sf));
  };

  for (const sf of files) visit(sf, undefined, sf);
  return edges;
}
