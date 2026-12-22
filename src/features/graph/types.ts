export type SymbolKind = 'function' | 'arrow' | 'method' | 'constructor' | 'class' | 'module';

export interface SymbolInfo {
  /** Stable id: `<relative file>#<qualified name>` (suffixed with `@<line>` on duplicates). */
  id: string;
  name: string;
  kind: SymbolKind;
  /** Path relative to the analyzed root, POSIX separators. */
  file: string;
  /** 1-based, inclusive. */
  line: number;
  endLine: number;
}

/**
 * - `call`: `f()` / `obj.f()`
 * - `new`: `new F()`
 * - `render`: a component used as JSX, `<Card />`. React calls it later, not the code that mentions it.
 * - `callback`: a function passed by reference, e.g. `list.map(normalize)` or `onClick={save}`
 */
export type EdgeKind = 'call' | 'new' | 'render' | 'callback';

/**
 * - `resolved`: `to` is a symbol inside the analyzed project
 * - `external`: the target lives outside the project (node_modules, lib.d.ts, builtins)
 * - `unresolved`: static analysis could not tell (dynamic call, `any`-typed receiver, ...)
 */
export type Resolution = 'resolved' | 'external' | 'unresolved';

export interface Edge {
  /** Caller symbol id. */
  from: string;
  /** Callee symbol id, or null when `resolution` is not `resolved`. */
  to: string | null;
  /** Source text of the callee expression, truncated. */
  callee: string;
  kind: EdgeKind;
  resolution: Resolution;
  /** Call site: file relative to root. */
  file: string;
  /** Call site: 1-based line. */
  line: number;
}

export interface Graph {
  /** Absolute, POSIX-style path of the analyzed directory. */
  root: string;
  symbols: SymbolInfo[];
  edges: Edge[];
}

/** Payload of `GET /api/source?id=<symbolId>`. */
export interface SourceResponse {
  symbol: SymbolInfo;
  /** The exact source lines `symbol.line` to `symbol.endLine`, joined with "\n". */
  code: string;
}

/** Payload of every non-2xx response from `/api/*`. */
export interface ErrorResponse {
  error: string;
}
