export type TokenType = 'plain' | 'comment' | 'string' | 'template' | 'number' | 'keyword' | 'regex';

export interface Token {
  type: TokenType;
  text: string;
}
