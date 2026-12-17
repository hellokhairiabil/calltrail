import type { ErrorResponse, Graph } from '../graph/index.js';
import type { SourceErrorReason, SourceReader } from '../source/index.js';

export interface ApiReply {
  status: number;
  payload: Graph | ErrorResponse | object;
}

const SOURCE_FAILURES: Record<SourceErrorReason, ApiReply> = {
  'not-found': { status: 404, payload: { error: 'Unknown symbol id.' } },
  forbidden: { status: 403, payload: { error: 'The source file is outside the analysed project.' } },
  unreadable: { status: 500, payload: { error: 'The source file could not be read.' } },
};

export const apiError = (status: number, error: string): ApiReply => ({ status, payload: { error } });

export interface ApiDeps {
  graph: Graph;
  source: SourceReader;
}

/**
 * The graph as sent to clients. `root` is an absolute path on the user's disk,
 * so only its last segment goes out; every other path in the graph is relative.
 */
export function publicGraph(graph: Graph): Graph {
  const name = graph.root.split('/').filter(Boolean).pop() ?? '';
  return { ...graph, root: name };
}

/** Handles one `/api/*` path. Bodies never contain file system paths. */
export async function handleApi(
  rawPath: string,
  query: URLSearchParams,
  deps: ApiDeps,
): Promise<ApiReply> {
  if (rawPath === '/api/graph') return { status: 200, payload: deps.graph };
  if (rawPath === '/api/source') return handleSource(query, deps.source);
  return apiError(404, 'Unknown API endpoint.');
}

async function handleSource(query: URLSearchParams, source: SourceReader): Promise<ApiReply> {
  const id = query.get('id');
  if (!id) return apiError(400, 'Missing id parameter.');
  const result = await source.read(id);
  return result.ok ? { status: 200, payload: result.response } : SOURCE_FAILURES[result.reason];
}
