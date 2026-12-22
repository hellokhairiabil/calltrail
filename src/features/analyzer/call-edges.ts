import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import type { Edge, EdgeKind, SymbolInfo } from '../graph/index.js';
import { relativePosix } from './paths.js';
import type { Resolver } from './call-resolution.js';
import type { SymbolIndex } from './symbol-index.js';
import { isDynamicImport, isFunctionLiteral, loadedModule, unwrap } from './syntax.js';

const MAX_CALLEE_TEXT = 80;

const truncate = (s: string): string =>
  s.length > MAX_CALLEE_TEXT ? `${s.slice(0, MAX_CALLEE_TEXT - 1)}…` : s;

/** `require('x')` and `import('x')` load modules, they are not calls worth tracing. */
const isModuleLoad = (node: Node): boolean => Node.isCallExpression(node) && (isDynamicImport(node) || loadedModule(node) !== undefined);

/** `(() => { … })()` and `(function () { … }).call(this)` run a function right where it is written. */
const isRunInPlace = (callee: Node): boolean => {
  const target = unwrap(callee);
  const isInvoker = Node.isPropertyAccessExpression(target) && (target.getName() === 'call' || target.getName() === 'apply');
  return isFunctionLiteral(isInvoker ? unwrap(target.getExpression()) : target);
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
    const callee = truncate(expr.getText());

    if (!isRunInPlace(expr)) {
      const target = resolver.resolve(expr, kind);
      const to = target.resolution === 'resolved' ? target.symbol.id : null;
      edges.push({ from: from.id, to, callee, kind, resolution: target.resolution, file, line });
    }

    // Functions passed by reference (`list.map(normalize)`) are calls in spirit.
    for (const arg of node.getArguments()) {
      if (!Node.isIdentifier(arg) && !Node.isPropertyAccessExpression(arg)) continue;
      const passed = resolver.resolve(arg, 'callback');
      if (passed.resolution !== 'resolved' || passed.symbol.kind === 'class' || passed.symbol.kind === 'module') continue;
      edges.push({
        from: from.id,
        to: passed.symbol.id,
        callee: truncate(arg.getText()),
        kind: 'callback',
        resolution: 'resolved',
        file,
        line: arg.getStartLineNumber(),
      });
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
