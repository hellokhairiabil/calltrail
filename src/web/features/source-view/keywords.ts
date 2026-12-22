import { matchAt } from './literals.js';
import type { CodeFrame, Previous, Scanner } from './scanner.js';

/** Keywords wherever they are not the name of a member. */
const RESERVED = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends',
  'false', 'finally', 'for', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'let', 'new', 'null', 'return', 'super',
  'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** Keywords in front of the name of a member. */
const MODIFIERS = new Set([
  'abstract', 'accessor', 'async', 'declare', 'get', 'override', 'private', 'protected', 'public', 'readonly', 'set', 'static',
]);

/** Keywords only in front of a name, because alone they are names: `type A = b`, but `const type = b`. */
const IN_FRONT_OF_NAME = new Set([
  ...MODIFIERS, 'asserts', 'enum', 'infer', 'interface', 'keyof', 'module', 'namespace', 'out', 'type', 'unique', 'using',
]);

/**
 * Keywords in front of parentheses and a block. The `await` is that of `for await (…) {`. The old `with (a) {` is missing,
 * because modules and classes forbid it, while a method called `with` is fine.
 */
const IN_FRONT_OF_BLOCK = new Set(['await', 'catch', 'extends', 'for', 'function', 'if', 'switch', 'while']);

/** Keywords in front of parentheses and a colon, which ends a case or starts the type a function returns. */
const IN_FRONT_OF_COLON = new Set(['case', 'function']);

/** Keywords in front of a type or an arrow function, as in `return (a): B => c`. */
const IN_FRONT_OF_SIGNATURE = new Set(['new', 'return', 'yield']);

/** Keywords that "<" follows only if they are the name of a method, as in `delete<T>(a: T) {}`. */
const NEVER_IN_FRONT_OF_ANGLE = new Set(['delete', 'export', 'for', 'if', 'import', 'switch', 'while', 'with']);

/** Keywords only right behind a value or a type, where no name can stand: `a as B`, `import a from 'b'`. */
const BEHIND_VALUE = new Set(['as', 'from', 'is', 'satisfies']);

/** What makes any word behind it a name: `a.b`, `a?.b`, `#b`, `@b`. */
const BEFORE_NAME = new Set(['.', '?.', '#', '@']);

const BEFORE_MEMBER = new Set(['{', '}', ',', ';']);

/** What follows the name of a member: `a:`, `a?:` or `a!:`. */
const COLON = /\s*[?!]?:/y;
/** What follows the name of a field: `a = 1`, but not `a == 1` or `a => 1`. */
const EQUALS = /\s*=(?![=>])/y;
const ANGLE = /\s*</y;
/** Parameters where a loop would have a declaration or a ";". */
const PARAMETERS = /\s*\(\s*(?:[A-Za-z_$][\w$]*\s*\??\s*[:,)]|\))/y;
/** What follows the keywords between two values. An operator or a "." shows that the word is a value itself. */
const SECOND_VALUE = /\s+(?![.,;:=?)\]}+*/%>&!])|["'`[{]/y;
const AFTER_PARENTHESES = /\s*(?:=>|[{:])/y;
/** The type a method returns and the start of its body, not too far away so that looking for it stays cheap. */
const TYPE_AND_BODY = /\s*:[^={};\n]{0,200}[\w>\])]\s*\{/y;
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
  ['keyof', /[ \t]+[({]/y],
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
  if (previous && (BEFORE_NAME.has(previous.token.text) || isKeywordToken(previous, 'function'))) return false;
  const follows = (pattern: RegExp | undefined): boolean => pattern !== undefined && matchAt(pattern, source, at + word.length) !== null;
  if (word === 'of') return previous?.isValue === true && isIn(scanner, ')', 'for', 'await');
  if (BEHIND_VALUE.has(word)) return isBehindValue(scanner) && follows(word === 'from' ? QUOTE : SECOND_VALUE);
  if (IN_FRONT_OF_NAME.has(word)) return follows(NAME) || follows(OTHER_THAN_NAME.get(word));
  // The braces of an import or export hold names only.
  if (!RESERVED.has(word) || isIn(scanner, '}', 'import', 'export', 'type')) return false;
  // Anywhere else it is a name, as in `{ default: a }`.
  if (word === 'default') return isKeywordToken(previous, 'export') || (isIn(scanner, '}', 'switch') && follows(COLON));
  if (word === 'catch' || word === 'finally') return isBehindTry(previous);
  if ((NEVER_IN_FRONT_OF_ANGLE.has(word) && follows(ANGLE)) || (word === 'for' && follows(PARAMETERS))) return false;
  // `export = a` is how TypeScript writes `module.exports = a`.
  return !(canStartMember(scanner) && (follows(COLON) || (follows(EQUALS) && word !== 'export')));
}

/**
 * Whether the parentheses that end at `end` give the keyword in front of them away as a name. Behind those of a method
 * comes its body or the type it returns, and `async` is only a keyword if an arrow follows.
 */
export function isMethodName({ token: { text }, canBeMember }: Previous, source: string, end: number): boolean {
  const next = matchAt(AFTER_PARENTHESES, source, end)?.trim();
  if (text === 'async') return next !== '=>' && next !== ':';
  if (next === '{') return !IN_FRONT_OF_BLOCK.has(text);
  if (next !== ':' || !canBeMember || IN_FRONT_OF_COLON.has(text)) return false;
  return !IN_FRONT_OF_SIGNATURE.has(text) || matchAt(TYPE_AND_BODY, source, end) !== null;
}

const isKeywordToken = (previous: Previous | undefined, word: string): boolean => previous?.token.type === 'keyword' && previous.token.text === word;

/** Whether a value ends in front of the cursor on the same line. The "*" of `import * as a` counts as one. */
function isBehindValue({ source, at, previous }: Scanner): boolean {
  if (!previous || source.slice(previous.end, at).includes('\n')) return false;
  return previous.isValue || previous.token.text === '*';
}

/** Whether the innermost bracket around the cursor ends with `close` and has one of these keywords in front. */
function isIn({ frames }: Scanner, close: CodeFrame['close'], ...heads: string[]): boolean {
  const frame = frames[frames.length - 1];
  return frame?.kind === 'code' && frame.close === close && heads.includes(frame.head?.token.text ?? '');
}

const isBehindTry = (previous: Previous | undefined): boolean =>
  previous?.token.text === '}' && (previous.head?.token.text === 'try' || previous.head?.token.text === 'catch');

/** Whether the name of a member of an object, a type or a class can stand here. Members may be separated by line breaks only. */
export function canStartMember({ source, at, previous }: Scanner): boolean {
  if (!previous) return true;
  const { token, end, isValue } = previous;
  if (token.type === 'keyword' && MODIFIERS.has(token.text)) return true;
  return BEFORE_MEMBER.has(token.text) || (isValue && source.slice(end, at).includes('\n'));
}
