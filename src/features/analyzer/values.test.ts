import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

const TWO = 'function f1() {}\nfunction f2() {}\nconst c = Math.random() > 0.5;\n';

/** What `user` calls in a one-file program that has `f1`, `f2` and an unknowable condition `c`. */
const user = (source: string): string[] => outcomes(analyzeFiles({ 'a.js': TWO + source }), 'a.js#user');

describe('a value that depends on a condition', () => {
  it('is not resolved when an object property holds it', () => {
    expect(user('const obj = { run: c ? f1 : f2 };\nfunction user() { obj.run(); }')).toEqual(['obj.run -> unresolved']);
  });

  it('is not resolved when it is destructured from one of two objects', () => {
    expect(user('const a = { go: f1 };\nconst b = { go: f2 };\nfunction user() { const { go } = c ? a : b; go(); }')).toEqual(['go -> unresolved']);
  });

  it('is not resolved when it comes out of a list', () => {
    expect(user('const list = [f1, f2];\nfunction user() { for (const fn of list) fn(); }')).toEqual(['fn -> unresolved']);
  });

  it('is not resolved when a constructor stores it on this', () => {
    const graph = analyzeFiles({ 'a.js': `${TWO}class K {\n  constructor() { this.h = c ? f1 : f2; }\n  go() { this.h(); }\n}` });
    expect(outcomes(graph, 'a.js#K.go')).toEqual(['this.h -> unresolved']);
  });

  it('is not resolved when a function returns it inside an object', () => {
    expect(user('function hook() { return { act: c ? f1 : f2 }; }\nfunction user() { const { act } = hook(); act(); }')).toEqual([
      'act -> unresolved',
      'hook -> a.js#hook',
    ]);
  });

  it('is not resolved when a function returns one of two functions', () => {
    expect(user('function pick() { if (c) return f1; return f2; }\nfunction user() { const fn = pick(); fn(); }')).toEqual([
      'fn -> unresolved',
      'pick -> a.js#pick',
    ]);
  });
});

describe('a value that is written again', () => {
  it('is not resolved when the variable is reassigned by destructuring', () => {
    expect(user('let run = f1;\n[run] = [f2];\nfunction user() { run(); }')).toEqual(['run -> unresolved']);
  });

  it('is not resolved when a loop writes the variable', () => {
    expect(user('var run = f1;\nfor (run of [f2]);\nfunction user() { run(); }')).toEqual(['run -> unresolved']);
  });

  it('is not resolved when another file replaces the property', () => {
    const graph = analyzeFiles({
      'api.mjs': 'export function load() {}\nexport const api = { get: load };',
      'patch.mjs': "import { api } from './api.mjs';\napi.get = () => {};",
      'use.mjs': "import { api } from './api.mjs';\nexport function user() { api.get(); }",
    });
    expect(outcomes(graph, 'use.mjs#user')).toEqual(['api.get -> unresolved']);
  });

  it('is not resolved when a function declaration is replaced', () => {
    expect(user('f1 = f2;\nfunction user() { f1(); }')).toEqual(['f1 -> unresolved']);
  });

  it('stays resolved when only an unrelated variable of the same name is written', () => {
    expect(user('function other() { let f1 = 0; f1 = 1; return f1; }\nfunction user() { f1(); }')).toEqual(['f1 -> a.js#f1']);
  });

  it('is not resolved when a later spread may replace the property', () => {
    expect(user('const extra = JSON.parse("{}");\nconst obj = { run: f1, ...extra };\nfunction user() { obj.run(); }')).toEqual(['obj.run -> unresolved']);
  });
});

