import { commentEnd, matchAt, numberEnd, regexEnd, startsComment, startsNumber, stringEnd, templateEnd } from './literals.js';
import type { Token, TokenType } from './tokens.js';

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
  if (previous.type !== 'plain') return false;
  const last = previous.text[previous.text.length - 1] ?? '';
  return REGEX_AFTER_PUNCT.has(last);
}

/**
 * Splits JavaScript into highlightable pieces. It is a scanner, not a parser: it never throws, never
 * drops a character, and the pieces joined together are always exactly the input.
 */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  /** Last token that is not whitespace or a comment, to tell a regex from a division. */
  let previous: Token | undefined;
  const length = source.length;

  const push = (type: TokenType, text: string): void => {
    const last = tokens[tokens.length - 1];
    if (type === 'plain' && last?.type === 'plain') last.text += text;
    else tokens.push({ type, text });
    if (type === 'comment') return;
    const trimmed = text.trimEnd();
    if (type === 'plain') {
      if (trimmed !== '') previous = { type, text: trimmed };
    } else previous = { type, text };
  };

  let i = 0;
  while (i < length) {
    const char = source[i] ?? '';
    let end = i + 1;
    let type: TokenType = 'plain';

    if (startsComment(source, i)) {
      end = commentEnd(source, i);
      type = 'comment';
    } else if (char === '"' || char === "'") {
      end = stringEnd(source, i);
      type = 'string';
    } else if (char === '`') {
      end = templateEnd(source, i);
      type = 'template';
    } else if (startsNumber(source, i)) {
      end = numberEnd(source, i);
      type = 'number';
    } else if (char === '/' && regexAllowed(previous)) {
      const close = regexEnd(source, i);
      if (close > i) {
        end = close;
        type = 'regex';
      }
    } else {
      const word = matchAt(IDENT, source, i);
      if (word) {
        end = i + word.length;
        if (KEYWORDS.has(word)) type = 'keyword';
      }
    }

    end = Math.min(Math.max(end, i + 1), length);
    push(type, source.slice(i, end));
    i = end;
  }
  return tokens;
}
