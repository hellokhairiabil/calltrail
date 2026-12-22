import { Node, SyntaxKind } from 'ts-morph';
import type { CallExpression } from 'ts-morph';
import { unwrap, wrapperOf } from './syntax.js';
import { handsBack } from './wrappers.js';

/** Operators whose result can be the operand itself: `ready && start`, `custom ?? fallback`. */
const CHOICES = new Set([SyntaxKind.AmpersandAmpersandToken, SyntaxKind.BarBarToken, SyntaxKind.QuestionQuestionToken]);

const isArgument = (call: Node, value: Node): boolean =>
  (Node.isCallExpression(call) || Node.isNewExpression(call)) && call.getArguments().some((argument) => unwrap(argument) === value);

/** `[save]` in `useEffect(…, [save])` says when to run again, it gives `save` to nobody. */
const isDependencyList = (list: Node, call: CallExpression): boolean => {
  const callee = unwrap(call.getExpression());
  const name = Node.isPropertyAccessExpression(callee) ? callee.getName() : callee.getText();
  const args = call.getArguments();
  return /^use[A-Z]/.test(name) && args.length > 1 && args.at(-1) === list;
};

const isExportTarget = (target: Node): boolean => /^(module\.)?exports\b/.test(target.getText());

/** True when an object or array literal hands its contents to other code, and is no export, pattern or dependency list. */
const givesAway = (literal: Node): boolean => {
  const parent = wrapperOf(literal);
  if (Node.isPropertyAssignment(parent) || Node.isShorthandPropertyAssignment(parent)) return givesAway(parent.getParentOrThrow());
  if (Node.isArrayLiteralExpression(parent)) return givesAway(parent);
  if (Node.isExportAssignment(parent) || Node.isForOfStatement(parent)) return false;
  if (Node.isCallExpression(parent)) return !isDependencyList(literal, parent);
  if (!Node.isBinaryExpression(parent) || parent.getOperatorToken().getKind() !== SyntaxKind.EqualsToken) return true;
  return unwrap(parent.getRight()) === literal && !isExportTarget(parent.getLeft());
};

/**
 * True for a name whose value goes to other code that may call it later: an argument, a JSX attribute, a
 * result, an entry of an object. A plain second name, as in `const again = save`, is not: resolving a call
 * to `again` already leads to `save`.
 */
export function isHandedOver(name: Node): boolean {
  const parent = wrapperOf(name);
  if (!parent) return false;
  if (Node.isCallExpression(parent)) return isArgument(parent, name) && !handsBack(parent);
  if (Node.isNewExpression(parent)) return isArgument(parent, name);
  if (Node.isJsxExpression(parent) || Node.isReturnStatement(parent)) return true;
  if (Node.isArrowFunction(parent)) return unwrap(parent.getBody()) === name;
  if (Node.isConditionalExpression(parent)) return unwrap(parent.getCondition()) !== name;
  if (Node.isBinaryExpression(parent)) return CHOICES.has(parent.getOperatorToken().getKind());
  if (Node.isArrayLiteralExpression(parent)) return givesAway(parent);
  if (Node.isShorthandPropertyAssignment(parent)) return givesAway(parent.getParentOrThrow());
  return Node.isPropertyAssignment(parent) && name !== parent.getNameNode() && givesAway(parent.getParentOrThrow());
}
