import { describe, expect, it } from 'vitest';
import { isAllowedHost } from './host-guard.js';

describe('isAllowedHost', () => {
  it('accepts the loopback names with the bound port', () => {
    expect(isAllowedHost('localhost:4173', 4173)).toBe(true);
    expect(isAllowedHost('127.0.0.1:4173', 4173)).toBe(true);
    expect(isAllowedHost('[::1]:4173', 4173)).toBe(true);
    expect(isAllowedHost('LocalHost:4173', 4173)).toBe(true);
  });

  it.each([undefined, '', 'localhost', 'localhost:80', 'evil.com:4173', 'localhost:4173.evil.com', '127.0.0.1:4173 ', 'localhost:4173,evil.com', '0.0.0.0:4173'])(
    'refuses %s',
    (header) => {
      expect(isAllowedHost(header, 4173)).toBe(false);
    },
  );
});
