import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

/** A small library as npm would install it. */
const LIBRARY = {
  'node_modules/ui/package.json': JSON.stringify({ name: 'ui', version: '1.0.0', types: 'index.d.ts' }),
  'node_modules/ui/index.d.ts': `export interface Handlers { onClick?: () => void; onClose?(): void; onOpen: () => void }
export interface Event { stop(): void; apply(x: number): void }
export type Setter = (value: number) => void;
export declare function useState(initial: number): [number, Setter];
export declare function useRouter(): { push: (url: string) => void; back(): void };
export declare function sample<T>(items: T[]): T;
export declare function debounce<T>(fn: T): Setter;
export declare const z: { string(): { min: (n: number) => { max: (n: number) => void } } };
`,
};
const user = (source: string): string[] => outcomes(analyzeFiles({ ...LIBRARY, 'a.ts': `import * as ui from 'ui';\nimport { debounce, sample, useRouter, useState, z } from 'ui';\n${source}` }), 'a.ts#user');

describe('a function the caller hands over', () => {
  it('is not said to be outside, even when a library declares its type', () => {
    expect(user('function user(props: ui.Handlers) { props.onClick?.(); props.onClose?.(); props.onOpen(); }')).toEqual([
      'props.onClick -> unresolved',
      'props.onClose -> unresolved',
      'props.onOpen -> unresolved',
    ]);
    expect(user('function user({ onOpen }: ui.Handlers) { onOpen(); }')).toEqual(['onOpen -> unresolved']);
  });

  it('is not said to be outside when it is written in the project', () => {
    expect(user('function user() { const h: ui.Handlers = { onOpen() {} }; h.onOpen(); }')).toEqual(['h.onOpen -> unresolved']);
  });

  it('is told apart from the methods a library object brings itself', () => {
    expect(user('function user(e: ui.Event) { e.stop(); e.apply(1); }')).toEqual(['e.apply -> external', 'e.stop -> external']);
  });
});

describe('a value made by a library', () => {
  it('is outside, and so is everything it carries', () => {
    expect(user('function user() { const router = useRouter(); router.push("/"); router.back(); z.string().min(1).max(2); }')).toEqual([
      'router.back -> external',
      'router.push -> external',
      'useRouter -> external',
      'z.string -> external',
      'z.string().min -> external',
      'z.string().min(1).max -> external',
    ]);
  });

  it('is outside after destructuring and under another name', () => {
    expect(user('function user() { const [n, setN] = useState(0); setN(n); const { push: go } = useRouter(); go("/"); const { log } = console; log(1); }')).toEqual([
      'go -> external',
      'log -> external',
      'setN -> external',
      'useRouter -> external',
      'useState -> external',
    ]);
  });

  it('is outside when a wrapper has a type of its own', () => {
    expect(user('function f() {}\nfunction user() { const later = debounce(f); later(1); }')).toContain('later -> external');
  });

  it('is not outside when the library gives back a project function', () => {
    expect(user('function f() {}\nfunction g() {}\nfunction user() { const one = sample([f, g]); one(); }')).toContain('one -> unresolved');
  });

  it('is not outside when the variable is written again', () => {
    expect(user('function f() {}\nfunction user() { let [, set] = useState(0); set = f; set(1); }')).toContain('set -> unresolved');
  });
});

