import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHoverIntent } from './hover-intent.js';

describe('createHoverIntent', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires once the pointer has rested for the delay', () => {
    const fire = vi.fn();
    const intent = createHoverIntent(100, fire);
    intent.enter('a');
    vi.advanceTimersByTime(99);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledWith('a');
  });

  it('does nothing when the pointer just passes through', () => {
    const fire = vi.fn();
    const intent = createHoverIntent(100, fire);
    intent.enter('a');
    vi.advanceTimersByTime(40);
    intent.leave();
    vi.advanceTimersByTime(500);
    expect(fire).not.toHaveBeenCalled();
  });

  it('only fires for the row the pointer ended on', () => {
    const fire = vi.fn();
    const intent = createHoverIntent(100, fire);
    intent.enter('a');
    vi.advanceTimersByTime(60);
    intent.enter('b');
    vi.advanceTimersByTime(60);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(fire.mock.calls).toEqual([['b']]);
  });
});
