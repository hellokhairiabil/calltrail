export type TokenType = 'plain' | 'comment' | 'string' | 'template' | 'number' | 'keyword' | 'regex';

export interface Token {
  type: TokenType;
  text: string;
}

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
const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y;

function matchAt(pattern: RegExp, source: string, index: number): string | null {
  pattern.lastIndex = index;
  const found = pattern.exec(source);
  return found ? found[0] : null;
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= '0' && char <= '9';
}

/** End index of a quoted string starting at `start`. An unterminated string ends at the line break. */
function scanString(source: string, start: number): number {
  const quote = source[start];
  let i = start + 1;
  while (i < source.length) {
    const char = source[i];
    if (char === '\\') i += 2;
    else if (char === quote) return i + 1;
    else if (char === '\n') return i;
    else i += 1;
  }
  return source.length;
}

/** End index of a template literal starting at the backtick at `start`, including nested `${}` expressions. */
function scanTemplate(source: string, start: number): number {
  let i = start + 1;
  while (i < source.length) {
    const char = source[i];
    if (char === '\\') i += 2;
    else if (char === '`') return i + 1;
    else if (char === '$' && source[i + 1] === '{') i = scanTemplateExpression(source, i + 2);
    else i += 1;
  }
  return source.length;
}

function scanTemplateExpression(source: string, start: number): number {
  let depth = 1;
  let i = start;
  while (i < source.length) {
    const char = source[i];
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    } else if (char === '`') {
      i = scanTemplate(source, i);
      continue;
    } else if (char === "'" || char === '"') {
      i = scanString(source, i);
      continue;
    }
    i += 1;
  }
  return source.length;
}

/** End index of a regex literal at `start`, or -1 when the text does not look like one. */
function scanRegex(source: string, start: number): number {
  let i = start + 1;
  let inClass = false;
  while (i < source.length) {
    const char = source[i];
    if (char === '\n') return -1;
    if (char === '\\') i += 2;
    else if (char === '[') {
      inClass = true;
      i += 1;
    } else if (char === ']') {
      inClass = false;
      i += 1;
    } else if (char === '/' && !inClass) {
      i += 1;
      while (i < source.length && /[a-z]/i.test(source[i] ?? '')) i += 1;
      return i;
    } else i += 1;
  }
  return -1;
}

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
    const next = source[i + 1];
    let end = i + 1;
    let type: TokenType = 'plain';

    if (char === '/' && next === '/') {
      const lineEnd = source.indexOf('\n', i);
      end = lineEnd === -1 ? length : lineEnd;
      type = 'comment';
    } else if (char === '/' && next === '*') {
      const close = source.indexOf('*/', i + 2);
      end = close === -1 ? length : close + 2;
      type = 'comment';
    } else if (char === '"' || char === "'") {
      end = scanString(source, i);
      type = 'string';
    } else if (char === '`') {
      end = scanTemplate(source, i);
      type = 'template';
    } else if (isDigit(char) || (char === '.' && isDigit(next))) {
      const found = matchAt(NUMBER, source, i);
      if (found) {
        end = i + found.length;
        type = 'number';
      }
    } else if (char === '/' && regexAllowed(previous)) {
      const regexEnd = scanRegex(source, i);
      if (regexEnd > i) {
        end = regexEnd;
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
