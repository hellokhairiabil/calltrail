export type Command =
  | { type: 'focus-search' }
  | { type: 'leave-search' }
  | { type: 'select-next' }
  | { type: 'select-previous' }
  | { type: 'open-selected' }
  | { type: 'close-last' };

/**
 * What currently has focus, as far as keys care:
 * - `text-input`: typing happens here, so plain keys belong to the text.
 * - `row`: a callee row, the thing the arrow keys move between.
 * - `scroller`: something that scrolls with the arrow keys, such as the source.
 * - `button`: a control that uses Enter and Space itself.
 * - `other`: the page body or a panel.
 */
export type KeyTarget = 'text-input' | 'row' | 'scroller' | 'button' | 'other';

export interface KeyInput {
  key: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  target: KeyTarget;
}

/**
 * Maps a key to a command, or null when the page should handle it. Two modes fall out of `target`:
 * while a text input has focus only Escape is ours, so `/` can be typed and arrows move inside the text.
 */
export function mapKey({ key, ctrl, meta, alt, target }: KeyInput): Command | null {
  if (ctrl || meta || alt) return null;
  if (key === 'Escape') return { type: 'leave-search' };
  if (target === 'text-input') return null;
  if (key === '/') return { type: 'focus-search' };

  // Past this point the keys drive the trail, which only makes sense when no control or scroller wants them.
  if (target === 'button' || target === 'scroller') return null;
  switch (key) {
    case 'ArrowDown':
      return { type: 'select-next' };
    case 'ArrowUp':
      return { type: 'select-previous' };
    case 'ArrowRight':
    case 'Enter':
      return { type: 'open-selected' };
    case 'ArrowLeft':
    case 'Backspace':
      return { type: 'close-last' };
    default:
      return null;
  }
}
