import { matchAt } from './literals.js';
import type { Previous, Scanner } from './scanner.js';

const KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'get', 'if', 'import', 'in',
  'instanceof', 'let', 'new', 'null', 'of', 'return', 'set', 'static', 'super', 'switch', 'this', 'throw', 'true',
  'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** What makes any word behind it a name: `a.b`, `a?.b`, `#b`, `@b`. */
const BEFORE_NAME = new Set(['.', '?.', '#', '@']);

const BEFORE_MEMBER = new Set(['{', '}', ',', ';']);

/** What follows the name of a member: `a:`, `a?:` or `a!:`. */
const COLON = /\s*[?!]?:/y;
/** What follows the name of a field: `a = 1`, but not `a == 1` or `a => 1`. */
const EQUALS = /\s*=(?![=>])/y;

/** Whether the word at the cursor is a keyword there. When that is hard to tell it is not, as plain beats wrong. */
export function isKeyword(scanner: Scanner, word: string): boolean {
  const { source, at, previous } = scanner;
  if (!KEYWORDS.has(word) || (previous && BEFORE_NAME.has(previous.token.text))) return false;
  const follows = (pattern: RegExp): boolean => matchAt(pattern, source, at + word.length) !== null;
  // Anywhere else it is a name, as in `{ default: a }` and `import { default as a }`.
  if (word === 'default') return isKeywordToken(previous, 'export') || (isInSwitch(scanner) && follows(COLON));
  // `export = a` is how TypeScript writes `module.exports = a`.
  return !(canStartMember(scanner) && (follows(COLON) || (follows(EQUALS) && word !== 'export')));
}

const isKeywordToken = (previous: Previous | undefined, word: string): boolean => previous?.token.type === 'keyword' && previous.token.text === word;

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
