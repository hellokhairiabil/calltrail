import { describe, expect, it } from 'vitest';
import { isApiPath, parseTarget } from './request-target.js';

describe('parseTarget', () => {
  it('splits path and query without normalising dots', () => {
    const t = parseTarget('/api/source?id=a%23b');
    expect(t?.rawPath).toBe('/api/source');
    expect(t?.query.get('id')).toBe('a#b');
    expect(parseTarget('/../x')?.rawPath).toBe('/../x');
  });

  it('rejects targets that are not origin-form', () => {
    expect(parseTarget(undefined)).toBeNull();
    expect(parseTarget('http://evil.com/')).toBeNull();
    expect(parseTarget('*')).toBeNull();
  });
});

describe('isApiPath', () => {
  it('matches /api and everything below it only', () => {
    expect(isApiPath('/api')).toBe(true);
    expect(isApiPath('/api/graph')).toBe(true);
    expect(isApiPath('/apiary')).toBe(false);
    expect(isApiPath('/')).toBe(false);
  });
});
