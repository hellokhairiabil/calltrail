/** Text in quotes, which may be cut short, or whitespace and the member access that may follow it. */
const QUOTED_OR_SPACE = /(["'`]).*?(?:\1|$)|\s+(\??\.(?![.\d]))?/g;

/**
 * Puts a callee on one line, without the whitespace that only lays out a chain: `db.select().from`. Text in
 * quotes stays as it is, because `'.menu .item'` and `'.menu.item'` select different things.
 */
export function onOneLine(callee: string): string {
  return callee.replace(QUOTED_OR_SPACE, (match, quote?: string, access?: string) => (quote ? match : (access ?? ' ')));
}
