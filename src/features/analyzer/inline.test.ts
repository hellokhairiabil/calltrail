import { describe, expect, it } from 'vitest';
import { analyzeFiles, outcomes } from './test-helpers.js';

const user = (body: string): string[] => outcomes(analyzeFiles({ 'a.js': `function f() {}\nfunction user() { ${body} }` }), 'a.js#user');

describe('a function that is run where it is written', () => {
  it('is not a call to follow, because its body is already on screen', () => {
    expect(user('(() => { f(); })();')).toEqual(['f -> a.js#f']);
    expect(user('(async function () { f(); })();')).toEqual(['f -> a.js#f']);
    expect(user('(function () { f(); }).call(this);')).toEqual(['f -> a.js#f']);
  });

  it('still shows the functions passed to it', () => {
    expect(user('((run) => run())(f);')).toEqual(['f -> a.js#f', 'run -> unresolved']);
  });
});
