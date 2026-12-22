import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';
import type { Graph } from '../graph/index.js';
import { fixture } from './test-helpers.js';

/** Small seeded generator, so a failing seed can be replayed exactly. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Expected {
  from: string;
  callee: string;
  kind: 'call' | 'callback';
  resolution: 'resolved' | 'external' | 'unresolved';
  to: string | null;
}

const key = (e: Expected): string => `${e.from} ${e.kind} ${e.callee} ${e.resolution} ${e.to ?? '-'}`;

/**
 * Writes a random program whose edges are known from how it was built.
 * Every bug found in the analyzer so far came from guessing a target for a call whose target
 * the program does not fix, so the generator mixes both kinds.
 */
function generate(seed: number): { source: string; expected: Expected[] } {
  const rnd = mulberry32(seed);
  const int = (n: number): number => Math.floor(rnd() * n);
  const count = 2 + int(6);
  const name = (i: number): string => `f${i}`;
  const expected: Expected[] = [];
  /** A function that is not called here, only given to something that may call it. */
  const handed = (fn: string): Omit<Expected, 'from'> => ({ callee: fn, kind: 'callback', resolution: 'resolved', to: `p.js#${fn}` });
  const lines: string[] = [
    'class A { run() {} }',
    'class B { run() {} }',
    'class C extends A { run() {} }',
    'const app = {};',
    'function pick(x) {',
    '  return x ? f0 : f1;',
    '}',
    'function give() {',
    '  return f1;',
    '}',
    '',
  ];

  for (let i = 0; i < count; i++) {
    const from = `p.js#${name(i)}`;
    const body: string[] = [];
    const add = (text: string, ...edges: Omit<Expected, 'from'>[]): void => {
      body.push(`  ${text}`);
      for (const e of edges) expected.push({ from, ...e });
    };
    for (let s = 0, n = int(6); s < n; s++) {
      const j = int(count);
      switch (int(17)) {
        case 0: // A named function: always resolved.
          add(`${name(j)}(a);`, { callee: name(j), kind: 'call', resolution: 'resolved', to: `p.js#${name(j)}` });
          break;
        case 1: // A parameter: dynamic dispatch, never a guess.
          add('cb(a);', { callee: 'cb', kind: 'call', resolution: 'unresolved', to: null });
          break;
        case 2: // A variable that holds whatever `pick` returned.
          add(
            `const h${s} = pick(a); h${s}();`,
            { callee: 'pick', kind: 'call', resolution: 'resolved', to: 'p.js#pick' },
            { callee: `h${s}`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        case 3: // A method on an untyped value.
          add('a.go();', { callee: 'a.go', kind: 'call', resolution: 'unresolved', to: null });
          break;
        case 4: // A built-in: outside the project.
          add('Math.max(1, 2);', { callee: 'Math.max', kind: 'call', resolution: 'external', to: null });
          break;
        case 5: // A function passed by reference.
          add(
            `[1].map(${name(j)});`,
            { callee: '[1].map', kind: 'call', resolution: 'external', to: null },
            handed(name(j)),
          );
          break;
        case 6: // A receiver that is one of two classes: either `run` may be the one that runs.
          add(
            `const u${s} = a ? new A() : new B(); u${s}.run();`,
            { callee: 'A', kind: 'call', resolution: 'resolved', to: 'p.js#A' },
            { callee: 'B', kind: 'call', resolution: 'resolved', to: 'p.js#B' },
            { callee: `u${s}.run`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        case 7: // A receiver that is exactly one class.
          add(
            `const s${s} = new A(); s${s}.run();`,
            { callee: 'A', kind: 'call', resolution: 'resolved', to: 'p.js#A' },
            { callee: `s${s}.run`, kind: 'call', resolution: 'resolved', to: 'p.js#A.run' },
          );
          break;
        case 8: // A receiver that is reassigned to another class.
          add(
            `let q${s} = new A(); q${s} = new B(); q${s}.run();`,
            { callee: 'A', kind: 'call', resolution: 'resolved', to: 'p.js#A' },
            { callee: 'B', kind: 'call', resolution: 'resolved', to: 'p.js#B' },
            { callee: `q${s}.run`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        case 9: // A variable that starts as a function and is later pointed elsewhere.
          add(
            `let r${s} = function () {}; if (a) r${s} = ${name(j)}; r${s}();`,
            { callee: `r${s}`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        case 10: // An object whose property is one of two functions.
          add(
            `const o${s} = { m: a ? f0 : f1 }; o${s}.m();`,
            handed('f0'),
            handed('f1'),
            { callee: `o${s}.m`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        case 11: // The same choice, hidden behind destructuring.
          add(
            `const { m: d${s} } = a ? { m: f0 } : { m: f1 }; d${s}();`,
            handed('f0'),
            handed('f1'),
            { callee: `d${s}`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        case 12: // An object whose property is exactly one function.
          add(
            `const v${s} = { m: ${name(j)} }; const { m: w${s} } = v${s}; v${s}.m(); w${s}();`,
            handed(name(j)),
            { callee: `v${s}.m`, kind: 'call', resolution: 'resolved', to: `p.js#${name(j)}` },
            { callee: `w${s}`, kind: 'call', resolution: 'resolved', to: `p.js#${name(j)}` },
          );
          break;
        case 13: // The same object, but the property is written again.
          add(
            `const z${s} = { m: ${name(j)} }; if (a) z${s}.m = f0; z${s}.m();`,
            handed(name(j)),
            { callee: `z${s}.m`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        case 14: // A function that always gives back the same function.
          add(
            'const g' + s + ' = give(); g' + s + '();',
            { callee: 'give', kind: 'call', resolution: 'resolved', to: 'p.js#give' },
            { callee: `g${s}`, kind: 'call', resolution: 'resolved', to: 'p.js#f1' },
          );
          break;
        case 15: // A method that a subclass overrides, on a value that may be either.
          add(
            `const k${s} = a ? new A() : new C(); k${s}.run();`,
            { callee: 'A', kind: 'call', resolution: 'resolved', to: 'p.js#A' },
            { callee: 'C', kind: 'call', resolution: 'resolved', to: 'p.js#C' },
            { callee: `k${s}.run`, kind: 'call', resolution: 'unresolved', to: null },
          );
          break;
        default: // A property assigned twice: which assignment runs depends on the path taken.
          add(
            `app.m${s} = function () {}; app.m${s} = () => {}; app.m${s}();`,
            { callee: `app.m${s}`, kind: 'call', resolution: 'unresolved', to: null },
          );
      }
    }
    lines.push(`function ${name(i)}(a, cb) {`, ...body, '}', '');
  }
  return { source: lines.join('\n'), expected };
}

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe('generated programs', () => {
  it.each(Array.from({ length: Number(process.env['SEEDS'] ?? 12) }, (_, i) => i + 1))(
    'seed %i: every edge matches what the program says, nothing is guessed',
    (seed) => {
      const { source, expected } = generate(seed);
      const dir = mkdtempSync(path.join(tmpdir(), 'calltrail-gen-'));
      dirs.push(dir);
      writeFileSync(path.join(dir, 'p.js'), source);

      const graph = analyze(dir);
      const actual = graph.edges
        .filter((e) => e.from !== 'p.js#pick' && e.from !== 'p.js#give')
        .map((e) => key({ from: e.from, callee: e.callee, kind: e.kind === 'callback' ? 'callback' : 'call', resolution: e.resolution, to: e.to }));

      expect(actual.sort(), `replay with seed ${seed}\n${source}`).toEqual(expected.map(key).sort());
    },
  );
});

describe('every fixture graph', () => {
  const names = ['esm-basic', 'classes', 'cjs', 'dynamic', 'with-tests', 'assigned'];

  const invariants = (g: Graph): string[] => {
    const ids = new Set(g.symbols.map((s) => s.id));
    const problems: string[] = [];
    if (ids.size !== g.symbols.length) problems.push('duplicate symbol ids');
    for (const s of g.symbols) {
      if (s.line < 1 || s.endLine < s.line) problems.push(`bad range ${s.id}`);
      if (s.file.startsWith('/') || s.file.includes('\\')) problems.push(`not root-relative ${s.id}`);
    }
    for (const e of g.edges) {
      if (!ids.has(e.from)) problems.push(`edge from unknown ${e.from}`);
      if (e.resolution === 'resolved' && (e.to === null || !ids.has(e.to))) problems.push(`resolved edge to nothing ${e.from} ${e.callee}`);
      if (e.resolution !== 'resolved' && e.to !== null) problems.push(`${e.resolution} edge with a target ${e.from} ${e.callee}`);
      if (e.kind === 'callback' && e.resolution !== 'resolved') problems.push(`callback not resolved ${e.callee}`);
    }
    return problems;
  };

  it.each(names)('%s holds the graph invariants', (name) => {
    expect(invariants(analyze(fixture(name), { includeTests: true }))).toEqual([]);
  });

  it.each(names)('%s gives the same graph twice', (name) => {
    expect(JSON.stringify(analyze(fixture(name)))).toBe(JSON.stringify(analyze(fixture(name))));
  });
});
