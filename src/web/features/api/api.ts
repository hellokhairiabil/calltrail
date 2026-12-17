import type { Graph, SourceResponse } from '../../../features/graph/index.js';

/** Everything the app needs from the server. Features depend on this interface, never on `fetch`. */
export interface Api {
  graph(signal?: AbortSignal): Promise<Graph>;
  source(id: string, signal?: AbortSignal): Promise<SourceResponse>;
}

/** Failure of a request. `status` is 0 when the server could not be reached at all. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}
