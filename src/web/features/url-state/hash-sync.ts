import { decodeHash, encodeHash } from './hash-codec.js';

type HashWindow = Pick<Window, 'location' | 'history' | 'addEventListener' | 'removeEventListener'>;

export interface HashSync {
  /** The ids in the current URL hash. */
  read(): string[];
  /**
   * Puts the trail into the URL. Writing what is already there does nothing, so no history entry is added.
   * With `replace` the current entry is rewritten instead of a new one pushed.
   */
  write(ids: readonly string[], options?: { replace?: boolean }): void;
  /** Calls back when the user navigates history or edits the hash by hand. Returns an unsubscribe function. */
  subscribe(listener: (ids: string[]) => void): () => void;
}

export function createHashSync(win: HashWindow = window): HashSync {
  const read = (): string[] => decodeHash(win.location.hash);

  return {
    read,
    write(ids, options = {}) {
      const hash = encodeHash(ids);
      if (hash === win.location.hash) return;
      // pushState keeps the Back button useful and, unlike assigning `location.hash`, fires no event for ourselves.
      const url = hash === '' ? `${win.location.pathname}${win.location.search}` : hash;
      if (options.replace) win.history.replaceState(null, '', url);
      else win.history.pushState(null, '', url);
    },
    subscribe(listener) {
      const handler = (): void => listener(read());
      win.addEventListener('popstate', handler);
      win.addEventListener('hashchange', handler);
      return () => {
        win.removeEventListener('popstate', handler);
        win.removeEventListener('hashchange', handler);
      };
    },
  };
}