describe('a value that can only be one thing', () => {
  it('is followed through a constant that names it', () => {
    expect(user('const alias = f1;\nfunction user() { alias(); }')).toEqual(['alias -> a.js#f1']);
  });

  it('is followed through nested objects', () => {
    expect(user('const api = { users: { load: f1 } };\nfunction user() { api.users.load(); }')).toEqual(['api.users.load -> a.js#f1']);
  });

  it('is followed through destructuring, with renames and defaults', () => {
    expect(user('const api = { load: f1, deep: { save: f2 } };\nfunction user() { const { load: go = f2, deep: { save } } = api; go(); save(); }')).toEqual([
      'go -> a.js#f1',
      'save -> a.js#f2',
    ]);
  });

  it('is followed through the object a function returns', () => {
    expect(user('function hook() { const open = () => {}; return { open }; }\nfunction user() { const { open } = hook(); open(); }')).toEqual([
      'hook -> a.js#hook',
      'open -> a.js#open',
    ]);
  });

  it('is followed through the array a function returns', () => {
    expect(user('function hook() { const set = () => {}; return [1, set]; }\nfunction user() { const [, set] = hook(); set(); }')).toEqual([
      'hook -> a.js#hook',
      'set -> a.js#set',
    ]);
  });

  it('ignores the branch that returns nothing, which cannot be called', () => {
    expect(user('function hook() { if (c) return null; return { go: f1 }; }\nfunction user() { hook().go(); }')).toEqual([
      'hook -> a.js#hook',
      'hook().go -> a.js#f1',
    ]);
  });

  it('is followed through await when the function is async', () => {
    expect(user('async function load() { return { go: f1 }; }\nasync function user() { const { go } = await load(); go(); }')).toEqual([
      'go -> a.js#f1',
      'load -> a.js#load',
    ]);
  });

  it('is followed through bind', () => {
    expect(user('const bound = f1.bind(null, 1);\nfunction user() { bound(); }')).toEqual(['bound -> a.js#f1']);
  });

  it('is followed through members added to an object later', () => {
    expect(user('const app = {};\napp.go = f1;\nfunction make() { return app; }\nfunction user() { make().go(); }')).toEqual([
      'make -> a.js#make',
      'make().go -> a.js#f1',
    ]);
  });

  it('is followed through a module that exports another module', () => {
    const graph = analyzeFiles({
      'lib/app.js': 'exports = module.exports = createApp;\nfunction createApp() {}\nexports.version = 1;',
      'index.js': "module.exports = require('./lib/app');",
      'use.js': "const app = require('./index');\nfunction user() { app(); require('./lib/app')(); }",
    });
    expect(outcomes(graph, 'use.js#user')).toEqual(['app -> lib/app.js#createApp', "require('./lib/app') -> lib/app.js#createApp"]);
  });

  it('is followed through a dynamic import', () => {
    const graph = analyzeFiles({
      'lazy.mjs': 'export function load() {}',
      'use.mjs': "export async function user() { const { load } = await import('./lazy.mjs'); load(); }",
    });
    expect(outcomes(graph, 'use.mjs#user')).toEqual(['load -> lazy.mjs#load']);
  });

  it('is followed through this inside an object that is used as it is', () => {
    const graph = analyzeFiles({ 'a.js': `${TWO}const o = { run: f1, go() { this.run(); } };\no.go();` });
    expect(graph.edges.find((e) => e.callee === 'this.run')).toMatchObject({ to: 'a.js#f1' });
  });

  it('is followed through this inside a function stored under a computed name', () => {
    const graph = analyzeFiles({ 'a.js': `${TWO}const app = {};\napp.run = f1;\nfor (const m of ['x']) app[m] = function () { this.run(); };` });
    expect(graph.edges.find((e) => e.callee === 'this.run')).toMatchObject({ to: 'a.js#f1' });
  });

  it('is not followed through this inside an object that is handed to other code', () => {
    const graph = analyzeFiles({ 'a.js': `${TWO}mix({ run: f1, go() { this.run(); } });` });
    expect(graph.edges.find((e) => e.callee === 'this.run')).toMatchObject({ to: null, resolution: 'unresolved' });
  });

  it('gives up on constants that refer to each other', () => {
    expect(user('const a = { get go() { return b.go; } };\nconst b = { go: a.go };\nfunction user() { b.go(); }')).toEqual(['b.go -> unresolved']);
  });
});

