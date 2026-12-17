import type { SymbolInfo } from '../../../features/graph/index.js';
import { clear, h } from '../../shared/dom.js';
import type { CallGroups, CallRow, CallerRow } from '../graph-view/index.js';
import { countLabel, kindBadge, kindName, linesLabel } from './format.js';

export interface ListHandlers {
  openCallee(id: string): void;
  openCaller(id: string): void;
  /** The pointer is over a row with these call lines, or left (null). */
  hover(lines: readonly number[] | null): void;
  /** Keyboard focus landed on callee row `index`. */
  rowFocus(index: number, lines: readonly number[]): void;
  /** The pointer rests on a symbol the user may open next, or left. */
  intent(id: string | null): void;
}

export interface CalleeRow {
  button: HTMLButtonElement;
  target: SymbolInfo;
  lines: readonly number[];
}

export interface CallLists {
  readonly element: HTMLElement;
  update(groups: CallGroups, callers: readonly CallerRow[]): void;
  /** The openable rows, in screen order. Arrow keys move through exactly these. */
  rows(): readonly CalleeRow[];
  /** Marks one row as the selected one (roving tabindex and visual state). */
  setSelected(index: number): void;
}

function badge(kind: SymbolInfo['kind']): HTMLElement {
  return h('span', { class: `kind kind-${kind}`, text: kindBadge(kind), attrs: { 'aria-hidden': 'true' } });
}

function sub(left: string, right: string): HTMLElement {
  return h('span', { class: 'row-sub' }, [h('span', { class: 'row-file', text: left }), h('span', { class: 'row-lines', text: right })]);
}

function group(id: string, title: string, note: string, dim: boolean): { details: HTMLDetailsElement; list: HTMLElement; count: HTMLElement } {
  const count = h('span', { class: 'group-count' });
  const list = h('ul', { class: 'rows' });
  const details = h('details', { class: `group${dim ? ' is-dim' : ''}`, attrs: { 'data-group': id } }, [
    h('summary', {}, [h('span', { class: 'group-title', text: title }), count, h('span', { class: 'group-note', text: note })]),
    list,
  ]);
  details.hidden = true;
  return { details, list, count };
}

