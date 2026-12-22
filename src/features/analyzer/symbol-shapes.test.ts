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

describe('a function stored in a variable', () => {
  it('is called an arrow only when it is one', () => {
    expect(shapes('const a = () => {};\nconst b = function () {};')).toEqual(['arrow a 1-1', 'function b 2-2']);
  });
});
