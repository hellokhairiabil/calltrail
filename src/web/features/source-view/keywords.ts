import type { Scanner } from './scanner.js';

const KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'get', 'if', 'import', 'in',
  'instanceof', 'let', 'new', 'null', 'of', 'return', 'set', 'static', 'super', 'switch', 'this', 'throw', 'true',
  'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** What makes any word behind it a name: `a.b`, `a?.b`, `#b`, `@b`. */
const BEFORE_NAME = new Set(['.', '?.', '#', '@']);

/** Whether the word at the cursor is a keyword there. When that is hard to tell it is not, as plain beats wrong. */
export function isKeyword({ previous }: Scanner, word: string): boolean {
  return KEYWORDS.has(word) && !(previous && BEFORE_NAME.has(previous.token.text));
}
