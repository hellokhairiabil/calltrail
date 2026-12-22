import { describe, expect, it } from 'vitest';
import { analyzeFiles } from './test-helpers.js';

const HEAD = 'function f1() {}\nfunction f2() {}\ndeclare const c: boolean;\ndeclare const run: any;\ndeclare const useThing: any;\n';

/** Names of the functions that `user`, or the module when nothing else does, hands over without calling them. */
const handed = (source: string, from = 'user'): string[] =>
  analyzeFiles({ 'a.tsx': HEAD + source })
    .edges.filter((e) => e.kind === 'callback' && e.from === `a.tsx#${from}`)
    .map((e) => e.to!.replace('a.tsx#', ''))
    .sort();

describe('a function handed over without being called', () => {
  it('is linked when it is returned', () => {
    expect(handed('function user() { return f1; }')).toEqual(['f1']);
    expect(handed('const user = () => f1;')).toEqual(['f1']);
  });

  it('is linked when a hook returns it with others', () => {
    expect(handed('function user() { const open = () => {}; return { open, close: f1, deep: { f2 } }; }')).toEqual(['f1', 'f2', 'open']);
    expect(handed('function user() { return [1, f1] as const; }')).toEqual(['f1']);
  });

  it('is linked when it is an option or an item of a list', () => {
    expect(handed('function user() { run({ onDone: f1 }, [f2]); }')).toEqual(['f1', 'f2']);
  });

  it('is linked when it is shared through JSX', () => {
    expect(handed('function user() { return <run.Provider value={{ f1, f2 }} />; }')).toEqual(['f1', 'f2']);
  });

  it('shows every candidate when a condition picks one', () => {
    expect(handed('function user() { const h = c ? f1 : f2; h(); }')).toEqual(['f1', 'f2']);
    expect(handed('function user() { run(c && f1, run.x ?? f2); }')).toEqual(['f1', 'f2']);
  });

  it('is linked from the module that lists it in a table', () => {
    expect(handed('const table = { a: f1 };\nfunction user(k: "a") { table[k](); }', '<module>')).toEqual(['f1']);
  });
});

describe('a function that is only mentioned', () => {
  it('is not linked by a list of dependencies', () => {
    expect(handed('function user() { useThing(() => {}, [f1]); run.useOther(1, [f2]); }')).toEqual([]);
    expect(handed('function user() { useThing([f1]); }')).toEqual(['f1']);
  });

  it('is not linked by a second name, which is followed instead', () => {
    expect(handed('function user() { const g = f1; let h; h = f2; g(); }')).toEqual([]);
  });

  it('is not linked by an export', () => {
    expect(handed('export { f1 };\nexport default { f2 };', '<module>')).toEqual([]);
    const graph = analyzeFiles({ 'a.js': 'function f() {}\nmodule.exports = { f, deep: [f] };\nexports.g = f;' });
    expect(graph.edges).toEqual([]);
  });

  it('is not linked by a wrapper of React that gives it back', () => {
    const graph = analyzeFiles({ 'a.tsx': "import { memo } from 'react';\nfunction Card() { return null; }\nexport default memo(Card);" });
    expect(graph.edges.filter((e) => e.kind === 'callback')).toEqual([]);
  });

  it('is not linked by a comparison, a property of it or a pattern', () => {
    expect(handed('function user(o: any) { if (o === f1) return typeof f1; let x: any; ({ x: x } = { x: f2.name }); return f2.length; }')).toEqual([]);
  });
});
