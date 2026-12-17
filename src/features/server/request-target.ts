export interface RequestTarget {
  /** Raw path as sent, not normalised, so `..` segments stay visible to the checks. */
  rawPath: string;
  query: URLSearchParams;
}

/** Splits a request target such as `/api/source?id=a` into path and query. Null when malformed. */
export function parseTarget(raw: string | undefined): RequestTarget | null {
  if (raw === undefined || !raw.startsWith('/')) return null;
  const hash = raw.indexOf('#');
  const noHash = hash === -1 ? raw : raw.slice(0, hash);
  const mark = noHash.indexOf('?');
  const rawPath = mark === -1 ? noHash : noHash.slice(0, mark);
  const query = new URLSearchParams(mark === -1 ? '' : noHash.slice(mark + 1));
  return { rawPath, query };
}

export function isApiPath(rawPath: string): boolean {
  return rawPath === '/api' || rawPath.startsWith('/api/');
}
