export interface Timers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface HoverIntent {
  /** The pointer entered something. `fire` runs after the delay if the pointer is still there. */
  enter(key: string): void;
  /** The pointer left. A pending `fire` is cancelled, so passing through does nothing. */
  leave(): void;
}

/** Delays an action until the pointer has rested on the same thing, so sweeping across a list stays quiet. */
export function createHoverIntent(delayMs: number, fire: (key: string) => void, timers: Timers = globalThis): HoverIntent {
  let handle: unknown;
  let pending = false;
  const cancel = (): void => {
    if (pending) timers.clearTimeout(handle);
    pending = false;
  };
  return {
    enter(key) {
      cancel();
      pending = true;
      handle = timers.setTimeout(() => {
        pending = false;
        fire(key);
      }, delayMs);
    },
    leave: cancel,
  };
}
