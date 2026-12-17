import type { ErrorResponse } from '../../../features/graph/index.js';
import { ApiError } from './api.js';
import type { Api } from './api.js';

type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** Reads the message of an `ErrorResponse`, falling back to the HTTP status text. */
async function describeFailure(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as Partial<ErrorResponse>;
    if (typeof body.error === 'string' && body.error !== '') return body.error;
  } catch {
    // The body was not JSON; the status line is all we have.
  }
  return response.statusText || `Request failed with status ${response.status}`;
}

/** The only place that talks to the network. URLs are relative so the app works under any base path. */
export function createFetchApi(fetchFn: FetchLike = (input, init) => fetch(input, init)): Api {
  async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
    let response: Response;
    try {
      response = await fetchFn(url, { signal });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError('Could not reach the calltrail server.', 0);
    }
    if (!response.ok) throw new ApiError(await describeFailure(response), response.status);
    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError('The server sent a response that is not valid JSON.', response.status);
    }
  }

  return {
    graph: (signal) => getJson('api/graph', signal),
    source: (id, signal) => getJson(`api/source?id=${encodeURIComponent(id)}`, signal),
  };
}
