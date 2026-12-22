import { commentEnd, matchAt, numberEnd, regexEnd, startsComment, startsNumber, stringEnd } from './literals.js';
import { take } from './scanner.js';
import type { Scanner } from './scanner.js';
import { openTemplate } from './template.js';
import type { Token } from './tokens.js';

const KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'get', 'if', 'import', 'in',
  'instanceof', 'let', 'new', 'null', 'of', 'return', 'set', 'static', 'super', 'switch', 'this', 'throw', 'true',
  'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** After these a "/" starts a regular expression rather than a division. */
const REGEX_AFTER_KEYWORD = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const REGEX_AFTER_PUNCT = new Set([...'(,=:[!&|?{;+-*%<>~^']);

const IDENT = /[A-Za-z_$\u0080-\uFFFF][\w$\u0080-\uFFFF]*/y;

function regexAllowed(previous: Token | undefined): boolean {
  if (!previous) return true;
  if (previous.type === 'keyword') return REGEX_AFTER_KEYWORD.has(previous.text);
  return previous.type === 'plain' && REGEX_AFTER_PUNCT.has(previous.text);
}

/** Reads the next piece of code. */
export function readCode(scanner: Scanner): void {
  const { source, at, frames, previous } = scanner;
  const char = source[at] ?? '';
  if (startsComment(source, at)) take(scanner, 'comment', commentEnd(source, at));
  else if (char === '"' || char === "'") take(scanner, 'string', stringEnd(source, at));
  else if (char === '`') openTemplate(scanner);
  else if (startsNumber(source, at)) take(scanner, 'number', numberEnd(source, at));
  else if (char === '{') {
    take(scanner, 'plain', at + 1);
    frames.push({ kind: 'code' });
  } else if (char === '}') {
    take(scanner, 'plain', at + 1);
    frames.pop();
  } else if (char === '/') {
    const end = regexAllowed(previous) ? regexEnd(source, at) : -1;
    take(scanner, end === -1 ? 'plain' : 'regex', end);
  } else {
    const word = matchAt(IDENT, source, at) ?? '';
    take(scanner, KEYWORDS.has(word) ? 'keyword' : 'plain', at + word.length);
  }
}
