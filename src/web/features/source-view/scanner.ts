import type { Token, TokenType } from './tokens.js';
import { endsValue } from './values.js';

/** Code up to a closing bracket, which is one of the code itself or the end of `${…}` in a template or `{…}` in JSX. */
export interface CodeFrame {
  readonly kind: 'code';
  /** A ">" ends the type arguments of a component, as in `<Select<Option> …>`. */
  readonly close: ')' | ']' | '}' | '>';
  /** The keyword in front, such as the `switch` of `switch (` and of `switch (a) {`. */
  readonly head?: Previous | undefined;
}

/** Inside backticks. */
export interface TemplateFrame {
  readonly kind: 'template';
  readonly start: number;
  /** How many tokens there were in front of it. */
  readonly tokensBefore: number;
}

/** Inside `<Card …>` or `</Card>`. */
export interface TagFrame {
  readonly kind: 'tag';
  readonly isClosing: boolean;
  /** Whether its name has been read. Attributes follow. */
  hasName: boolean;
}

/** Between the tags of an element. */
export interface TextFrame {
  readonly kind: 'text';
}

export type Frame = CodeFrame | TemplateFrame | TagFrame | TextFrame;

/** The last piece that is neither whitespace nor a comment. What the next one means depends on it. */
export interface Previous {
  readonly token: Token;
  readonly end: number;
  readonly isValue: boolean;
  /** For a word: whether the name of a member could stand there, so that a keyword may turn out to be a method. */
  readonly canBeMember?: boolean;
  /** For a closing bracket: the keyword in front of the opening one. */
  readonly head?: Previous | undefined;
}

/** The source, how far it has been read and what surrounds that point. All parts of the scanner share it. */
export interface Scanner {
  readonly source: string;
  /** Whether "<" can open a JSX tag. */
  readonly jsx: boolean;
  at: number;
  readonly tokens: Token[];
  /**
   * What is open, innermost last. That one decides how the next character is read, and without any it is code.
   * A list instead of functions that call each other, because no nesting is too deep for a list.
   */
  readonly frames: Frame[];
  previous: Previous | undefined;
  /** Where each JSX tag is closed for the last time. Only looked up when a "<" cannot be told otherwise. */
  lastClosingTags: ReadonlyMap<string, number> | undefined;
}

export function createScanner(source: string, jsx: boolean): Scanner {
  return { source, jsx, at: 0, tokens: [], frames: [], previous: undefined, lastClosingTags: undefined };
}

/**
 * Cuts the source up to `end` off as one piece. It always moves on, so that no loop can get stuck.
 * `facts` are what only the caller knows about the piece.
 */
export function take(scanner: Scanner, type: TokenType, end: number, facts?: Partial<Previous>): void {
  const { source, at, previous } = scanner;
  const to = Math.min(Math.max(end, at + 1), source.length);
  const token: Token = { type, text: source.slice(at, to) };
  scanner.tokens.push(token);
  scanner.at = to;
  if (type === 'comment' || token.text.trim() === '') return;
  scanner.previous = { token, end: to, isValue: endsValue(token, previous, previous?.end === at), ...facts };
}

/** Goes over to code that ends with `close`. It starts afresh, so a value can follow whatever was there before. */
export function enterCode(scanner: Scanner, end: number, close: CodeFrame['close']): void {
  take(scanner, 'plain', end);
  scanner.frames.push({ kind: 'code', close });
  scanner.previous = undefined;
}
