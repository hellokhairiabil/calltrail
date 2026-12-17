import { mapKey } from './keys.js';
import type { Command, KeyTarget } from './keys.js';

function classify(target: EventTarget | null): KeyTarget {
  if (!(target instanceof Element)) return 'other';
  if (target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return 'text-input';
  if (target.closest('[data-callee-row]')) return 'row';
  if (target.closest('.src')) return 'scroller';
  if (target.closest('button, summary, a, [role="button"]')) return 'button';
  return 'other';
}

/**
 * Listens for keys on the document and reports commands. The handler returns true when it used the command;
 * only then is the browser's own behaviour (scrolling, history back) cancelled.
 */
export function bindKeyboard(doc: Document, handle: (command: Command, event: KeyboardEvent) => boolean): () => void {
  const listener = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing) return;
    const command = mapKey({
      key: event.key,
      ctrl: event.ctrlKey,
      meta: event.metaKey,
      alt: event.altKey,
      target: classify(event.target),
    });
    if (command && handle(command, event)) event.preventDefault();
  };
  doc.addEventListener('keydown', listener);
  return () => doc.removeEventListener('keydown', listener);
}
