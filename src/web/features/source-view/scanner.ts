import type { Token, TokenType } from './tokens.js';
import { endsValue } from './values.js';

/** Code up to a closing bracket, which is one of the code itself or the end of `${…}` in a template. */
export interface CodeFrame {
  readonly kind: 'code';
  readonly close: ')' | ']' | '}';
  /** The keyword in front of the opening bracket, such as the `if` of `if (`. */
  readonly head?: Token | undefined;
}

/** Inside backticks. */
export interface TemplateFrame {
  readonly kind: 'template';
  readonly start: number;
  /** How many tokens there were in front of it. */
  readonly tokensBefore: number;
}

export type Frame = CodeFrame | TemplateFrame;

/** The last piece that is neither whitespace nor a comment. What the next one means depends on it. */
export interface Previous {
  readonly token: Token;
  readonly end: number;
  readonly isValue: boolean;
}

/** The source, how far it has been read and what surrounds that point. All parts of the scanner share it. */
export interface Scanner {
  readonly source: string;
  at: number;
  readonly tokens: Token[];
  /**
   * What is open, innermost last. That one decides how the next character is read, and without any it is code.
   * A list instead of functions that call each other, because no nesting is too deep for a list.
   */
  readonly frames: Frame[];
  previous: Previous | undefined;
}

export function createScanner(source: string): Scanner {
  return { source, at: 0, tokens: [], frames: [], previous: undefined };
}

/** Cuts the source up to `end` off as one piece. It always moves on, so that no loop can get stuck. */
export function take(scanner: Scanner, type: TokenType, end: number): void {
  const { source, at, previous } = scanner;
  const to = Math.min(Math.max(end, at + 1), source.length);
  const token: Token = { type, text: source.slice(at, to) };
  scanner.tokens.push(token);
  scanner.at = to;
  if (type === 'comment' || token.text.trim() === '') return;
  scanner.previous = { token, end: to, isValue: endsValue(token, previous, previous?.end === at) };
}
