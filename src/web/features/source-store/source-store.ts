import type { Api } from '../api/index.js';

export interface SourceStore {
  /** The cached code, if this symbol was loaded before. */
  peek(id: string): string | undefined;
  /** Loads the code once. Concurrent callers share one request; failures are not remembered, so retrying works. */
  load(id: string): Promise<string>;
  /** Starts loading without caring about the result, for hover intent. */
  prefetch(id: string): void;
}

export function createSourceStore(api: Pick<Api, 'source'>): SourceStore {
  const done = new Map<string, string>();
  const pending = new Map<string, Promise<string>>();

  function load(id: string): Promise<string> {
    const cached = done.get(id);
    if (cached !== undefined) return Promise.resolve(cached);
    const running = pending.get(id);
    if (running) return running;

    const request = api
      .source(id)
      .then((response) => {
        done.set(id, response.code);
        return response.code;
      })
      .finally(() => pending.delete(id));
    pending.set(id, request);
    return request;
  }

  return {
    peek: (id) => done.get(id),
    load,
    prefetch(id) {
      load(id).catch(() => undefined);
    },
  };
}
