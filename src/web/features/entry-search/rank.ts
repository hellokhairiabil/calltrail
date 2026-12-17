import type { SymbolInfo } from '../../../features/graph/index.js';

/** Lower is better. Name matches always beat path matches. */
export type MatchTier = 'exact' | 'name-prefix' | 'name-substring' | 'name-subsequence' | 'path-prefix' | 'path-substring' | 'path-subsequence';

const TIERS: readonly MatchTier[] = ['exact', 'name-prefix', 'name-substring', 'name-subsequence', 'path-prefix', 'path-substring', 'path-subsequence'];

export interface SearchResult {
  symbol: SymbolInfo;
  tier: MatchTier;
  /** Indexes in `symbol.name` that matched, for highlighting. Empty for path matches. */
  positions: number[];
}

interface Entry {
  symbol: SymbolInfo;
  /** Lowercased name. */
  name: string;
  /** For each UTF-16 index of `name`, the index in the original name it came from. Null when they line up. */
  origin: readonly number[] | null;
  file: string;
  order: number;
}

export interface SearchIndex {
  readonly size: number;
  readonly entries: readonly Entry[];
}

const ASCII = /^[\x00-\x7f]*$/;

/**
 * Lowercases a name. `toLowerCase` can change the length (for example U+0130 becomes two code units), so
 * non-ASCII names also get a map from lowered indexes back to the original ones.
 */
function lowerName(original: string): { name: string; origin: readonly number[] | null } {
  if (ASCII.test(original)) return { name: original.toLowerCase(), origin: null };
  let name = '';
  const origin: number[] = [];
  let at = 0;
  for (const char of original) {
    const lowered = char.toLowerCase();
    for (let unit = 0; unit < lowered.length; unit += 1) origin.push(at);
    name += lowered;
    at += char.length;
  }
  return { name, origin };
}

/** Positions in the lowered name mapped to the original name, without duplicates. */
function toOriginal(positions: number[], origin: readonly number[] | null): number[] {
  if (origin === null) return positions;
  return [...new Set(positions.map((position) => origin[position] ?? 0))];
}

/** Lowercases once, so ranking a keystroke does no allocation per symbol beyond the result. */
export function createSearchIndex(symbols: readonly SymbolInfo[]): SearchIndex {
  const entries = symbols.map((symbol, order) => ({ symbol, ...lowerName(symbol.name), file: symbol.file.toLowerCase(), order }));
  return { size: entries.length, entries };
}

/** Indexes of `needle` as a subsequence of `haystack`, matched greedily from the left, or null. */
function subsequence(haystack: string, needle: string): number[] | null {
  const positions: number[] = [];
  let from = 0;
  for (const char of needle) {
    const at = haystack.indexOf(char, from);
    if (at === -1) return null;
    positions.push(at);
    from = at + 1;
  }
  return positions;
}

function range(start: number, length: number): number[] {
  return Array.from({ length }, (_, offset) => start + offset);
}

function classify(entry: Entry, query: string): { tier: MatchTier; positions: number[] } | null {
  const match = classifyLowered(entry, query);
  return match && { tier: match.tier, positions: toOriginal(match.positions, entry.origin) };
}

function classifyLowered(entry: Entry, query: string): { tier: MatchTier; positions: number[] } | null {
  const { name, file } = entry;
  if (name === query) return { tier: 'exact', positions: range(0, query.length) };
  if (name.startsWith(query)) return { tier: 'name-prefix', positions: range(0, query.length) };
  const at = name.indexOf(query);
  if (at !== -1) return { tier: 'name-substring', positions: range(at, query.length) };
  const inName = subsequence(name, query);
  if (inName) return { tier: 'name-subsequence', positions: inName };
  if (file.startsWith(query)) return { tier: 'path-prefix', positions: [] };
  if (file.includes(query)) return { tier: 'path-substring', positions: [] };
  if (subsequence(file, query)) return { tier: 'path-subsequence', positions: [] };
  return null;
}

export interface RankOptions {
  limit: number;
  /** Symbols for which this returns true are left out, for example `<module>` symbols. */
  exclude?: (symbol: SymbolInfo) => boolean;
}

/**
 * Ranks symbols for a query: name match first (exact, prefix, substring, subsequence), then path match in
 * the same order, case-insensitive. Within a tier shorter names come first, then input order, so the ranking
 * is stable. An empty query lists the first symbols in input order. Only matching symbols are ever returned.
 */
export function rank(index: SearchIndex, rawQuery: string, { limit, exclude }: RankOptions): SearchResult[] {
  const query = rawQuery.trim().toLowerCase();
  const candidates = exclude ? index.entries.filter((entry) => !exclude(entry.symbol)) : index.entries;

  if (query === '') {
    return candidates.slice(0, limit).map((entry) => ({ symbol: entry.symbol, tier: 'exact', positions: [] }));
  }

  const scored: { entry: Entry; tier: number; result: SearchResult }[] = [];
  for (const entry of candidates) {
    const match = classify(entry, query);
    if (match) scored.push({ entry, tier: TIERS.indexOf(match.tier), result: { symbol: entry.symbol, ...match } });
  }
  scored.sort((a, b) => a.tier - b.tier || a.entry.name.length - b.entry.name.length || a.entry.order - b.entry.order);
  return scored.slice(0, limit).map((item) => item.result);
}