export function createCallLists(handlers: ListHandlers): CallLists {
  let callee: CalleeRow[] = [];
  let selected = -1;

  const callsCount = h('span', { class: 'group-count' });
  const callsList = h('ul', { class: 'rows' });
  const callsEmpty = h('p', { class: 'empty', text: 'No calls to show.' });
  const calls = h('section', { class: 'calls' }, [
    h('h3', { class: 'section-title' }, [h('span', { text: 'Calls' }), callsCount]),
    callsList,
    callsEmpty,
  ]);
  const unresolved = group('unresolved', 'Could not resolve', 'static analysis could not tell where these go', true);
  const external = group('external', 'Outside the project', 'node_modules, builtins, lib types', true);
  const callers = group('callers', 'Called by', '', false);

  function resolvedItem(row: CallRow, index: number): HTMLLIElement {
    const target = row.target as SymbolInfo;
    const where = `${target.file}:${target.line}`;
    const button = h(
      'button',
      {
        class: 'row',
        attrs: {
          type: 'button',
          tabindex: '-1',
          'data-callee-row': '',
          'aria-label': `Open ${target.name}, ${kindName(target.kind)} at ${where}, ${countLabel(row.count, row.byReference ? 'reference' : 'call')}${row.byReference ? ', passed by reference' : ''}`,
        },
      },
      [
        badge(target.kind),
        h('span', { class: 'row-name' }, [h('span', { class: 'name', text: target.name }), row.byReference ? h('span', { class: 'tag', text: 'by reference' }) : null]),
        h('span', { class: 'row-count', text: countLabel(row.count, row.byReference ? 'reference' : 'call') }),
        sub(where, linesLabel(row.lines)),
      ],
    );
    button.addEventListener('click', () => handlers.openCallee(target.id));
    button.addEventListener('focus', () => handlers.rowFocus(index, row.lines));
    button.addEventListener('pointerenter', () => {
      handlers.hover(row.lines);
      handlers.intent(target.id);
    });
    button.addEventListener('pointerleave', () => {
      handlers.hover(null);
      handlers.intent(null);
    });
    callee.push({ button, target, lines: row.lines });
    return h('li', {}, [button]);
  }

  function staticItem(row: CallRow): HTMLLIElement {
    const li = h('li', { class: 'row is-static', attrs: { title: `${row.label} — ${linesLabel(row.lines)}` } }, [
      h('span', { class: 'row-name' }, [h('code', { class: 'name', text: row.label }), row.byReference ? h('span', { class: 'tag', text: 'by reference' }) : null]),
      h('span', { class: 'row-count', text: countLabel(row.count, row.byReference ? 'reference' : 'call') }),
      sub('', linesLabel(row.lines)),
    ]);
    li.addEventListener('pointerenter', () => handlers.hover(row.lines));
    li.addEventListener('pointerleave', () => handlers.hover(null));
    return li;
  }

  function fill(list: HTMLElement, items: readonly HTMLElement[]): void {
    clear(list);
    list.append(...items);
  }

  function showGroup(target: { details: HTMLDetailsElement; list: HTMLElement; count: HTMLElement }, items: readonly HTMLElement[], size: number): void {
    fill(target.list, items);
    target.count.textContent = String(size);
    target.details.hidden = size === 0;
  }

  const lists: CallLists = {
    element: h('div', { class: 'lists' }, [calls, unresolved.details, external.details, callers.details]),
    rows: () => callee,
    setSelected(index) {
      selected = index;
      callee.forEach((row, position) => {
        const isSelected = position === index;
        row.button.classList.toggle('is-selected', isSelected);
        if (isSelected) row.button.setAttribute('aria-current', 'true');
        else row.button.removeAttribute('aria-current');
        // Roving tabindex: one stop per list, so Tab does not crawl through every row.
        row.button.tabIndex = isSelected || (index < 0 && position === 0) ? 0 : -1;
      });
    },
    update(groups, callerRows) {
      callee = [];
      const resolvedItems = groups.resolved.map(resolvedItem);
      fill(callsList, resolvedItems);
      callsCount.textContent = String(groups.resolved.length);
      callsEmpty.hidden = groups.resolved.length > 0;
      showGroup(unresolved, groups.unresolved.map(staticItem), groups.unresolved.length);
      showGroup(external, groups.external.map(staticItem), groups.external.length);

      const callerItems = callerRows.map((row) => {
        const where = `${row.symbol.file}:${row.symbol.line}`;
        const button = h(
          'button',
          { class: 'row', attrs: { type: 'button', 'aria-label': `Walk up to ${row.symbol.name}, ${kindName(row.symbol.kind)} at ${where}, ${countLabel(row.count, 'call')}` } },
          [
            badge(row.symbol.kind),
            h('span', { class: 'row-name' }, [h('span', { class: 'name', text: row.symbol.name })]),
            h('span', { class: 'row-count', text: countLabel(row.count, 'call') }),
            sub(where, linesLabel(row.lines)),
          ],
        );
        button.addEventListener('click', () => handlers.openCaller(row.symbol.id));
        button.addEventListener('pointerenter', () => handlers.intent(row.symbol.id));
        button.addEventListener('pointerleave', () => handlers.intent(null));
        return h('li', {}, [button]);
      });
      showGroup(callers, callerItems, callerRows.length);
      // "Called by 0" is information too: nothing in the project calls this symbol.
      callers.details.hidden = false;
      if (callerRows.length === 0) callers.list.append(h('li', { class: 'empty', text: 'Nothing in the project calls this.' }));
      lists.setSelected(selected < callee.length ? selected : -1);
    },
  };
  return lists;
}
