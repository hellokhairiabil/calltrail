import { h } from '../../shared/dom.js';
import { FILTER_KEYS, defaultFilters, toggleFilter } from './filters.js';
import type { FilterKey, FilterState } from './filters.js';

const LABELS: Record<FilterKey, { text: string; title: string }> = {
  hideExternal: { text: 'external', title: 'Hide uses of code outside the project' },
  hideUnresolved: { text: 'unresolved', title: 'Hide uses that could not be resolved' },
  hideCallbacks: { text: 'callbacks', title: 'Hide functions that are only passed by reference' },
  hideModules: { text: 'module', title: 'Hide <module> symbols from search and from "Used by"' },
};

export interface FiltersToolbar {
  readonly element: HTMLElement;
  /** Shows a state that was set from outside without calling `onChange`. */
  set(state: FilterState): void;
}

export function createFiltersToolbar(onChange: (state: FilterState) => void): FiltersToolbar {
  let state = defaultFilters;
  const buttons = new Map<FilterKey, HTMLButtonElement>();

  const group = h('div', { class: 'filters', attrs: { role: 'group', 'aria-label': 'Hide from lists' } }, [
    h('span', { class: 'filters-label', text: 'Hide', attrs: { 'aria-hidden': 'true' } }),
  ]);

  for (const key of FILTER_KEYS) {
    const { text, title } = LABELS[key];
    const button = h('button', {
      class: 'chip',
      text,
      attrs: { type: 'button', 'aria-pressed': 'false', title, 'aria-label': title },
    });
    button.addEventListener('click', () => {
      state = toggleFilter(state, key);
      paint();
      onChange(state);
    });
    buttons.set(key, button);
    group.append(button);
  }

  function paint(): void {
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(state[key]));
  }

  return {
    element: group,
    set(next) {
      state = next;
      paint();
    },
  };
}
