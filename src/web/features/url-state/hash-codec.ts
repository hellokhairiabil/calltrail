/** The trail in the URL hash: ids joined with commas, each one passed through `encodeURIComponent`. */
export function encodeHash(ids: readonly string[]): string {
  return ids.length === 0 ? '' : `#${ids.map(encodeURIComponent).join(',')}`;
}

/** Reads ids back out of `location.hash`. Malformed pieces are skipped instead of failing the whole link. */
export function decodeHash(hash: string): string[] {
  const body = hash.startsWith('#') ? hash.slice(1) : hash;
  if (body === '') return [];
  const ids: string[] = [];
  for (const piece of body.split(',')) {
    if (piece === '') continue;
    try {
      ids.push(decodeURIComponent(piece));
    } catch {
      // A stray "%" that is not an escape: this id cannot exist, so drop it.
    }
  }
  return ids;
}