describe('a package that is not installed', () => {
  const manifest = (fields: object): string => JSON.stringify(fields);
  const PACKAGE = { 'package.json': manifest({ name: 'app', dependencies: { zod: '^3.0.0', '@acme/ui': '1.0.0' }, devDependencies: { vitest: '1' } }) };

  it('is outside when package.json lists it, and so are the modules of Node', () => {
    const graph = analyzeFiles({
      ...PACKAGE,
      'src/a.ts': `import { z } from 'zod';
import * as ui from '@acme/ui/button';
import fs from 'node:fs';
import { join } from 'path';
export function user() { z.string(); ui.kit.show(); fs.readFileSync(join('a')); }`,
      'src/b.js': "const { it } = require('vitest');\nconst os = require('os');\nfunction user() { it(); os.cpus(); }",
    });
    expect(outcomes(graph, 'src/a.ts#user')).toEqual(['fs.readFileSync -> external', 'join -> external', 'ui.kit.show -> external', 'z.string -> external']);
    expect(outcomes(graph, 'src/b.js#user')).toEqual(['it -> external', 'os.cpus -> external']);
  });

  it('does not say where a call on its results goes, since nothing describes them', () => {
    const graph = analyzeFiles({ ...PACKAGE, 'a.ts': "import { z } from 'zod';\nexport function user() { z.string().min(1); }" });
    expect(outcomes(graph, 'a.ts#user')).toEqual(['z.string -> external', 'z.string().min -> unresolved']);
  });

  it('is only unknown when nothing lists it', () => {
    const graph = analyzeFiles({ ...PACKAGE, 'a.ts': "import { x } from 'mystery';\nimport { y } from './missing';\nexport function user() { x(); y(); }" });
    expect(outcomes(graph, 'a.ts#user')).toEqual(['x -> unresolved', 'y -> unresolved']);
  });

  it('is only unknown when it is a package of this very repository', () => {
    const graph = analyzeFiles({
      'package.json': manifest({ name: 'mono', dependencies: { '@mono/a': 'workspace:*' } }),
      'app/package.json': manifest({ name: 'app', dependencies: { '@mono/b': '1.0.0' } }),
      'libs/b/package.json': manifest({ name: '@mono/b' }),
      'libs/b/index.ts': 'export function b() {}',
      'app/use.ts': "import { a } from '@mono/a';\nimport { b } from '@mono/b';\nexport function user() { a(); b(); }",
    });
    expect(outcomes(graph, 'app/use.ts#user')).toEqual(['a -> unresolved', 'b -> unresolved']);
  });

  it('is found in the package.json above when only a part of the project is read', () => {
    const graph = analyzeFiles({ ...PACKAGE, 'src/a.ts': "import { z } from 'zod';\nexport function user() { z.string(); }" }, {}, 'src');
    expect(outcomes(graph, 'a.ts#user')).toEqual(['z.string -> external']);
  });
});

describe('global types that packages install', () => {
  const NODE_TYPES = {
    'package.json': JSON.stringify({ name: '@types/node', types: 'index.d.ts' }),
    'index.d.ts': "declare var process: { stdout: { write(text: string): void } };\ndeclare module 'node:fs' { export function readFileSync(path: string, encoding: string): string }",
  };
  const installed = (folder: string): Record<string, string> => Object.fromEntries(Object.entries(NODE_TYPES).map(([name, text]) => [`${folder}node_modules/@types/node/${name}`, text]));
  const SOURCE = "import { readFileSync } from 'node:fs';\nexport function user() { process.stdout.write('a'); readFileSync('a', 'utf8').split(','); }";
  const KNOWN = ["process.stdout.write -> external", "readFileSync -> external", "readFileSync('a', 'utf8').split -> external"];

  it('are read although no file imports them', () => {
    expect(outcomes(analyzeFiles({ ...installed(''), 'src/a.ts': SOURCE }), 'src/a.ts#user')).toEqual(KNOWN);
  });

  it('are found above the folder that is read', () => {
    expect(outcomes(analyzeFiles({ ...installed(''), 'src/a.ts': SOURCE }, {}, 'src'), 'a.ts#user')).toEqual(KNOWN);
  });

  it('are found in the app that installs them', () => {
    expect(outcomes(analyzeFiles({ ...installed('apps/web/'), 'apps/web/a.ts': SOURCE }), 'apps/web/a.ts#user')).toEqual(KNOWN);
  });
});

describe('an object that holds components of a library', () => {
  it('leads outside the project', () => {
    const graph = analyzeFiles({
      'package.json': JSON.stringify({ dependencies: { icons: '1' } }),
      'icons.ts': "import { Loader, type Icon } from 'icons';\nexport const Icons = { spinner: Loader, own: () => null };\nexport const same = Loader;",
      'use.tsx': "import { Icons, same as Same } from './icons';\nexport function Page() { return <><Icons.spinner /><Icons.own /><Same /></>; }",
    });
    expect(outcomes(graph, 'use.tsx#Page')).toEqual(['Icons.own -> icons.ts#Icons.own', 'Icons.spinner -> external', 'Same -> external']);
  });
});
