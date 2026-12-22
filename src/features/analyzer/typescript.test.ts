import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

const graphOf = (source: string) => analyzeFiles({ 'a.ts': source });
const user = (source: string): string[] => outcomes(graphOf(source), 'a.ts#user');

describe('declarations without a body', () => {
  it('overload signatures lead to the one implementation', () => {
    const graph = graphOf(`function f(x: string): void;
function f(x: number): void;
function f(x: unknown) { log(x); }
function log(x: unknown) {}
class K {
  m(x: string): void;
  m(x: number): void;
  m(x: unknown) { log(x); }
}
function user() { f('a'); f(1); new K().m(1); }`);
    expect(graph.symbols.map((s) => s.id)).toEqual(['a.ts#f', 'a.ts#log', 'a.ts#K', 'a.ts#K.m', 'a.ts#user']);
    expect(graph.symbols.find((s) => s.id === 'a.ts#f')?.line).toBe(3);
    expect(outcomes(graph, 'a.ts#user')).toEqual(['K -> a.ts#K', 'f -> a.ts#f', 'f -> a.ts#f', 'new K().m -> a.ts#K.m']);
  });

  it('constructor overloads lead to the one implementation', () => {
    const graph = graphOf('class K {\n  constructor(x: string);\n  constructor(x: number);\n  constructor(x: unknown) {}\n}\nfunction user() { new K(1); }');
    expect(outcomes(graph, 'a.ts#user')).toEqual(['K -> a.ts#K.constructor']);
    expect(graph.symbols.filter((s) => s.kind === 'constructor').map((s) => s.line)).toEqual([4]);
  });

  it('abstract methods are not symbols and calls to them are not resolved', () => {
    const graph = graphOf('abstract class Job {\n  start() { this.work(); }\n  abstract work(): void;\n}\nclass Mail extends Job { work() {} }');
    expect(graph.symbols.map((s) => s.name)).toEqual(['Job', 'Job.start', 'Mail', 'Mail.work']);
    expect(outcomes(graph, 'a.ts#Job.start')).toEqual(['this.work -> unresolved']);
  });

  it('interface methods are not resolved, whoever implements them', () => {
    expect(user('interface Repo { find(): void }\nclass PgRepo implements Repo { find() {} }\nfunction user(repo: Repo) { repo.find(); }')).toEqual(['repo.find -> unresolved']);
  });

  it('declared functions live outside the project', () => {
    expect(user('declare function track(name: string): void;\ndeclare global { function gtag(name: string): void }\nexport function user() { track("a"); gtag("b"); }')).toEqual([
      'gtag -> external',
      'track -> external',
    ]);
  });
});

describe('type-only syntax', () => {
  it('does not hide what is called', () => {
    expect(user('function f() {}\nconst g = (() => {}) as unknown as () => number;\nconst t = { f } satisfies object;\nfunction user() { (f as any)(); f!(); (<any>f)(); g(); t.f(); }')).toEqual([
      '(<any>f) -> a.ts#f',
      '(f as any) -> a.ts#f',
      'f! -> a.ts#f',
      'g -> a.ts#g',
      't.f -> a.ts#f',
    ]);
  });

  it('does not count types as calls or symbols', () => {
    expect(graphOf('type A = ReturnType<typeof f>;\ninterface B { m(): void }\nenum C { X }\nfunction f() {}').symbols.map((s) => s.name)).toEqual(['f']);
  });
});

describe('a receiver whose type the author wrote', () => {
  const SERVICE = 'class Service { run() {} }\n';

  it('is trusted for a parameter', () => {
    expect(user(`${SERVICE}function user(s: Service, t?: Service) { s.run(); t?.run(); }`)).toEqual(['s.run -> a.ts#Service.run', 't?.run -> a.ts#Service.run']);
  });

  it('is trusted for destructured props', () => {
    expect(user(`${SERVICE}function user({ s }: { s: Service }) { s.run(); }`)).toEqual(['s.run -> a.ts#Service.run']);
  });

  it('is trusted for a dependency injected through the constructor', () => {
    const graph = graphOf(`${SERVICE}class Page {\n  constructor(private readonly s: Service) {}\n  load() { this.s.run(); }\n}`);
    expect(outcomes(graph, 'a.ts#Page.load')).toEqual(['this.s.run -> a.ts#Service.run']);
  });

  it('says that library methods are outside the project', () => {
    expect(user('function user(items: string[], kind: "a" | "b", id: string | number[]) { items.map((i) => i.trim()); kind.toUpperCase(); id.slice(1); }')).toEqual([
      'i.trim -> external',
      'id.slice -> external',
      'items.map -> external',
      'kind.toUpperCase -> external',
    ]);
  });

  it('is not enough when a subclass overrides the method', () => {
    expect(user(`${SERVICE}class Loud extends Service { run() {} }\nfunction user(s: Service) { s.run(); }`)).toEqual(['s.run -> unresolved']);
  });

  it('is not enough when a project class overrides a library method', () => {
    expect(user('class Cache extends Map<string, string> { get(k: string) { return k; } }\nfunction user(m: Map<string, string>) { m.get("a"); m.has("a"); }')).toEqual([
      'm.get -> unresolved',
      'm.has -> external',
    ]);
  });

  it('is not assumed for a variable that is given another object of the same shape', () => {
    expect(user(`${SERVICE}class Twin { run() {} }\nfunction user() { let s = new Service(); s = new Twin(); s.run(); }`)).toContain('s.run -> unresolved');
  });

  it('is trusted for a variable that is assigned again but declares its type', () => {
    expect(user(`${SERVICE}declare function find(): Service;\nfunction user() { let s: Service = find(); s = find(); s.run(); let n = ''; n = 'x'; n.trim(); }`)).toEqual([
      'find -> external',
      'find -> external',
      'n.trim -> external',
      's.run -> a.ts#Service.run',
    ]);
  });

  it('does not say which function a callback parameter holds', () => {
    expect(user('function user(cb: () => void, x: any) { cb(); x.run(); }')).toEqual(['cb -> unresolved', 'x.run -> unresolved']);
  });
});

describe('private methods', () => {
  it('are resolved, and nothing can override them', () => {
    const graph = graphOf('class K {\n  go() { this.#load(); }\n  #load() {}\n}\nclass L extends K {\n  #load() {}\n}');
    expect(outcomes(graph, 'a.ts#K.go')).toEqual(['this.#load -> a.ts#K.#load']);
  });
});

describe('a type that shares its name with a function', () => {
  it('does not hide the function', () => {
    const graph = analyzeFiles({
      'types.ts': 'export interface User { id: string }',
      'user.tsx': "import type { User } from './types';\nexport function User(p: { user: User }) { return null; }\nexport function Page() { return <User user={{ id: '1' }} />; }",
      'use.tsx': "import { User } from './user';\nexport function Other() { return <User user={{ id: '1' }} />; }",
    });
    expect(outcomes(graph, 'user.tsx#Page')).toEqual(['User -> user.tsx#User']);
    expect(outcomes(graph, 'use.tsx#Other')).toEqual(['User -> user.tsx#User']);
  });
});
