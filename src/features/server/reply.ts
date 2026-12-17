import type { IncomingMessage, ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import { JSON_CONTENT_TYPE, contentTypeFor } from './mime.js';
import type { StaticFile } from './static-files.js';

const BASE_HEADERS = { 'X-Content-Type-Options': 'nosniff' };

function isHead(req: IncomingMessage): boolean {
  return req.method === 'HEAD';
}

/** Sends a JSON body. `/api` responses are never cacheable. */
export function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  payload: object,
  extraHeaders: Record<string, string> = {},
): void {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    ...BASE_HEADERS,
    'Content-Type': JSON_CONTENT_TYPE,
    'Content-Length': body.length,
    ...extraHeaders,
  });
  res.end(isHead(req) ? undefined : body);
}

/** Streams a static file; a read error after the headers went out drops the connection. */
export function sendFile(req: IncomingMessage, res: ServerResponse, file: StaticFile): void {
  res.writeHead(200, {
    ...BASE_HEADERS,
    'Content-Type': contentTypeFor(file.realPath),
    'Content-Length': file.size,
  });
  if (isHead(req)) {
    res.end();
    return;
  }
  const stream = createReadStream(file.realPath);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}
