import { openTag, startsTag } from './jsx.js';
import { canStartMember, isKeyword, isMethodName } from './keywords.js';
import { commentEnd, matchAt, numberEnd, regexEnd, startsComment, startsNumber, stringEnd } from './literals.js';
import { take } from './scanner.js';
import type { CodeFrame, Frame, Previous, Scanner } from './scanner.js';
import { openTemplate } from './template.js';
import { canStartValue } from './values.js';

/** Behind the parentheses of these a statement starts, so what follows is not an operator. */
const STATEMENT_HEADS = new Set(['for', 'if', 'while']);

const CLOSING = { '(': ')', '[': ']', '{': '}' } as const;

const NAME = /[A-Za-z_$\u0080-\uFFFF][\w$\u0080-\uFFFF]*/y;

/** Signs of several characters that must not be read one by one: the end of `=>` is not a ">". */
const LONG_SIGN = /=>|\+\+|--|\.{3}|\?\.(?!\d)/y;

/** Reads the next piece of code. */
export function readCode(scanner: Scanner): void {
  const { source, at, frames, previous } = scanner;
  const char = source[at] ?? '';
  const frame = frames[frames.length - 1];
  const inTypeArguments = frame?.kind === 'code' && frame.close === '>';
  if (startsComment(source, at)) take(scanner, 'comment', commentEnd(source, at));
  else if (char === '"' || char === "'") take(scanner, 'string', stringEnd(source, at));
  else if (char === '`') openTemplate(scanner);
  else if (startsNumber(source, at)) take(scanner, 'number', numberEnd(source, at));
  else if (startsTag(scanner)) openTag(scanner);
  else if (char === '(' || char === '[' || char === '{') openBracket(scanner, CLOSING[char]);
  else if (char === ')' || char === ']' || char === '}') closeBracket(scanner, char);
  else if (char === '<' && inTypeArguments) openBracket(scanner, '>');
  else if (char === '>' && inTypeArguments) closeBracket(scanner, '>');
  else if (char === '/') {
    const end = canStartValue(previous) ? regexEnd(source, at) : -1;
    take(scanner, end === -1 ? 'plain' : 'regex', end);
  } else {
    const word = matchAt(NAME, source, at);
    if (word === null) take(scanner, 'plain', at + (matchAt(LONG_SIGN, source, at)?.length ?? 1));
    else take(scanner, isKeyword(scanner, word) ? 'keyword' : 'plain', at + word.length, { canBeMember: canStartMember(scanner) });
  }
}

function openBracket(scanner: Scanner, close: CodeFrame['close']): void {
  const { frames, previous } = scanner;
  take(scanner, 'plain', scanner.at + 1);
  frames.push({ kind: 'code', close, head: headOf(previous, close) });
}

/** The keyword in front of a bracket. A block can have it in front of its condition, as in `switch (a) {`. */
function headOf(previous: Previous | undefined, close: CodeFrame['close']): Previous | undefined {
  if (previous?.token.type === 'keyword') return previous;
  return close === '}' && previous?.token.text === ')' ? previous.head : undefined;
}

function closeBracket(scanner: Scanner, close: CodeFrame['close']): void {
  const { source, at, frames } = scanner;
  let head = popBracket(frames, close)?.head;
  if (close === ')' && head && isMethodName(head, source, at + 1)) {
    head.token.type = 'plain';
    head = undefined;
  }
  const startsStatement = close === ')' && head !== undefined && STATEMENT_HEADS.has(head.token.text);
  take(scanner, 'plain', at + 1, { head, isValue: !startsStatement });
}

/** Ends the bracket that `close` fits. One that fits nothing is left alone, as a piece of code can start inside. */
function popBracket(frames: Frame[], close: CodeFrame['close']): CodeFrame | undefined {
  let frame = frames[frames.length - 1];
  // A brace also ends the other brackets that were left open inside it.
  while (close === '}' && frame?.kind === 'code' && frame.close !== '}') {
    frames.pop();
    frame = frames[frames.length - 1];
  }
  if (frame?.kind !== 'code' || frame.close !== close) return undefined;
  frames.pop();
  return frame;
}
