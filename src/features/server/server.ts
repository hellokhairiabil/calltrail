import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Graph } from '../graph/index.js';
import { createSourceReader } from '../source/index.js';
import { handleApi, publicGraph } from './api.js';
import type { ApiDeps } from './api.js';
import { isAllowedHost } from './host-guard.js';
import { sendFile, sendJson } from './reply.js';
import { isApiPath, parseTarget } from './request-target.js';
import { findStaticFile } from './static-files.js';

export interface ServerOptions {
  graph: Graph;
  /** Directory holding index.html and the built web app. */
  webRoot: string;
  /** 0 picks a free port. */
  port: number;
  host: string;
}

export interface RunningServer {
  url: string;
  close(): Promise<void>;
}

/** How long open connections get to finish before close() cuts them. */
const CLOSE_GRACE_MS = 500;

const NO_STORE = { 'Cache-Control': 'no-store' };

function isApiRequest(req: IncomingMessage): boolean {
  const target = parseTarget(req.url);
  return target !== null && isApiPath(target.rawPath);
}

function createHandler(options: ServerOptions, getPort: () => number) {
  const api: ApiDeps = {
    graph: publicGraph(options.graph),
    source: createSourceReader(options.graph),
  };

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isAllowedHost(req.headers.host, getPort(), options.host)) {
      return sendJson(req, res, 403, { error: 'Host not allowed.' }, isApiRequest(req) ? NO_STORE : {});
    }
    const target = parseTarget(req.url);
    if (target === null) return sendJson(req, res, 400, { error: 'Malformed request target.' });
    const apiPath = isApiPath(target.rawPath);
    const extra = apiPath ? NO_STORE : {};
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(req, res, 405, { error: 'Method not allowed.' }, { ...extra, Allow: 'GET, HEAD' });
    }
    if (apiPath) {
      const reply = await handleApi(target.rawPath, target.query, api);
      return sendJson(req, res, reply.status, reply.payload, NO_STORE);
    }
    const file = await findStaticFile(options.webRoot, target.rawPath);
    if (file === null) return sendJson(req, res, 404, { error: 'Not found.' });
    sendFile(req, res, file);
  }

  return (req: IncomingMessage, res: ServerResponse): void => {
    route(req, res).catch(() => {
      if (res.headersSent) res.destroy();
      else sendJson(req, res, 500, { error: 'Internal server error.' }, isApiRequest(req) ? NO_STORE : {});
    });
  };
}

function listen(server: Server, port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      reject(
        error.code === 'EADDRINUSE'
          ? new Error(`Port ${port} is already in use on ${host}. Pick another with --port.`)
          : new Error(`Cannot listen on ${host}:${port}: ${error.message}`),
      );
    });
    server.listen(port, host, () => resolve((server.address() as AddressInfo).port));
  });
}

/** The host to show in the URL: wildcard addresses are reached through localhost. */
function displayHost(host: string): string {
  if (host === '0.0.0.0' || host === '::' || host === '') return 'localhost';
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => server.closeAllConnections(), CLOSE_GRACE_MS);
    server.close((error) => {
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    });
    server.closeIdleConnections();
  });
}

/** Starts the HTTP server described in docs/api.md. */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  let boundPort = options.port;
  const server = createServer(createHandler(options, () => boundPort));
  boundPort = await listen(server, options.port, options.host);
  return {
    url: `http://${displayHost(options.host)}:${boundPort}`,
    close: () => closeServer(server),
  };
}
