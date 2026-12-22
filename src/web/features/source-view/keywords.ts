import { matchAt } from './literals.js';
import type { Previous, Scanner } from './scanner.js';

const KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'export',
  'extends', 'false', 'finally', 'for', 'function', 'get', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null', 'return',
  'set', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** Keywords only right behind a value or a type, where no name can stand: `a as B`, `for (const a of b)`. */
const BEHIND_VALUE = new Set(['as', 'from', 'is', 'of', 'satisfies']);

/** What makes any word behind it a name: `a.b`, `a?.b`, `#b`, `@b`. */
const BEFORE_NAME = new Set(['.', '?.', '#', '@']);

const BEFORE_MEMBER = new Set(['{', '}', ',', ';']);

/** What follows the name of a member: `a:`, `a?:` or `a!:`. */
const COLON = /\s*[?!]?:/y;
/** What follows the name of a field: `a = 1`, but not `a == 1` or `a => 1`. */
const EQUALS = /\s*=(?![=>])/y;
const CALL = /\(/y;
const QUOTE = /\s*['"]/y;

/** Whether the word at the cursor is a keyword there. When that is hard to tell it is not, as plain beats wrong. */
export function isKeyword(scanner: Scanner, word: string): boolean {
  const { source, at, previous } = scanner;
  if (previous && BEFORE_NAME.has(previous.token.text)) return false;
  const follows = (pattern: RegExp): boolean => matchAt(pattern, source, at + word.length) !== null;
  if (BEHIND_VALUE.has(word)) return isBehindValue(scanner) && !follows(CALL) && (word !== 'from' || follows(QUOTE));
  if (!KEYWORDS.has(word)) return false;
  // Anywhere else it is a name, as in `{ default: a }` and `import { default as a }`.
  if (word === 'default') return isKeywordToken(previous, 'export') || (isInSwitch(scanner) && follows(COLON));
  // `export = a` is how TypeScript writes `module.exports = a`.
  return !(canStartMember(scanner) && (follows(COLON) || (follows(EQUALS) && word !== 'export')));
}

const isKeywordToken = (previous: Previous | undefined, word: string): boolean => previous?.token.type === 'keyword' && previous.token.text === word;

/** Whether a value ends in front of the cursor on the same line. The "*" of `import * as a` counts as one. */
function isBehindValue({ source, at, previous }: Scanner): boolean {
  if (!previous || source.slice(previous.end, at).includes('\n')) return false;
  return previous.isValue || previous.token.text === '*';
}

function isInSwitch({ frames }: Scanner): boolean {
  const frame = frames[frames.length - 1];
  return frame?.kind === 'code' && frame.close === '}' && frame.head?.text === 'switch';
}

/** Whether a member of an object, a type or a class can start at the cursor. Line breaks may separate them as well. */
function canStartMember({ source, at, previous }: Scanner): boolean {
  if (!previous) return true;
  const { token, end, isValue } = previous;
  return BEFORE_MEMBER.has(token.text) || (isValue && source.slice(end, at).includes('\n'));
}
