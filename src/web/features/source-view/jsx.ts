import { attributeEnd, commentEnd, matchAt, startsComment } from './literals.js';
import { enterCode, take } from './scanner.js';
import type { Scanner, TagFrame } from './scanner.js';
import { canStartValue } from './values.js';

/** `<a`, `</a`, and `<>` or `</>` for a fragment. */
const TAG_START = /<\/?[>A-Za-z_$\u0080-\uFFFF]/y;

const NAME_PART = '[A-Za-z_$\\u0080-\\uFFFF][\\w$\\u0080-\\uFFFF-]*';
/** `div`, `my-tag`, `svg:rect`, `Card.Header`. */
const NAME = new RegExp(`${NAME_PART}(?:[.:]${NAME_PART})*`, 'y');

/** What follows the first type parameter of a function but not the name of a tag, unless it is an attribute called `extends`. */
const AFTER_TYPE_PARAMETER = /\s*[,=]|\s+extends\s+(?![\s=/>])/y;

const TEXT = /[^<{]*/y;

/** Whether a file can hold JSX, which its extension tells. In a .ts file `<T>value` is a cast, and .mjs runs as it is. */
export function mayHoldJsx(file: string): boolean {
  return /\.(?:tsx|jsx|js)$/i.test(file);
}

/** Whether the code at the cursor is a tag. Behind a value "<" compares or opens type arguments, as in `a < b`. */
export function startsTag(scanner: Scanner): boolean {
  const { source, jsx, at, previous } = scanner;
  if (!jsx || matchAt(TAG_START, source, at) === null) return false;
  if (source[at + 1] === '/') return true;
  return canStartValue(previous) && previous?.token.text !== '<' && !startsTypeParameters(scanner);
}

/**
 * Whether the "<" at the cursor opens the type parameters of a function, as in `<T,>(x: T) => x`. Those of a function
 * type, as in `<T>(x: T) => T`, look just like a tag, except that nothing closes it.
 */
function startsTypeParameters(scanner: Scanner): boolean {
  const { source, at } = scanner;
  const name = matchAt(NAME, source, at + 1);
  if (name === null) return false;
  const end = at + 1 + name.length;
  if (name === 'const' || matchAt(AFTER_TYPE_PARAMETER, source, end) !== null) return true;
  if (!source.startsWith('>(', end)) return false;
  scanner.lastClosingTags ??= lastClosingTags(source);
  return (scanner.lastClosingTags.get(name) ?? -1) < at;
}

/** One pass for all tags, because a search for each one could take minutes in a long file. */
function lastClosingTags(source: string): Map<string, number> {
  return new Map([...source.matchAll(/<\/([^\s<>]+)\s*>/g)].map((tag) => [tag[1] ?? '', tag.index]));
}

export function openTag(scanner: Scanner): void {
  const { source, at, frames } = scanner;
  const isClosing = source[at + 1] === '/';
  take(scanner, 'plain', at + (isClosing ? 2 : 1));
  frames.push({ kind: 'tag', isClosing, hasName: false });
}

/** Reads on inside a tag. */
export function readTag(scanner: Scanner, tag: TagFrame): void {
  const { source, at, previous } = scanner;
  const char = source[at];
  const name = matchAt(NAME, source, at);
  if (name !== null) {
    take(scanner, tag.hasName ? 'plain' : 'tag', at + name.length);
    tag.hasName = true;
  } else if (startsComment(source, at)) take(scanner, 'comment', commentEnd(source, at));
  else if (char === '"' || char === "'") take(scanner, 'string', attributeEnd(source, at));
  else if (char === '{') enterCode(scanner, at + 1, '}');
  else if (char === '>' || source.startsWith('/>', at)) closeTag(scanner, tag);
  else if (previous?.token.text === '=' && matchAt(TAG_START, source, at) !== null) openTag(scanner);
  else if (char === '<' && previous?.token.type === 'tag') enterCode(scanner, at + 1, '>');
  else take(scanner, 'plain', at + 1);
}

function closeTag(scanner: Scanner, tag: TagFrame): void {
  const { source, at, frames } = scanner;
  const isSelfClosing = source[at] === '/';
  take(scanner, 'plain', at + (isSelfClosing ? 2 : 1));
  frames.pop();
  if (!tag.isClosing && !isSelfClosing) frames.push({ kind: 'text' });
  else if (tag.isClosing && frames[frames.length - 1]?.kind === 'text') frames.pop();
}

/** Reads on between two tags, where quotes and slashes mean nothing. */
export function readText(scanner: Scanner): void {
  const { source, at } = scanner;
  if (source[at] === '{') enterCode(scanner, at + 1, '}');
  else if (matchAt(TAG_START, source, at) !== null) openTag(scanner);
  else take(scanner, 'plain', at + 1 + (matchAt(TEXT, source, at + 1)?.length ?? 0));
}
