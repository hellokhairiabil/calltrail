import type { EdgeKind, SymbolKind } from '../../../features/graph/index.js';

const plural = new Intl.PluralRules('en');

/** "1 call", "3 calls". */
export function countLabel(count: number, noun: string): string {
  return `${count} ${plural.select(count) === 'one' ? noun : `${noun}s`}`;
}

const USE_NOUN: Record<EdgeKind, string> = {
  call: 'call',
  new: 'call',
  render: 'render',
  callback: 'reference',
};

/** "3 calls", "2 renders", "1 reference", and "4 uses" for a mix, because no closer word fits all of them. */
export function usesLabel(count: number, kinds: readonly EdgeKind[]): string {
  const [first = 'use', ...others] = kinds.map((kind) => USE_NOUN[kind]);
  return countLabel(count, others.every((noun) => noun === first) ? first : 'use');
}

/** "line 4", "lines 4, 9", "lines 4, 9, 12 and 2 more". */
export function linesLabel(lines: readonly number[], shown = 3): string {
  if (lines.length === 0) return '';
  if (lines.length === 1) return `line ${lines[0]}`;
  const head = lines.slice(0, shown).join(', ');
  const rest = lines.length - shown;
  return rest > 0 ? `lines ${head} and ${rest} more` : `lines ${head}`;
}

const SHORT_KIND: Record<SymbolKind, string> = {
  function: 'fn',
  arrow: 'arrow',
  method: 'method',
  constructor: 'new',
  class: 'class',
  module: 'module',
};

/** The few letters shown in a kind badge. */
export function kindBadge(kind: SymbolKind): string {
  return SHORT_KIND[kind];
}

const LONG_KIND: Record<SymbolKind, string> = {
  function: 'function',
  arrow: 'arrow function',
  method: 'method',
  constructor: 'constructor',
  class: 'class',
  module: 'module',
};

/** The kind in words, for screen readers. */
export function kindName(kind: SymbolKind): string {
  return LONG_KIND[kind];
}
