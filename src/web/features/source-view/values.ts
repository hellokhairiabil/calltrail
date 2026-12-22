import type { Previous } from './scanner.js';
import type { Token } from './tokens.js';

const NAME_START = /^[\w$\u0080-\uFFFF]/;

/** Keywords in front of a value. */
const BEFORE_VALUE = new Set([
  'await', 'case', 'default', 'delete', 'do', 'else', 'in', 'instanceof', 'new', 'of', 'return', 'throw', 'typeof', 'void', 'yield',
]);

/** Keywords that are values themselves. */
const VALUES = new Set(['false', 'null', 'super', 'this', 'true', 'undefined']);

/** Whether a value ends with this piece, as with `a`, `1`, `f()`, `x!`, `x++` or `<br />`. */
export function endsValue({ type, text }: Token, previous: Previous | undefined, isAttached: boolean): boolean {
  // `a as const` is a value like any other `a as B`.
  if (type === 'keyword') return VALUES.has(text) || (text === 'const' && previous?.token.text === 'as');
  if (type !== 'plain' || NAME_START.test(text)) return true;
  if (text === '!' || text === '++' || text === '--') return isAttached && previous?.isValue === true;
  return text === ')' || text === ']' || text === '}' || text === '>' || text === '/>';
}

/** Whether a value can start behind `previous`. Only there do "/" and "<" open a regex and a tag. */
export function canStartValue(previous: Previous | undefined): boolean {
  if (!previous) return true;
  const { token, isValue } = previous;
  if (token.type === 'keyword') return BEFORE_VALUE.has(token.text);
  return !isValue && token.text !== '.' && token.text !== '?.';
}
