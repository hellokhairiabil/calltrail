import { templateTextEnd } from './literals.js';
import { take } from './scanner.js';
import type { Scanner, TemplateFrame } from './scanner.js';

export function openTemplate(scanner: Scanner): void {
  scanner.frames.push({ kind: 'template', start: scanner.at, tokensBefore: scanner.tokens.length });
  take(scanner, 'template', scanner.at + 1);
}

/** Reads on inside a template, where the code in `${…}` is read as code. */
export function readTemplate(scanner: Scanner, template: TemplateFrame): void {
  const { source, at, frames } = scanner;
  if (source.startsWith('${', at)) {
    take(scanner, 'template', at + 2);
    frames.push({ kind: 'code', close: '}' });
    scanner.previous = undefined;
  } else if (source[at] === '`') {
    take(scanner, 'template', at + 1);
    frames.pop();
    foldTemplate(scanner, template);
  } else take(scanner, 'template', templateTextEnd(source, at));
}

/** Replaces the pieces found inside a template by one, because a template is shown as a whole. */
export function foldTemplate({ source, at, tokens }: Scanner, { start, tokensBefore }: TemplateFrame): void {
  tokens.splice(tokensBefore, Infinity, { type: 'template', text: source.slice(start, at) });
}
