import type { SymbolInfo } from '../../../features/graph/index.js';
import type { CallGroups, CallRow, CallerRow } from '../graph-view/index.js';

/** Which kinds of noise are hidden. Filters change what lists show, never the data underneath. */
export interface FilterState {
  readonly hideExternal: boolean;
  readonly hideUnresolved: boolean;
  readonly hideCallbacks: boolean;
  readonly hideModules: boolean;
}

export type FilterKey = keyof FilterState;

export const FILTER_KEYS: readonly FilterKey[] = ['hideExternal', 'hideUnresolved', 'hideCallbacks', 'hideModules'];

export const defaultFilters: FilterState = {
  hideExternal: false,
  hideUnresolved: false,
  hideCallbacks: false,
  hideModules: false,
};

/** Sets one filter. Setting the value it already has returns the same state. */
export function setFilter(state: FilterState, key: FilterKey, value: boolean): FilterState {
  return state[key] === value ? state : { ...state, [key]: value };
}

export function toggleFilter(state: FilterState, key: FilterKey): FilterState {
  return setFilter(state, key, !state[key]);
}

function keepRows(rows: CallRow[], state: FilterState): CallRow[] {
  return state.hideCallbacks ? rows.filter((row) => !row.byReference) : rows;
}

export function filterCalls(groups: CallGroups, state: FilterState): CallGroups {
  return {
    resolved: keepRows(groups.resolved, state),
    unresolved: state.hideUnresolved ? [] : keepRows(groups.unresolved, state),
    external: state.hideExternal ? [] : keepRows(groups.external, state),
  };
}

export function filterCallers(rows: CallerRow[], state: FilterState): CallerRow[] {
  return state.hideModules ? rows.filter((row) => row.symbol.kind !== 'module') : rows;
}

export function filterSymbols<T extends SymbolInfo>(symbols: readonly T[], state: FilterState): readonly T[] {
  return state.hideModules ? symbols.filter((symbol) => symbol.kind !== 'module') : symbols;
}
