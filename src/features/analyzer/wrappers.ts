import { Node } from 'ts-morph';
import type { CallExpression } from 'ts-morph';
import { importOf } from './imports.js';
import { isFunctionLiteral, unwrap } from './syntax.js';
import type { FunctionLiteral } from './syntax.js';

/** Functions of React that give back the function they are given, as it is or ready to be rendered. */
const HAND_BACK = new Set(['memo', 'forwardRef', 'useCallback', 'useEffectEvent', 'cache']);

/** True for `memo(f)` and `React.memo(f)`: whoever uses the result uses `f`. */
export function handsBack(call: CallExpression): boolean {
  const origin = importOf(call.getExpression());
  return origin?.module === 'react' && HAND_BACK.has(origin.name);
}

export interface WrappedFunction {
  fn: FunctionLiteral;
  /** True when every wrapper around the function gives it back. */
  handedBack: boolean;
}

/** The function written inside its wrappers: `memo(forwardRef(f))`, `guard(role, f)`, `create()(f)`, `wrap(f).use(x)`. */
export function wrappedFunction(call: CallExpression): WrappedFunction | undefined {
  const args = call.getArguments().map(unwrap);
  const fn = args.find(isFunctionLiteral);
  if (fn) return { fn, handedBack: handsBack(call) };

  const callee = unwrap(call.getExpression());
  const chained = Node.isPropertyAccessExpression(callee) ? unwrap(callee.getExpression()) : callee;
  for (const inner of [...args, chained]) {
    const found = Node.isCallExpression(inner) ? wrappedFunction(inner) : undefined;
    if (found) return { fn: found.fn, handedBack: found.handedBack && inner !== chained && handsBack(call) };
  }
  return undefined;
}
