import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

const graphOf = (source: string, file = 'a.ts') => analyzeFiles({ [file]: source });
/** Every symbol but `<module>`, as `kind name line-endLine`. */
const shapes = (source: string, file?: string): string[] =>
  graphOf(source, file)
    .symbols.filter((s) => s.kind !== 'module')
    .map((s) => `${s.kind} ${s.name} ${s.line}-${s.endLine}`);

describe('a function stored in a variable', () => {
  it('is called an arrow only when it is one', () => {
    expect(shapes('const a = () => {};\nconst b = function () {};')).toEqual(['arrow a 1-1', 'function b 2-2']);
  });
});
