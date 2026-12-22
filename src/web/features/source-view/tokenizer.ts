import { readCode } from './code.js';
import { createScanner } from './scanner.js';
import { foldTemplate, readTemplate } from './template.js';
import { joinPlain } from './tokens.js';
import type { Token } from './tokens.js';

/**
 * Splits JavaScript into highlightable pieces. It is a scanner, not a parser: it never throws, never
 * drops a character, and the pieces joined together are always exactly the input.
 */
export function tokenize(source: string): Token[] {
  const scanner = createScanner(source);
  while (scanner.at < source.length) {
    const frame = scanner.frames[scanner.frames.length - 1];
    if (frame?.kind === 'template') readTemplate(scanner, frame);
    else readCode(scanner);
  }
  const unfinished = scanner.frames.find((frame) => frame.kind === 'template');
  if (unfinished) foldTemplate(scanner, unfinished);
  return joinPlain(scanner.tokens);
}
