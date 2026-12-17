import type { SymbolInfo } from '../../../features/graph/index.js';
import { clear, h, uid } from '../../shared/dom.js';
import { createSearchIndex, rank } from './rank.js';
import type { SearchIndex, SearchResult } from './rank.js';

export interface EntrySearchOptions {
  /** A symbol was chosen. The search clears itself and leaves search mode. */
  onChoose(symbol: SymbolInfo): void;
  /** Search mode started or ended, so the app can show which mode the keyboard is in. */
  onActiveChange(active: boolean): void;
}

export interface EntrySearch {
  readonly element: HTMLElement;
  /** Replaces what can be searched. Pass the symbols that the filters currently allow. */
  setSymbols(symbols: readonly SymbolInfo[]): void;
  /** Enters search mode. */
  focus(): void;
  /** Leaves search mode: closes the list, clears the query and gives up focus. */
  leave(): void;
}

const MAX_RESULTS = 40;

function nameWithMatches(result: SearchResult): HTMLElement {
  const name = h('span', { class: 'opt-name' });
  const matched = new Set(result.positions);
  let run = '';
  let runMatched = false;
  const flush = (): void => {
    if (run === '') return;
    name.append(runMatched ? h('b', { text: run }) : document.createTextNode(run));
    run = '';
  };
  [...result.symbol.name].forEach((char, index) => {
    const isMatch = matched.has(index);
    if (isMatch !== runMatched) flush();
    runMatched = isMatch;
    run += char;
  });
  flush();
  return name;
}

export function createEntrySearch({ onChoose, onActiveChange }: EntrySearchOptions): EntrySearch {
  const listId = uid('search-list');
  const input = h('input', {
    class: 'search-input',
    attrs: {
      type: 'text',
      role: 'combobox',
      'aria-label': 'Search symbols',
      'aria-autocomplete': 'list',
      'aria-expanded': 'false',
      'aria-controls': listId,
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      placeholder: 'Find a function to start from',
    },
  });
  const hint = h('kbd', { class: 'search-hint', text: '/', attrs: { 'aria-hidden': 'true' } });
  const list = h('ul', { class: 'search-list', attrs: { role: 'listbox', id: listId, 'aria-label': 'Matching symbols' } });
  const status = h('div', { class: 'visually-hidden', attrs: { role: 'status', 'aria-live': 'polite' } });
  list.hidden = true;
  const element = h('div', { class: 'search' }, [input, hint, list, status]);

  let index: SearchIndex = createSearchIndex([]);
  let results: SearchResult[] = [];
  let active = 0;
  let isOpen = false;
  let isActive = false;

  function setOpen(open: boolean): void {
    isOpen = open;
    list.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    if (!open) input.removeAttribute('aria-activedescendant');
  }

  function paintActive(scroll: boolean): void {
    const options = list.querySelectorAll<HTMLElement>('[role="option"]');
    options.forEach((option, position) => {
      const selected = position === active;
      option.setAttribute('aria-selected', String(selected));
      if (selected) {
        input.setAttribute('aria-activedescendant', option.id);
        if (scroll) {
          const top = option.offsetTop;
          if (top < list.scrollTop) list.scrollTop = top;
          else if (top + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + option.offsetHeight - list.clientHeight;
        }
      }
    });
  }

  function render(): void {
    const query = input.value;
    results = rank(index, query, { limit: MAX_RESULTS });
    active = 0;
    clear(list);
    if (index.size === 0) {
      list.append(h('li', { class: 'search-empty', text: 'There are no symbols to search in this project.', attrs: { role: 'presentation' } }));
      status.textContent = 'There are no symbols to search.';
    } else if (results.length === 0) {
      list.append(h('li', { class: 'search-empty', text: `No symbols match “${query.trim()}”. Try part of a name or a file path.`, attrs: { role: 'presentation' } }));
      status.textContent = `No symbols match ${query.trim()}.`;
    } else {
      results.forEach((result, position) => {
        const { symbol } = result;
        const option = h(
          'li',
          { class: 'opt', attrs: { role: 'option', id: `${listId}-${position}`, 'aria-selected': 'false' } },
          [
            h('span', { class: `kind kind-${symbol.kind}`, text: symbol.kind }),
            nameWithMatches(result),
            h('span', { class: 'opt-file', text: `${symbol.file}:${symbol.line}` }),
          ],
        );
        // pointerdown, not click: the input must keep focus until the choice is made.
        option.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          choose(position);
        });
        option.addEventListener('pointermove', () => {
          if (active !== position) {
            active = position;
            paintActive(false);
          }
        });
        list.append(option);
      });
      status.textContent = query.trim() === '' ? 'Suggestions are listed.' : `${results.length}${results.length === MAX_RESULTS ? ' or more' : ''} matching symbols.`;
    }
    setOpen(true);
    paintActive(false);
  }

  function setActiveMode(next: boolean): void {
    if (isActive === next) return;
    isActive = next;
    element.classList.toggle('is-active', next);
    onActiveChange(next);
  }

  function leave(): void {
    input.value = '';
    setOpen(false);
    if (document.activeElement === input) input.blur();
    setActiveMode(false);
  }

  function choose(position: number): void {
    const result = results[position];
    if (!result) return;
    leave();
    onChoose(result.symbol);
  }

  input.addEventListener('focus', () => {
    setActiveMode(true);
    render();
  });
  input.addEventListener('blur', () => {
    setOpen(false);
    setActiveMode(false);
  });
  input.addEventListener('input', render);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) render();
      else if (results.length > 0) {
        active = (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
        paintActive(true);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(active);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      leave();
    }
  });

  return {
    element,
    setSymbols(symbols) {
      index = createSearchIndex(symbols);
      if (isOpen) render();
    },
    focus() {
      input.focus();
      input.select();
    },
    leave,
  };
}
