import { readCode } from './code.js';
import { readTag, readText } from './jsx.js';
import { createScanner } from './scanner.js';
import type { Scanner } from './scanner.js';
import { foldTemplate, readTemplate } from './template.js';
import { joinPlain } from './tokens.js';
import type { Token } from './tokens.js';

export interface TokenizeOptions {
  /** Whether the source can hold JSX. Without it `<T>value` is a cast. */
  jsx?: boolean;
}

/**
 * Splits JavaScript or TypeScript into highlightable pieces. It is a scanner, not a parser: it never throws, never
 * drops a character, and the pieces joined together are always exactly the input.
 */
export function tokenize(source: string, { jsx = false }: TokenizeOptions = {}): Token[] {
  const scanner = createScanner(source, jsx);
  while (scanner.at < source.length) readNext(scanner);
  const unfinished = scanner.frames.find((frame) => frame.kind === 'template');
  if (unfinished) foldTemplate(scanner, unfinished);
  return joinPlain(scanner.tokens);
}

/** What is open around the cursor decides how the next piece is read. */
function readNext(scanner: Scanner): void {
  const frame = scanner.frames[scanner.frames.length - 1];
  if (frame?.kind === 'template') readTemplate(scanner, frame);
  else if (frame?.kind === 'tag') readTag(scanner, frame);
  else if (frame?.kind === 'text') readText(scanner);
  else readCode(scanner);
}
