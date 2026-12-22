import { openTag, startsTag } from './jsx.js';
import { isKeyword } from './keywords.js';
import { commentEnd, matchAt, numberEnd, regexEnd, startsComment, startsNumber, stringEnd } from './literals.js';
import { take } from './scanner.js';
import type { CodeFrame, Scanner } from './scanner.js';
import { openTemplate } from './template.js';
import { canStartValue } from './values.js';

/** Behind the parentheses of these a statement starts, so what follows is not an operator. */
const STATEMENT_HEADS = new Set(['for', 'if', 'while', 'with']);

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
    else take(scanner, isKeyword(scanner, word) ? 'keyword' : 'plain', at + word.length);
  }
}

function openBracket(scanner: Scanner, close: CodeFrame['close']): void {
  const { frames, previous } = scanner;
  take(scanner, 'plain', scanner.at + 1);
  frames.push({ kind: 'code', close, head: previous?.token.type === 'keyword' ? previous.token : previous?.head });
}

/** Ends the bracket that `close` fits. One that fits nothing is left alone, as a piece of code can start inside. */
function closeBracket(scanner: Scanner, close: CodeFrame['close']): void {
  const { frames } = scanner;
  take(scanner, 'plain', scanner.at + 1);
  let frame = frames[frames.length - 1];
  // A brace also ends the other brackets that were left open inside it.
  while (close === '}' && frame?.kind === 'code' && frame.close !== '}') {
    frames.pop();
    frame = frames[frames.length - 1];
  }
  if (frame?.kind !== 'code' || frame.close !== close) return;
  frames.pop();
  const { previous } = scanner;
  if (close !== ')' || !frame.head || !previous) return;
  scanner.previous = { ...previous, head: frame.head, isValue: !STATEMENT_HEADS.has(frame.head.text) };
}
