import type { Graph } from '../../features/graph/index.js';
import { createFetchApi, createRecordedApi } from '../features/api/index.js';
import { createEntrySearch } from '../features/entry-search/index.js';
import { createFiltersToolbar, defaultFilters, filterCallers, filterCalls, filterSymbols } from '../features/filters/index.js';
import type { FilterState } from '../features/filters/index.js';
import { buildGraphView } from '../features/graph-view/index.js';
import type { GraphView } from '../features/graph-view/index.js';
import { bindKeyboard } from '../features/keyboard/index.js';
import type { Command } from '../features/keyboard/index.js';
import { createHoverIntent, createPanel } from '../features/panel/index.js';
import type { Panel } from '../features/panel/index.js';
import { createSourceStore } from '../features/source-store/index.js';
import {
  clampSelection,
  closeFrom,
  emptyTrail,
  focusPanel,
  moveSelection,
  openCallee,
  openCaller,
  prune,
  resetTo,
  select,
  sharedPrefix,
  trailFromIds,
} from '../features/trail/index.js';
import type { TrailState } from '../features/trail/index.js';
import { createHashSync } from '../features/url-state/index.js';
import { clear, h } from '../shared/dom.js';
import { prefersReducedMotion } from '../shared/motion.js';

/** Where keyboard focus should land after the trail changed. */
type FocusPlan = { kind: 'none' } | { kind: 'first-row' } | { kind: 'row-of'; id: string };

const HOVER_PREFETCH_MS = 100;
const ENTRY_POINTS = 8;
/** The enter animation class is removed on `animationend`; this is the safety net when no animation runs. */
const ENTER_CLASS_MS = 450;

function mount(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`The page is missing #${id}.`);
  return element;
}

function describe(graph: Graph): string {
  const unresolved = graph.edges.filter((edge) => edge.resolution === 'unresolved').length;
  return `${graph.symbols.length} symbols, ${graph.edges.length} calls, ${unresolved} unresolved`;
}

function messageBox(title: string, detail: string, action?: { label: string; run(): void }): HTMLElement {
  const box = h('section', { class: 'message', attrs: { role: 'status' } }, [
    h('h2', { class: 'message-title', text: title }),
    h('p', { class: 'message-detail', text: detail }),
  ]);
  if (action) {
    const button = h('button', { class: 'text-btn', text: action.label, attrs: { type: 'button' } });
    button.addEventListener('click', action.run);
    box.append(button);
  }
  return box;
}

