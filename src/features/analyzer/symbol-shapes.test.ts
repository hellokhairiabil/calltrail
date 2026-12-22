import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

const graphOf = (source: string, file = 'a.ts') => analyzeFiles({ [file]: source });
/** Every symbol but `<module>`, as `kind name line-endLine`. */
const shapes = (source: string, file?: string): string[] =>
  graphOf(source, file)
    .symbols.filter((s) => s.kind !== 'module')
    .map((s) => `${s.kind} ${s.name} ${s.line}-${s.endLine}`);

describe('functions stored in a class field', () => {
  const source = `class Form {
  submit = () => { this.send(); };
  static make = function () { return new Form(); };
  private send() {}
  count = 0;
}`;

  it('are symbols of their class', () => {
    expect(shapes(source)).toEqual(['class Form 1-6', 'arrow Form.submit 2-2', 'function Form.make 3-3', 'method Form.send 4-4']);
  });

  it('are found through this and through the class', () => {
    const graph = graphOf(`${source}\nfunction user() { new Form().submit(); Form.make(); }`);
    expect(outcomes(graph, 'a.ts#Form.submit')).toEqual(['this.send -> a.ts#Form.send']);
    expect(outcomes(graph, 'a.ts#user')).toEqual(['Form -> a.ts#Form', 'Form.make -> a.ts#Form.make', 'new Form().submit -> a.ts#Form.submit']);
  });
});

describe('functions stored in an object', () => {
  const source = `export const api = {
  load() { return this.parse(); },
  parse: () => 1,
  users: {
    find: async function () { return api.load(); },
  },
  retries: 3,
} as const;`;

  it('are symbols named by the path that reaches them', () => {
    expect(shapes(source)).toEqual(['method api.load 2-2', 'arrow api.parse 3-3', 'function api.users.find 5-5']);
  });

  it('are found through that path, from this file and others', () => {
    const graph = analyzeFiles({ 'a.ts': source, 'b.ts': "import { api } from './a';\nexport function user() { api.load(); api.users.find(); }" });
    expect(outcomes(graph, 'a.ts#api.load')).toEqual(['this.parse -> a.ts#api.parse']);
    expect(outcomes(graph, 'a.ts#api.users.find')).toEqual(['api.load -> a.ts#api.load']);
    expect(outcomes(graph, 'b.ts#user')).toEqual(['api.load -> a.ts#api.load', 'api.users.find -> a.ts#api.users.find']);
  });

  it('are found even when the object is typed by an interface', () => {
    expect(outcomes(graphOf('interface Api { load(): void }\nconst api: Api = { load() {} };\nfunction user() { api.load(); }'), 'a.ts#user')).toEqual(['api.load -> a.ts#api.load']);
  });

  it('are symbols when a module exports the object', () => {
    expect(shapes('module.exports = { add(a) {}, sub: (a) => a };\nexports.more = { mul() {} };', 'a.js')).toEqual([
      'method module.exports.add 1-1',
      'arrow module.exports.sub 1-1',
      'method exports.more.mul 2-2',
    ]);
    expect(shapes('export default { load() {} };')).toEqual(['method default.load 1-1']);
  });

  it('are named without the quotes around their key', () => {
    expect(shapes("const api = { 'load': () => {}, 'to-json': { run() {} } };")).toEqual(['arrow api.load 1-1', 'method api.to-json.run 1-1']);
  });

  it('stay part of the function around them when the object is local', () => {
    const graph = graphOf('function f() {}\nfunction user() { const local = { run() { f(); } }; return local; }');
    expect(graph.symbols.map((s) => s.name)).toEqual(['f', 'user']);
    expect(outcomes(graph, 'a.ts#user')).toEqual(['f -> a.ts#f']);
  });
});

describe('a default export without a name', () => {
  it('is a symbol called default', () => {
    expect(shapes('export default function () {}')).toEqual(['function default 1-1']);
    expect(shapes('export default async () => {};')).toEqual(['arrow default 1-1']);
    expect(shapes('export default class {\n  run() {}\n}')).toEqual(['class default 1-3', 'method default.run 2-2']);
  });

  it('is found by whoever imports it', () => {
    const graph = analyzeFiles({
      'f.ts': 'export default function () {}',
      'g.ts': 'export default () => {};',
      'use.ts': "import f from './f';\nimport { default as g } from './g';\nexport function user() { f(); g(); }",
    });
    expect(outcomes(graph, 'use.ts#user')).toEqual(['f -> f.ts#default', 'g -> g.ts#default']);
  });
});

describe('a function stored in a variable', () => {
  it('is called an arrow only when it is one', () => {
    expect(shapes('const a = () => {};\nconst b = function () {};')).toEqual(['arrow a 1-1', 'function b 2-2']);
  });
});
