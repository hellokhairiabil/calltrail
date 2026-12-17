/**
 * The open panels as plain data. Every transition is a pure function that returns a new state, or the same
 * object when nothing changes, so applying one twice is harmless.
 *
 * Invariants, all covered by tests:
 * - `ids` never holds the same id twice in a row.
 * - `focus` is -1 for an empty trail and a valid index otherwise.
 * - `selection` is -1 or a row index; only `select`, `moveSelection` and `clampSelection` set it to a row,
 *   and they take the number of rows so it can never point past the list.
 */
export interface TrailState {
  readonly ids: readonly string[];
  /** Index of the panel that owns the keyboard. */
  readonly focus: number;
  /** Selected callee row inside the focused panel, or -1. */
  readonly selection: number;
}

export const NO_SELECTION = -1;

export const emptyTrail: TrailState = { ids: [], focus: -1, selection: NO_SELECTION };

function make(ids: readonly string[], focus: number, selection = NO_SELECTION): TrailState {
  return ids.length === 0 ? emptyTrail : { ids, focus, selection };
}

function dropAdjacentDuplicates(ids: readonly string[]): string[] {
  return ids.filter((id, index) => index === 0 || id !== ids[index - 1]);
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** A trail made of exactly these ids, focused on the last panel. */
export function trailFromIds(ids: readonly string[]): TrailState {
  const clean = dropAdjacentDuplicates(ids);
  return make(clean, clean.length - 1);
}

/** Search picked an entry point: the trail becomes that single panel. */
export function resetTo(state: TrailState, id: string): TrailState {
  if (state.ids.length === 1 && state.ids[0] === id && state.focus === 0) return state;
  return make([id], 0);
}

/** Moves keyboard focus to another panel. */
export function focusPanel(state: TrailState, index: number): TrailState {
  if (index < 0 || index >= state.ids.length || index === state.focus) return state;
  return { ...state, focus: index, selection: NO_SELECTION };
}

/**
 * A callee was opened from panel `from`: it becomes panel `from + 1` and everything to its right is dropped.
 * Opening what is already there only moves focus, so the deeper panels survive a repeated click.
 */
export function openCallee(state: TrailState, from: number, id: string): TrailState {
  if (from < 0 || from >= state.ids.length) return state;
  if (state.ids[from] === id) return focusPanel(state, from);
  if (state.ids[from + 1] === id) return focusPanel(state, from + 1);
  return make([...state.ids.slice(0, from + 1), id], from + 1);
}

/** A caller was opened from panel `from`: the trail becomes `[caller, current]`, walking up one step. */
export function openCaller(state: TrailState, from: number, callerId: string): TrailState {
  const current = state.ids[from];
  if (current === undefined) return state;
  if (callerId === current) return focusPanel(state, from);
  const ids = [callerId, current];
  if (sameIds(ids, state.ids)) return focusPanel(state, 0);
  return make(ids, 0);
}

/** Closes panel `index` and every panel to its right. Focus lands on the new last panel. */
export function closeFrom(state: TrailState, index: number): TrailState {
  if (index < 0 || index >= state.ids.length) return state;
  const ids = state.ids.slice(0, index);
  return make(ids, ids.length - 1);
}

export function closeLast(state: TrailState): TrailState {
  return closeFrom(state, state.ids.length - 1);
}

/** Drops ids that no longer exist, for example from an old link, and keeps the rest in order. */
export function prune(state: TrailState, exists: (id: string) => boolean): TrailState {
  const ids = dropAdjacentDuplicates(state.ids.filter(exists));
  if (sameIds(ids, state.ids)) return state;
  return make(ids, ids.length - 1);
}

/** Selects a callee row, clamped to the list. */
export function select(state: TrailState, index: number, rowCount: number): TrailState {
  if (state.focus < 0) return state;
  const next = rowCount <= 0 ? NO_SELECTION : Math.min(Math.max(index, 0), rowCount - 1);
  return next === state.selection ? state : { ...state, selection: next };
}

/** Moves the selection by one step without wrapping. From no selection, either direction picks the first row. */
export function moveSelection(state: TrailState, delta: number, rowCount: number): TrailState {
  if (state.selection === NO_SELECTION) return select(state, 0, rowCount);
  return select(state, state.selection + delta, rowCount);
}

/** Pulls a stale selection back into range after the list shrank, for example when a filter changed. */
export function clampSelection(state: TrailState, rowCount: number): TrailState {
  if (state.selection === NO_SELECTION) return state;
  return select(state, state.selection, rowCount);
}

/** How many leading panels two trails share. Those panels keep their DOM, position and scroll offset. */
export function sharedPrefix(before: readonly string[], after: readonly string[]): number {
  let shared = 0;
  while (shared < before.length && shared < after.length && before[shared] === after[shared]) shared += 1;
  return shared;
}
