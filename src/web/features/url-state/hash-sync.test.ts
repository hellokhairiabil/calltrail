import { describe, expect, it } from 'vitest';
import { createHashSync } from './hash-sync.js';

function fakeWindow(initialHash = '') {
  const listeners = new Map<string, Set<() => void>>();
  const pushed: string[] = [];
  const replaced: string[] = [];
  const location = { hash: initialHash, pathname: '/app/', search: '?x=1' };
  const win = {
    location,
    history: {
      pushState(_state: unknown, _title: string, url: string) {
        pushed.push(url);
        location.hash = url.startsWith('#') ? url : '';
      },
      replaceState(_state: unknown, _title: string, url: string) {
        replaced.push(url);
        location.hash = url.startsWith('#') ? url : '';
      },
    },
    addEventListener(type: string, fn: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn);
    },
  };
  const fire = (type: string) => listeners.get(type)?.forEach((fn) => fn());
  return { win: win as unknown as Window, pushed, replaced, location, fire };
}

describe('createHashSync', () => {
  it('reads the trail from the hash', () => {
    const { win } = fakeWindow('#a%23b,c');
    expect(createHashSync(win).read()).toEqual(['a#b', 'c']);
  });

  it('pushes a new entry only when the trail changed', () => {
    const { win, pushed } = fakeWindow();
    const sync = createHashSync(win);
    sync.write(['a#1']);
    sync.write(['a#1']);
    sync.write(['a#1', 'b']);
    expect(pushed).toEqual(['#a%231', '#a%231,b']);
  });

  it('replaces the current entry when asked, and still skips an identical hash', () => {
    const { win, pushed, replaced } = fakeWindow('#a');
    const sync = createHashSync(win);
    sync.write(['b'], { replace: true });
    sync.write(['b'], { replace: true });
    sync.write([], { replace: true });
    expect(pushed).toEqual([]);
    expect(replaced).toEqual(['#b', '/app/?x=1']);
  });

  it('keeps path and query when the trail becomes empty', () => {
    const { win, pushed } = fakeWindow('#a');
    createHashSync(win).write([]);
    expect(pushed).toEqual(['/app/?x=1']);
  });

  it('notifies on history navigation until unsubscribed', () => {
    const { win, location, fire } = fakeWindow('#a');
    const seen: string[][] = [];
    const off = createHashSync(win).subscribe((ids) => seen.push(ids));
    location.hash = '#b,c';
    fire('popstate');
    off();
    fire('hashchange');
    expect(seen).toEqual([['b', 'c']]);
  });
});
