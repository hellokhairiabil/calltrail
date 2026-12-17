import type { Token } from './tokenizer.js';

/**
 * Cuts tokens at every line break so each source line can be rendered on its own. Multi-line tokens, such as
 * block comments and template strings, continue with the same type on the next line.
 * The result always has one entry per line: `text.split('\n').length`.
 */
export function splitIntoLines(tokens: readonly Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const token of tokens) {
    const pieces = token.text.split('\n');
    pieces.forEach((piece, index) => {
      if (index > 0) lines.push([]);
      if (piece !== '') lines[lines.length - 1]?.push({ type: token.type, text: piece });
    });
  }
  return lines;
}

/** Converts absolute call-site lines to 1-based lines inside a symbol's source, dropping the ones outside it. */
export function toLocalLines(absolute: readonly number[], startLine: number, lineCount: number): number[] {
  const local: number[] = [];
  for (const line of absolute) {
    const index = line - startLine + 1;
    if (index >= 1 && index <= lineCount) local.push(index);
  }
  return local;
}
