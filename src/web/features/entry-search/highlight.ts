export interface Segment {
  text: string;
  matched: boolean;
}

/**
 * Splits `name` into runs for highlighting. `positions` are UTF-16 code unit indexes, as `rank` reports
 * them; a surrogate pair is never split, and counts as matched when either of its units is.
 */
export function highlightSegments(name: string, positions: readonly number[]): Segment[] {
  const matched = new Set(positions);
  const segments: Segment[] = [];
  let index = 0;
  while (index < name.length) {
    const code = name.charCodeAt(index);
    const isPair = code >= 0xd800 && code <= 0xdbff && index + 1 < name.length && (name.charCodeAt(index + 1) & 0xfc00) === 0xdc00;
    const width = isPair ? 2 : 1;
    const isMatch = matched.has(index) || (isPair && matched.has(index + 1));
    const last = segments[segments.length - 1];
    const text = name.slice(index, index + width);
    if (last && last.matched === isMatch) last.text += text;
    else segments.push({ text, matched: isMatch });
    index += width;
  }
  return segments;
}
