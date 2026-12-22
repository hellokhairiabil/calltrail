import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

/** A small library as npm would install it. */
const LIBRARY = {
  'node_modules/ui/package.json': JSON.stringify({ name: 'ui', version: '1.0.0', types: 'index.d.ts' }),
  'node_modules/ui/index.d.ts': `export interface Handlers { onClick?: () => void; onClose?(): void; onOpen: () => void }
export interface Event { stop(): void }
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
    expect(user('function user(e: ui.Event) { e.stop(); }')).toEqual(['e.stop -> external']);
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
