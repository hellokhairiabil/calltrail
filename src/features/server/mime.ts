import path from 'node:path';

const UTF8 = '; charset=utf-8';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html' + UTF8,
  '.js': 'text/javascript' + UTF8,
  '.mjs': 'text/javascript' + UTF8,
  '.css': 'text/css' + UTF8,
  '.json': 'application/json' + UTF8,
  '.map': 'application/json' + UTF8,
  '.svg': 'image/svg+xml' + UTF8,
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export const JSON_CONTENT_TYPE = CONTENT_TYPES['.json']!;

/** Content-Type for a file name, judged by its extension only. */
export function contentTypeFor(file: string): string {
  return CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}
