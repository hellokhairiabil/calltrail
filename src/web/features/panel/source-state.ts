/**
 * Where a panel's source is in its life. Only these four shapes exist, so a panel can never be "loading
 * and failed" at once. Loading carries a token: a response is accepted only if its token is still the
 * current one, which is what keeps a stale response from overwriting a newer request.
 */
export type SourceState =
  | { status: 'idle' }
  | { status: 'loading'; token: number }
  | { status: 'ready'; code: string }
  | { status: 'error'; message: string };

export const idle: SourceState = { status: 'idle' };

/** Begins a request. Every call gets a new token, which retires any response still on its way. */
export function startLoading(_state: SourceState, token: number): SourceState {
  return { status: 'loading', token };
}

/** Accepts a response only when it belongs to the request that is still current. */
export function succeed(state: SourceState, token: number, code: string): SourceState {
  return state.status === 'loading' && state.token === token ? { status: 'ready', code } : state;
}

export function fail(state: SourceState, token: number, message: string): SourceState {
  return state.status === 'loading' && state.token === token ? { status: 'error', message } : state;
}
