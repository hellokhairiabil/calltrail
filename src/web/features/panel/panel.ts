import type { SymbolInfo } from '../../../features/graph/index.js';
import { h } from '../../shared/dom.js';
import type { CallGroups, CallerRow } from '../graph-view/index.js';
import { createSourceView, toLocalLines } from '../source-view/index.js';
import type { SourceStore } from '../source-store/index.js';
import { createCallLists } from './call-lists.js';
import { kindBadge } from './format.js';
import { fail, idle, startLoading, succeed } from './source-state.js';
import type { SourceState } from './source-state.js';

export interface PanelHandlers {
  openCallee(id: string): void;
  openCaller(id: string): void;
  /** Close this panel and every panel to its right. */
  close(): void;
  /** The user touched this panel, so it should become the focused one. */
  activate(): void;
  /** The pointer rests on a symbol that may be opened next (null when it left). */
  intent(id: string | null): void;
}

export interface PanelData {
  groups: CallGroups;
  callers: readonly CallerRow[];
}

export type PanelRole = 'focused' | 'receded';

export interface Panel {
  readonly element: HTMLElement;
  readonly symbol: SymbolInfo;
  update(data: PanelData): void;
  setRole(role: PanelRole): void;
  rowCount(): number;
  /** Position of the callee row that opens this symbol, or -1. */
  indexOfTarget(id: string): number;
  targetAt(index: number): string | undefined;
  /** Selects a callee row. `focus` moves keyboard focus to it, `reveal` scrolls the list and source to it. */
  select(index: number, options: { focus: boolean; reveal: boolean }): void;
  /** Focus the panel's header close button when there are no rows to land on. */
  focusFallback(): void;
  dispose(): void;
}

/** Keeps `target` inside `scroller` with a little breathing room, touching nothing else on the page. */
function revealWithin(scroller: HTMLElement, target: HTMLElement): void {
  const frame = scroller.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  const gap = 8;
  if (box.top < frame.top) scroller.scrollTop -= frame.top - box.top + gap;
  else if (box.bottom > frame.bottom) scroller.scrollTop += box.bottom - frame.bottom + gap;
}

export function createPanel(symbol: SymbolInfo, source: Pick<SourceStore, 'peek' | 'load'>, handlers: PanelHandlers): Panel {
  const lineCount = Math.max(symbol.endLine - symbol.line + 1, 1);
  const view = createSourceView(symbol.line, lineCount, `Source of ${symbol.name}`, symbol.file);

  const close = h('button', {
    class: 'icon-btn close',
    text: '×',
    attrs: { type: 'button', 'aria-label': `Close ${symbol.name}`, title: 'Close this panel and those to its right (Left arrow)' },
  });
  const title = h('h2', { class: 'panel-title', text: symbol.name, attrs: { title: symbol.name } });
  const header = h('header', { class: 'panel-head' }, [
    h('span', { class: `kind kind-${symbol.kind}`, text: kindBadge(symbol.kind), attrs: { title: symbol.kind } }),
    title,
    close,
    h('span', { class: 'panel-loc', text: `${symbol.file}:${symbol.line}`, attrs: { title: `${symbol.file}, lines ${symbol.line} to ${symbol.endLine}` } }),
  ]);

  let hovered: readonly number[] | null = null;
  let selectedLines: readonly number[] = [];
  let role: PanelRole = 'focused';
  let disposed = false;

  const lists = createCallLists({
    openCallee: (id) => handlers.openCallee(id),
    openCaller: (id) => handlers.openCaller(id),
    intent: (id) => handlers.intent(id),
    hover(lines) {
      hovered = lines;
      refreshActive();
    },
    rowFocus(_index, lines) {
      selectedLines = lines;
      refreshActive();
    },
  });
  const scroller = h('div', { class: 'panel-scroll' }, [lists.element]);
  const element = h('section', { class: 'panel', attrs: { role: 'region', 'aria-label': `${symbol.name}, ${symbol.file}`, 'data-role': role, 'data-symbol': symbol.id } }, [
    header,
    view.element,
    scroller,
  ]);

  const local = (lines: readonly number[]): number[] => toLocalLines(lines, symbol.line, lineCount);

  function refreshActive(): void {
    const lines = hovered ?? (role === 'focused' ? selectedLines : []);
    view.setActiveLines(local(lines));
  }

  // --- source loading: one state, one token per request -------------------------------------------------
  let state: SourceState = idle;
  let counter = 0;

  function render(): void {
    element.dataset.source = state.status;
    if (state.status === 'ready') {
      view.showCode(state.code);
      view.setCallLines(callLines);
      refreshActive();
    } else if (state.status === 'error') {
      const retry = h('button', { class: 'text-btn', text: 'Try again', attrs: { type: 'button' } });
      retry.addEventListener('click', start);
      view.showMessage(
        h('div', { class: 'src-error', attrs: { role: 'status' } }, [
          h('p', { text: `The source could not be loaded: ${state.message}` }),
          h('p', { class: 'muted', text: 'The calls below still work.' }),
          retry,
        ]),
      );
    } else if (state.status === 'loading') {
      view.showPlaceholder();
      view.setCallLines(callLines);
    }
  }

  function start(): void {
    counter += 1;
    const token = counter;
    state = startLoading(token);
    const cached = source.peek(symbol.id);
    if (cached !== undefined) {
      state = succeed(state, token, cached);
      render();
      return;
    }
    render();
    source.load(symbol.id).then(
      (code) => settle(succeed(state, token, code)),
      (error: unknown) => settle(fail(state, token, error instanceof Error ? error.message : 'Unknown error.')),
    );
  }

  function settle(next: SourceState): void {
    // A stale or late response comes back as the very same state object and is dropped here.
    if (disposed || next === state) return;
    state = next;
    render();
  }

  // --- lists ----------------------------------------------------------------------------------------------
  let callLines: number[] = [];

  element.addEventListener('pointerdown', () => handlers.activate());
  close.addEventListener('click', () => handlers.close());

  const panel: Panel = {
    element,
    symbol,
    update(data) {
      lists.update(data.groups, data.callers);
      const all = [...data.groups.resolved, ...data.groups.unresolved, ...data.groups.external];
      callLines = local(all.flatMap((row) => row.lines));
      view.setCallLines(callLines);
    },
    setRole(next) {
      role = next;
      element.dataset.role = next;
      refreshActive();
    },
    rowCount: () => lists.rows().length,
    indexOfTarget: (id) => lists.rows().findIndex((row) => row.target.id === id),
    targetAt: (index) => lists.rows()[index]?.target.id,
    select(index, { focus, reveal }) {
      lists.setSelected(index);
      const row = lists.rows()[index];
      selectedLines = row ? row.lines : [];
      refreshActive();
      if (!row) return;
      if (focus) row.button.focus({ preventScroll: true });
      if (reveal) {
        revealWithin(scroller, row.button);
        const first = local(row.lines)[0];
        if (first !== undefined) view.reveal(first);
      }
    },
    focusFallback: () => close.focus({ preventScroll: true }),
    dispose() {
      disposed = true;
    },
  };

  start();
  return panel;
}