async function boot(): Promise<void> {
  const trailElement = mount('trail');
  const searchMount = mount('search');
  const filtersMount = mount('filters');
  const status = mount('status');

  // The online demo names a recorded project in the page, because no server runs there.
  const recording = document.querySelector<HTMLMetaElement>('meta[name=calltrail-recording]')?.content;
  const api = recording ? createRecordedApi(recording) : createFetchApi();
  const hashSync = createHashSync();

  status.textContent = 'Loading the call graph…';
  trailElement.setAttribute('aria-busy', 'true');
  let graph: Graph;
  try {
    graph = await api.graph();
  } catch (error) {
    trailElement.removeAttribute('aria-busy');
    status.textContent = 'The call graph could not be loaded.';
    clear(trailElement);
    trailElement.append(
      messageBox(
        'The call graph could not be loaded',
        error instanceof Error ? error.message : 'Unknown error.',
        { label: 'Try again', run: () => location.reload() },
      ),
    );
    return;
  }
  trailElement.removeAttribute('aria-busy');
  status.textContent = describe(graph);

  const view: GraphView = buildGraphView(graph);
  const store = createSourceStore(api);
  const hover = createHoverIntent(HOVER_PREFETCH_MS, (id) => store.prefetch(id));

  let filters: FilterState = defaultFilters;
  let trail: TrailState = emptyTrail;
  let panels: Panel[] = [];
  let searching = false;

  const search = createEntrySearch({
    onChoose: (symbol) => apply(resetTo(trail, symbol.id), { kind: 'first-row' }),
    onActiveChange(active) {
      searching = active;
      document.body.dataset.mode = active ? 'search' : 'navigate';
    },
  });
  searchMount.append(search.element);

  const toolbar = createFiltersToolbar((next) => {
    filters = next;
    search.setSymbols(filterSymbols(view.symbols, filters));
    refreshLists();
  });
  filtersMount.append(toolbar.element);
  toolbar.set(filters);
  search.setSymbols(filterSymbols(view.symbols, filters));

  // --- rendering ------------------------------------------------------------------------------------------

  function refreshPanel(panel: Panel): void {
    const id = panel.symbol.id;
    panel.update({ groups: filterCalls(view.calls(id), filters), callers: filterCallers(view.callers(id), filters) });
  }

  function paintRoles(): void {
    panels.forEach((panel, index) => panel.setRole(index === trail.focus ? 'focused' : 'receded'));
  }

  function paintSelection(focusRow: boolean): void {
    const focused = panels[trail.focus];
    panels.forEach((panel) => {
      if (panel !== focused) panel.select(-1, { focus: false, reveal: false });
    });
    focused?.select(trail.selection, { focus: focusRow, reveal: true });
  }

  /** Filters changed what the lists hold, so rows may have moved or vanished. */
  function refreshLists(): void {
    panels.forEach(refreshPanel);
    const focused = panels[trail.focus];
    if (focused) trail = clampSelection(trail, focused.rowCount());
    paintSelection(false);
  }

  function showWelcome(): void {
    clear(trailElement);
    const starts = view.entryPoints(ENTRY_POINTS);
    if (view.symbols.length === 0) {
      trailElement.append(messageBox('Nothing to follow here', 'No functions or classes were found. Check the folder and the include and exclude globs.'));
      return;
    }
    const list = h('ul', { class: 'welcome-list' });
    for (const symbol of starts) {
      const button = h('button', { class: 'chip start', attrs: { type: 'button', title: `${symbol.file}:${symbol.line}` } }, [
        h('span', { class: `kind kind-${symbol.kind}`, text: symbol.kind }),
        h('span', { class: 'start-name', text: symbol.name }),
        h('span', { class: 'start-file', text: symbol.file }),
      ]);
      button.addEventListener('click', () => apply(resetTo(trail, symbol.id), { kind: 'first-row' }));
      list.append(h('li', {}, [button]));
    }
    trailElement.append(
      h('section', { class: 'welcome', attrs: { 'aria-label': 'Where to start' } }, [
        h('h2', { class: 'welcome-title', text: 'Pick a function to follow' }),
        h('p', { class: 'welcome-detail', text: 'Press / to search, or start from one of these. Calls open as the next panel.' }),
        list,
      ]),
    );
  }

  function makePanel(id: string): Panel | undefined {
    const symbol = view.get(id);
    if (!symbol) return undefined;
    const ref: { panel?: Panel } = {};
    const indexOfSelf = (): number => (ref.panel ? panels.indexOf(ref.panel) : -1);
    ref.panel = createPanel(symbol, store, {
      openCallee: (target) => apply(openCallee(trail, indexOfSelf(), target), { kind: 'first-row' }),
      openCaller: (target) => apply(openCaller(trail, indexOfSelf(), target), { kind: 'first-row' }),
      close: () => closeAt(indexOfSelf()),
      activate() {
        const index = indexOfSelf();
        if (index >= 0 && index !== trail.focus) apply(focusPanel(trail, index), { kind: 'none' });
      },
      intent: (target) => (target === null ? hover.leave() : hover.enter(target)),
    });
    return ref.panel;
  }

  function closeAt(index: number): void {
    const removed = trail.ids[index];
    if (removed === undefined) return;
    apply(closeFrom(trail, index), { kind: 'row-of', id: removed });
  }

  function reveal(panel: Panel): void {
    panel.element.scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  function apply(next: TrailState, plan: FocusPlan, options: { writeHash?: boolean; replaceHash?: boolean } = {}): void {
    const before = trail.ids;
    const keep = sharedPrefix(before, next.ids);

    for (const gone of panels.splice(keep)) {
      gone.dispose();
      gone.element.remove();
    }
    const created: Panel[] = [];
    for (const id of next.ids.slice(keep)) {
      const panel = makePanel(id);
      if (!panel) continue;
      panels.push(panel);
      created.push(panel);
    }
    // A symbol that vanished from the graph leaves a gap; rebuild the ids from what really exists.
    trail = panels.length === next.ids.length ? next : trailFromIds(panels.map((panel) => panel.symbol.id));

    if (panels.length === 0) {
      showWelcome();
    } else {
      trailElement.querySelector('.welcome, .message')?.remove();
      for (const panel of created) {
        panel.element.classList.add('panel-enter');
        const done = (): void => panel.element.classList.remove('panel-enter');
        panel.element.addEventListener('animationend', done, { once: true });
        setTimeout(done, ENTER_CLASS_MS);
        refreshPanel(panel);
        trailElement.append(panel.element);
      }
    }
    paintRoles();

    const focused = panels[trail.focus];
    if (focused) {
      if (plan.kind === 'first-row') {
        trail = focused.rowCount() > 0 ? select(trail, 0, focused.rowCount()) : trail;
        if (focused.rowCount() === 0) focused.focusFallback();
      } else if (plan.kind === 'row-of') {
        const index = focused.indexOfTarget(plan.id);
        if (index >= 0) trail = select(trail, index, focused.rowCount());
        else if (focused.rowCount() === 0) focused.focusFallback();
      }
      paintSelection(plan.kind !== 'none');
      reveal(focused);
    }

    if (options.writeHash !== false) hashSync.write(trail.ids, { replace: options.replaceHash === true });
  }

  // --- input ----------------------------------------------------------------------------------------------

  function handle(command: Command): boolean {
    switch (command.type) {
      case 'focus-search':
        search.focus();
        return true;
      case 'leave-search':
        if (!searching) return false;
        search.leave();
        return true;
      case 'select-next':
      case 'select-previous': {
        const focused = panels[trail.focus];
        if (!focused || focused.rowCount() === 0) return false;
        trail = moveSelection(trail, command.type === 'select-next' ? 1 : -1, focused.rowCount());
        paintSelection(true);
        return true;
      }
      case 'open-selected': {
        const focused = panels[trail.focus];
        const target = focused?.targetAt(trail.selection);
        if (!target) return false;
        apply(openCallee(trail, trail.focus, target), { kind: 'first-row' });
        return true;
      }
      case 'close-last':
        if (panels.length === 0) return false;
        closeAt(panels.length - 1);
        return true;
    }
  }

  bindKeyboard(document, handle);

  // Back and forward move through earlier trails without taking focus away from where the user is.
  hashSync.subscribe((ids) => apply(prune(trailFromIds(ids), view.has), { kind: 'none' }, { writeHash: false }));

  // The first write only normalises the URL (unknown ids dropped, encoding canonical), so it must not add a history entry.
  apply(prune(trailFromIds(hashSync.read()), view.has), { kind: 'none' }, { replaceHash: true });
}

boot().catch((error: unknown) => {
  const status = document.getElementById('status');
  if (status) status.textContent = `calltrail failed to start: ${error instanceof Error ? error.message : String(error)}`;
});
