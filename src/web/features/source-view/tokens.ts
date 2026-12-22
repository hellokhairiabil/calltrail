export type TokenType = 'plain' | 'comment' | 'string' | 'template' | 'number' | 'keyword' | 'regex' | 'tag';

export interface Token {
  type: TokenType;
  text: string;
}

/** Joins neighbouring plain pieces, because only the other types need an element of their own on the page. */
export function joinPlain(tokens: readonly Token[]): Token[] {
  const joined: Token[] = [];
  for (const { type, text } of tokens) {
    const last = joined[joined.length - 1];
    if (type === 'plain' && last?.type === 'plain') last.text += text;
    else joined.push({ type, text });
  }
  return joined;
}
