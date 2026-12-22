/**
 * Returns lines `start`..`end` (1-based, inclusive) of `text` joined with "\n".
 * The range is clamped to the text, so a file that shrank yields what is left.
 */
export function sliceLines(text: string, start: number, end: number): string {
  const lines = text.split(/\r?\n/);
  const from = Math.max(1, start);
  const to = Math.min(lines.length, end);
  return from > to ? '' : lines.slice(from - 1, to).join('\n');
}
