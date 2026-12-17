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

  it('also accepts the host the server is bound to, with the bound port only', () => {
    expect(isAllowedHost('192.168.1.5:4173', 4173, '192.168.1.5')).toBe(true);
    expect(isAllowedHost('MyHost:4173', 4173, 'myhost')).toBe(true);
    expect(isAllowedHost('[fe80::1]:4173', 4173, 'fe80::1')).toBe(true);
    expect(isAllowedHost('192.168.1.5', 4173, '192.168.1.5')).toBe(false);
    expect(isAllowedHost('192.168.1.5:80', 4173, '192.168.1.5')).toBe(false);
    expect(isAllowedHost('192.168.1.5.:4173', 4173, '192.168.1.5')).toBe(false);
    expect(isAllowedHost('192.168.1.5:4173,evil.com', 4173, '192.168.1.5')).toBe(false);
    expect(isAllowedHost('evil.com:4173', 4173, '192.168.1.5')).toBe(false);
  });

  it('does not treat a wildcard bind address as an allowed Host', () => {
    expect(isAllowedHost('0.0.0.0:4173', 4173, '0.0.0.0')).toBe(false);
    expect(isAllowedHost('[::]:4173', 4173, '::')).toBe(false);
    expect(isAllowedHost(':4173', 4173, '')).toBe(false);
  });
});
