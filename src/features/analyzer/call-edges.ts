import { Node } from 'ts-morph';
import type { CallExpression, JsxOpeningElement, JsxSelfClosingElement, NewExpression, SourceFile } from 'ts-morph';
import type { Edge, EdgeKind, SymbolInfo } from '../graph/index.js';
import { relativePosix } from './paths.js';
import type { Resolver } from './call-resolution.js';
import type { SymbolIndex } from './symbol-index.js';
import { isDynamicImport, isFunctionLiteral, loadedModule, unwrap, wrapperOf } from './syntax.js';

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

/** `<div>`, `<my-icon>` and `<svg:rect>` are elements of the page, not components with code to read. */
const isElement = (tag: Node): boolean => Node.isJsxNamespacedName(tag) || (Node.isIdentifier(tag) && /^[a-z]|-/.test(tag.getText()));

/** True for a name whose value is given to other code: `list.map(normalize)`, `onClick={save}`. */
const isHandedOver = (name: Node): boolean => {
  const parent = wrapperOf(name);
  if (Node.isCallExpression(parent) || Node.isNewExpression(parent)) return parent.getArguments().some((argument) => unwrap(argument) === name);
  return Node.isJsxExpression(parent);
};

/** Walks every file and records one edge per call, per component used as JSX and per function passed by reference. */
export function collectEdges(files: SourceFile[], index: SymbolIndex, resolver: Resolver, root: string): Edge[] {
  const edges: Edge[] = [];

  const visit = (node: Node, current: SymbolInfo | undefined, sf: SourceFile): void => {
    const owner = index.byBody.get(node) ?? current;

    /** Adds the edge for `expression` being used as `kind` by the code around `site`. */
    const record = (expression: Node, kind: EdgeKind, site: Node): void => {
      const target = resolver.resolve(expression, kind);
      // Most names that are passed along are plain values, so only known functions count as callbacks.
      if (kind === 'callback' && (target.resolution !== 'resolved' || target.symbol.kind === 'class')) return;
      edges.push({
        from: (owner ?? index.moduleSymbol(sf)).id,
        to: target.resolution === 'resolved' ? target.symbol.id : null,
        callee: truncate(expression.getText()),
        kind,
        resolution: target.resolution,
        file: relativePosix(root, sf.getFilePath()),
        line: site.getStartLineNumber(),
      });
    };
    const recordCall = (call: CallExpression | NewExpression): void => {
      const callee = call.getExpression();
      if (isModuleLoad(call) || Node.isSuperExpression(callee) || isRunInPlace(callee)) return;
      record(callee, Node.isNewExpression(call) ? 'new' : 'call', call);
    };
    const recordRender = (element: JsxOpeningElement | JsxSelfClosingElement): void => {
      const tag = element.getTagNameNode();
      if (!isElement(tag)) record(tag, 'render', element);
    };

    if (Node.isCallExpression(node) || Node.isNewExpression(node)) recordCall(node);
    else if (Node.isJsxOpeningElement(node) || Node.isJsxSelfClosingElement(node)) recordRender(node);
    else if ((Node.isIdentifier(node) || Node.isPropertyAccessExpression(node)) && isHandedOver(node)) record(node, 'callback', node);

    node.forEachChild((child) => visit(child, owner, sf));
  };

  for (const sf of files) visit(sf, undefined, sf);
  return edges;
}
