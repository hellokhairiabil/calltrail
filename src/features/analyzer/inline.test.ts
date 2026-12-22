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

describe('a function that is run through call or apply', () => {
  it('is the function in front of it', () => {
    expect(user('f.call(null, 1); f.apply(null, [1]);')).toEqual(['f.apply -> a.js#f', 'f.call -> a.js#f']);
  });

  it('is outside when it belongs to a built-in, and unknown when a parameter holds it', () => {
    expect(outcomes(analyzeFiles({ 'a.js': 'function user(cb) { [].slice.call([1]); cb.call(null); }' }), 'a.js#user')).toEqual(['[].slice.call -> external', 'cb.call -> unresolved']);
  });
});

describe('a function used as a template tag', () => {
  it('is called with the template', () => {
    expect(user('f`a ${1}`;')).toEqual(['f -> a.js#f']);
  });
});
