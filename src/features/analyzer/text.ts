import type { Node } from 'ts-morph';

/** A node's source text with "\n" line breaks, so CRLF files give the same graph as LF files. */
export const textOf = (node: Node): string => node.getText().replace(/\r\n/g, '\n');
