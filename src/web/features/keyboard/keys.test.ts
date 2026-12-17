import { describe, expect, it } from 'vitest';
import { mapKey } from './keys.js';
import type { KeyInput, KeyTarget } from './keys.js';

const press = (key: string, target: KeyTarget = 'other', mods: Partial<KeyInput> = {}) =>
  mapKey({ key, target, ctrl: false, meta: false, alt: false, ...mods });

describe('mapKey', () => {
  it('opens search with a slash outside inputs', () => {
    expect(press('/')).toEqual({ type: 'focus-search' });
    expect(press('/', 'row')).toEqual({ type: 'focus-search' });
    expect(press('/', 'scroller')).toEqual({ type: 'focus-search' });
  });

  it('never steals the slash or the navigation keys while typing', () => {
    for (const key of ['/', 'ArrowDown', 'ArrowLeft', 'Backspace', 'Enter']) {
      expect(press(key, 'text-input'), key).toBeNull();
    }
  });

  it('lets Escape leave search from anywhere', () => {
    for (const target of ['text-input', 'row', 'button', 'other', 'scroller'] as const) {
      expect(press('Escape', target)).toEqual({ type: 'leave-search' });
    }
  });

  it('maps the trail keys on rows and the page', () => {
    for (const target of ['row', 'other'] as const) {
      expect(press('ArrowDown', target)).toEqual({ type: 'select-next' });
      expect(press('ArrowUp', target)).toEqual({ type: 'select-previous' });
      expect(press('ArrowRight', target)).toEqual({ type: 'open-selected' });
      expect(press('Enter', target)).toEqual({ type: 'open-selected' });
      expect(press('ArrowLeft', target)).toEqual({ type: 'close-last' });
      expect(press('Backspace', target)).toEqual({ type: 'close-last' });
    }
  });

  it('leaves buttons and scrollers alone so they keep their own keys', () => {
    expect(press('Enter', 'button')).toBeNull();
    expect(press('ArrowDown', 'scroller')).toBeNull();
  });

  it('ignores chords such as Ctrl+Backspace and Alt+ArrowLeft', () => {
    expect(press('Backspace', 'other', { ctrl: true })).toBeNull();
    expect(press('ArrowLeft', 'other', { alt: true })).toBeNull();
    expect(press('/', 'other', { meta: true })).toBeNull();
    expect(press('Escape', 'other', { ctrl: true })).toBeNull();
  });

  it('ignores unrelated keys', () => {
    expect(press('a')).toBeNull();
    expect(press('Tab')).toBeNull();
  });
});
