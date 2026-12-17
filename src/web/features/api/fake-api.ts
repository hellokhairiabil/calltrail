import type { Graph, SourceResponse } from '../../../features/graph/index.js';
import { ApiError } from './api.js';
import type { Api } from './api.js';

export interface FakeApiOptions {
  graph: Graph;
  /** Source text per symbol id. Ids missing here answer like the server does: 404. */
  sources?: Record<string, string>;
}

export interface FakeApi extends Api {
  /** Ids requested through `source`, in order, so tests can assert on caching. */
  readonly sourceCalls: string[];
}

/** An in-memory `Api` for tests. */
export function createFakeApi({ graph, sources = {} }: FakeApiOptions): FakeApi {
  const sourceCalls: string[] = [];
  return {
    sourceCalls,
    graph: async () => graph,
    source: async (id): Promise<SourceResponse> => {
      sourceCalls.push(id);
      const symbol = graph.symbols.find((candidate) => candidate.id === id);
      const code = sources[id];
      if (!symbol || code === undefined) throw new ApiError(`Unknown symbol: ${id}`, 404);
      return { symbol, code };
    },
  };
}
