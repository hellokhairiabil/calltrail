import { describe, expect, it } from 'vitest';
import type { Graph } from '../graph/index.js';
import { analyzeFiles, outcomes } from './test-helpers.js';

/** Enough of React's types to check that wrapped components can be called. */
const REACT = {
  'node_modules/react/package.json': JSON.stringify({ name: 'react', version: '19.0.0', types: 'index.d.ts' }),
  'node_modules/react/index.d.ts': `export type FC = (props: any) => null;
export declare function memo(c: FC): FC;
export declare function forwardRef(c: (props: any, ref: any) => null): FC;
export declare function useCallback<T>(fn: T, deps: unknown[]): T;
export declare function cache<T>(fn: T): T;
export declare function useMemo<T>(fn: () => T, deps: unknown[]): T;
export declare function useEffect(fn: () => void, deps: unknown[]): void;
`,
};
const graphOf = (source: string, react: Record<string, string> = REACT): Graph =>
  analyzeFiles({ ...react, 'a.tsx': `import * as React from 'react';\nimport { memo, forwardRef, useCallback, cache, useMemo, useEffect } from 'react';\n${source}` });
/** Every symbol but `<module>`, as `kind name`. */
const names = (g: Graph): string[] => g.symbols.filter((s) => s.kind !== 'module').map((s) => `${s.kind} ${s.name}`);

describe('a function given to one of the wrappers of React', () => {
  const SOURCE = `function f() {}
export const Button = React.forwardRef((props, ref) => { f(); return null; });
export const Card = memo(function Inner() { f(); return null; });
export const Both = memo(forwardRef((props, ref) => null));
export const getUser = cache(async () => f());
export function Page() {
  const save = useCallback(() => { f(); }, []);
  const total = useMemo(() => { f(); return 1; }, []);
  save(); getUser();
  return <><Button onClick={save} /><Card /><Both /></>;
}`;

  it('is an entry under the name of the variable, but a memoised value is not', () => {
    expect(names(graphOf(SOURCE))).toEqual(['function f', 'arrow Button', 'function Card', 'arrow Both', 'arrow getUser', 'function Page', 'arrow save']);
  });

  it('is what the variable leads to', () => {
    const graph = graphOf(SOURCE);
    expect(outcomes(graph, 'a.tsx#Page')).toEqual([
      'Both -> a.tsx#Both',
      'Button -> a.tsx#Button',
      'Card -> a.tsx#Card',
      'f -> a.tsx#f',
      'getUser -> a.tsx#getUser',
      'save -> a.tsx#save',
      'save -> a.tsx#save',
      'useCallback -> external',
      'useMemo -> external',
    ]);
    expect(outcomes(graph, 'a.tsx#Button')).toEqual(['React.forwardRef -> external', 'f -> a.tsx#f']);
  });

  it('is recognised before React is installed', () => {
    const graph = graphOf(SOURCE, { 'package.json': JSON.stringify({ dependencies: { react: '^19.0.0' } }) });
    expect(outcomes(graph, 'a.tsx#Page')).toContain('Button -> a.tsx#Button');
  });

  it('leads to the component when it is given by name', () => {
    const graph = analyzeFiles({
      ...REACT,
      'card.tsx': "import { memo } from 'react';\nfunction Card() { return null; }\nexport default memo(Card);",
      'use.tsx': "import Card from './card';\nexport function Page() { return <Card />; }",
    });
    expect(outcomes(graph, 'use.tsx#Page')).toEqual(['Card -> card.tsx#Card']);
  });

  it('can be the default export itself', () => {
    const graph = analyzeFiles({
      ...REACT,
      'card.tsx': "import { memo } from 'react';\nexport default memo(() => null);",
      'use.tsx': "import Card from './card';\nexport function Page() { return <Card />; }",
    });
    expect(outcomes(graph, 'use.tsx#Page')).toEqual(['Card -> card.tsx#default']);
  });

  it('is not assumed for a function that merely has the same name', () => {
    const graph = analyzeFiles({ 'a.ts': 'function memo(fn: () => void) { return () => {}; }\nfunction user() { const g = memo(() => {}); g(); }' });
    expect(names(graph)).toEqual(['function memo', 'function user']);
    expect(outcomes(graph, 'a.ts#user')).toEqual(['g -> unresolved', 'memo -> a.ts#memo']);
  });
});

describe('a function given to any other wrapper', () => {
  const WRAP = 'function f() {}\nfunction guard(fn: () => void) { return () => { fn(); }; }\nfunction numbers(fn: () => void) { return [1]; }\n';

  it('is an entry when a top-level constant can be called', () => {
    const graph = graphOf(`${WRAP}export const action = guard(async () => { f(); });\nexport const list = numbers(() => { f(); });\nfunction user() { action(); }`);
    expect(names(graph)).toEqual(['function f', 'function guard', 'function numbers', 'arrow action', 'function user']);
    expect(outcomes(graph, 'a.tsx#action')).toEqual(['f -> a.tsx#f', 'guard -> a.tsx#guard']);
    expect(outcomes(graph, 'a.tsx#user')).toEqual(['action -> a.tsx#action']);
  });

  it('is an entry for curried wrappers too', () => {
    expect(names(graphOf('function make() { return (fn: () => void) => () => { fn(); }; }\nexport const useStore = make()(() => {});'))).toEqual(['function make', 'arrow useStore']);
  });

  it('stays part of the function around it, so what it calls is not lost from there', () => {
    const graph = graphOf(`${WRAP}function user() { const stop = guard(() => { f(); }); return stop; }`);
    expect(outcomes(graph, 'a.tsx#user')).toEqual(['f -> a.tsx#f', 'guard -> a.tsx#guard']);
  });
});
