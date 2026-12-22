import { matchAt } from './literals.js';
import type { Previous, Scanner } from './scanner.js';

/** Keywords wherever they are not the name of a member. */
const RESERVED = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends',
  'false', 'finally', 'for', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'keyof', 'let', 'new', 'null', 'return',
  'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** Keywords in front of the name of a member. */
const MODIFIERS = new Set([
  'abstract', 'accessor', 'async', 'declare', 'get', 'override', 'private', 'protected', 'public', 'readonly', 'set', 'static',
]);

/** Keywords only in front of a name, because alone they are names: `type A = b`, but `const type = b`. */
const IN_FRONT_OF_NAME = new Set([...MODIFIERS, 'asserts', 'enum', 'infer', 'interface', 'module', 'namespace', 'out', 'type', 'unique', 'using']);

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
/**
 * A name on the same line, which can also be computed, private or in quotes. A word like `in` is no name if it is
 * followed by something it applies to: `type in a` is about a variable called `type`, `static in = a` declares `in`.
 */
const NAME = /[ \t]+(?!(?:as|extends|from|in|instanceof|is|of|satisfies)(?:[ \t]+[^\s=:;,?!<>|&)}\]]|\s*[\r\n]|$))[\w$#"'[\u0080-\uFFFF]/y;

const STAR = /\s*\*/y;
/** What else can follow a few of the words that are usually in front of a name. */
const OTHER_THAN_NAME = new Map([
  ['async', /\s*[*<(]/y],
  ['private', STAR],
  ['protected', STAR],
  ['public', STAR],
  ['readonly', /[ \t]+\(/y],
  ['static', /\s*[*{]/y],
  ['type', /\s*(?:\{|\*\s*(?:as|from)\b)/y],
]);

/** Whether the word at the cursor is a keyword there. When that is hard to tell it is not, as plain beats wrong. */
export function isKeyword(scanner: Scanner, word: string): boolean {
  const { source, at, previous } = scanner;
  if (previous && BEFORE_NAME.has(previous.token.text)) return false;
  const follows = (pattern: RegExp | undefined): boolean => pattern !== undefined && matchAt(pattern, source, at + word.length) !== null;
  if (BEHIND_VALUE.has(word)) return isBehindValue(scanner) && !follows(CALL) && (word !== 'from' || follows(QUOTE));
  if (IN_FRONT_OF_NAME.has(word)) return follows(NAME) || follows(OTHER_THAN_NAME.get(word));
  if (!RESERVED.has(word)) return false;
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

/** Whether the name of a member of an object, a type or a class can stand here. Members may be separated by line breaks only. */
function canStartMember({ source, at, previous }: Scanner): boolean {
  if (!previous) return true;
  const { token, end, isValue } = previous;
  if (token.type === 'keyword' && MODIFIERS.has(token.text)) return true;
  return BEFORE_MEMBER.has(token.text) || (isValue && source.slice(end, at).includes('\n'));
}
