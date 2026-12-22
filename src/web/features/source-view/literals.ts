const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y;

/** What a sticky pattern matches at `index`, or null. */
export function matchAt(pattern: RegExp, source: string, index: number): string | null {
  pattern.lastIndex = index;
  const found = pattern.exec(source);
  return found ? found[0] : null;
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= '0' && char <= '9';
}

export function startsNumber(source: string, start: number): boolean {
  return isDigit(source[start]) || (source[start] === '.' && isDigit(source[start + 1]));
}

/** End index of the number at `start`. */
export function numberEnd(source: string, start: number): number {
  return start + (matchAt(NUMBER, source, start)?.length ?? 0);
}

/** The "#!" that names the program in the first line of a script counts as well. */
export function startsComment(source: string, start: number): boolean {
  return source.startsWith('//', start) || source.startsWith('/*', start) || (start === 0 && source.startsWith('#!'));
}

/** End index of the comment at `start`. A block comment that is never closed runs to the end. */
export function commentEnd(source: string, start: number): number {
  const isBlock = source[start + 1] === '*';
  const close = source.indexOf(isBlock ? '*/' : '\n', start + 2);
  if (close === -1) return source.length;
  return isBlock ? close + 2 : close;
}

/** End index of a quoted string starting at `start`. An unterminated string ends at the line break. */
export function stringEnd(source: string, start: number): number {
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

/** End index of the string of a JSX attribute. It may span lines and has no escapes, so only its quote ends it. */
export function attributeEnd(source: string, start: number): number {
  const close = source.indexOf(source.charAt(start), start + 1);
  if (close !== -1) return close + 1;
  const lineEnd = source.indexOf('\n', start);
  return lineEnd === -1 ? source.length : lineEnd;
}

/** End index of the text of a template from `start` on, which is where a "${" or the closing backtick begins. */
export function templateTextEnd(source: string, start: number): number {
  let i = start;
  while (i < source.length && source[i] !== '`' && !source.startsWith('${', i)) i += source[i] === '\\' ? 2 : 1;
  return i;
}

/** End index of a regex literal at `start`, or -1 when the text does not look like one. */
export function regexEnd(source: string, start: number): number {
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
