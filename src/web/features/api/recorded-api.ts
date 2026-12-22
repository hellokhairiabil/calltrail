import type { Graph } from '../../../features/graph/index.js';
import { ApiError } from './api.js';
import type { Api } from './api.js';

/** What `scripts/record-demo.mjs` writes: a graph, and the source text of each symbol in it. */
interface Recording {
  graph: Graph;
  sources: Record<string, string>;
}

/** Answers from one recorded file, so the app can run on a host without the calltrail server. */
export function createRecordedApi(url: string, fetchFn: (input: string) => Promise<Response> = (input) => fetch(input)): Api {
  let loading: Promise<Recording> | undefined;

  const load = async (): Promise<Recording> => {
    const response = await fetchFn(url);
    if (!response.ok) throw new ApiError('The recorded project could not be loaded.', response.status);
    return (await response.json()) as Recording;
  };
  const recording = (): Promise<Recording> => (loading ??= load());

  return {
    graph: async () => (await recording()).graph,
    async source(id) {
      const { graph, sources } = await recording();
      const symbol = graph.symbols.find((candidate) => candidate.id === id);
      const code = sources[id];
      if (!symbol || code === undefined) throw new ApiError('Unknown symbol id.', 404);
      return { symbol, code };
    },
  };
}