describe('a member that is replaced under another name', () => {
  /** What `user` gets when it calls `o.run()` after `source` did something to `o`. */
  const after = (source: string): string => outcomes(analyzeFiles({ 'a.ts': `const o = { run() {} };\n${source}\nfunction user() { o.run(); }` }), 'a.ts#user')[0]!;

  it('is not resolved when an object of unknown identity gets a member of that name', () => {
    expect(after('function patch(x: { run: () => void }) { x.run = () => {}; }\npatch(o);')).toBe('o.run -> unresolved');
    expect(after('function patch(x: any) { x.run = () => {}; }\npatch(o);')).toBe('o.run -> unresolved');
    expect(after('(o as any).run = () => {};')).toBe('o.run -> unresolved');
  });

  it('is not resolved when the member is written by its name in quotes', () => {
    expect(after("o['run'] = () => {};")).toBe('o.run -> unresolved');
    expect(after("Reflect.set(o, 'run', () => {});")).toBe('o.run -> unresolved');
    expect(after("Object.defineProperty(o, 'run', { value() {} });")).toBe('o.run -> unresolved');
    expect(after('Object.defineProperties(o, { run: { value() {} } });')).toBe('o.run -> unresolved');
    expect(after('Object.assign(o, { run() {} });')).toBe('o.run -> unresolved');
    expect(after('const loose: any = o;\nObject.defineProperty(loose, "run", { get() { return () => {}; } });')).toBe('o.run -> unresolved');
  });

  it('is not resolved when the members of another object are copied over it', () => {
    expect(after('const over = { run() {} };\nObject.assign(o, over);')).toBe('o.run -> unresolved');
    expect(after('const over = { stop() {} };\nObject.assign(o, over);')).toBe('o.run -> a.ts#o.run');
  });

  it('stays resolved when a new object or a prototype gets copies', () => {
    expect(after('const over = { run() {} };\nObject.assign({}, over, { run() {} });\nfunction Old(this: any) {}\nObject.assign(Old.prototype, over);\nOld.prototype.run = () => {};')).toBe('o.run -> a.ts#o.run');
  });

  it('stays resolved when a class takes its own fields from an object of its shape', () => {
    const graph = analyzeFiles({ 'a.ts': 'class User { name = ""; constructor(fields: Partial<User>) { Object.assign(this, fields); } label() {} show() { this.label(); } }' });
    expect(outcomes(graph, 'a.ts#User.show')).toEqual(['this.label -> a.ts#User.label']);
  });

  it('stays resolved when an unknown object merely stores data under that name', () => {
    expect(after('function count(x: any, n: number, row: any) { x.run = n; x.run = 1; x.run = row; }')).toBe('o.run -> a.ts#o.run');
  });

  it('stays resolved when an object that was just made gets a function of that name', () => {
    expect(after('declare const proto: any;\nconst fresh = Object.create(proto);\nfresh.run = () => {};\nconst bag: any = {};\nbag.run = () => {};')).toBe('o.run -> a.ts#o.run');
  });

  it('can be told when two objects are stored in each other', () => {
    const graph = analyzeFiles({ 'a.js': 'const app = { req() {} };\nfunction link(req, res) { req.res = res; res.req = req; }\nfunction user() { app.req(); }' });
    expect(outcomes(graph, 'a.js#user')).toEqual(['app.req -> a.js#app.req']);
  });

  it('stays resolved when another known object gets a member of that name', () => {
    expect(after('const other = { run() {} };\nother.run = () => {};\nObject.assign(other, { run() {} });\nclass C { run = () => {}; }\nnew C().run = () => {};')).toBe('o.run -> a.ts#o.run');
  });
});

describe('this inside an object that others build on', () => {
  const base = (child: string): string => {
    const graph = analyzeFiles({ 'a.js': `const base = { run() { this.step(); }, step() {} };\n${child}` });
    return outcomes(graph, 'a.js#base.run')[0]!;
  };

  it('may be the copy or the child', () => {
    expect(base('const child = { ...base, step() {} };')).toBe('this.step -> unresolved');
    expect(base('const child = Object.create(base);\nchild.step = function () {};')).toBe('this.step -> unresolved');
    expect(base('const child = { __proto__: base, step() {} };')).toBe('this.step -> unresolved');
  });

  it('is the object itself when nobody does', () => {
    expect(base('const child = { step() {} };')).toBe('this.step -> a.js#base.step');
  });
});
