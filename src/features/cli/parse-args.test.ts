import { describe, expect, it } from 'vitest';
import { parseCommand } from './parse-args.js';

describe('parseCommand', () => {
  it('parses analyze with repeated globs and an output file', () => {
    expect(parseCommand(['analyze', 'src', '-o', 'g.json', '--include', 'a/**', '--include', 'b/**', '--exclude', 'c'])).toEqual({
      kind: 'analyze',
      dir: 'src',
      output: 'g.json',
      include: ['a/**', 'b/**'],
      exclude: ['c'],
      includeTests: false,
    });
  });

  it('parses --include-tests for analyze and serve', () => {
    expect(parseCommand(['analyze', 'src', '--include-tests'])).toMatchObject({ kind: 'analyze', includeTests: true });
    expect(parseCommand(['serve', 'src', '--include-tests'])).toMatchObject({ kind: 'serve', includeTests: true });
  });

  it('parses serve with its defaults', () => {
    expect(parseCommand(['serve', 'proj'])).toEqual({
      kind: 'serve',
      dir: 'proj',
      port: 4173,
      host: '127.0.0.1',
      webRoot: undefined,
      include: [],
      exclude: [],
      includeTests: false,
    });
  });

  it('parses serve options', () => {
    expect(parseCommand(['serve', 'p', '--port', '0', '--host', '::1', '--web-root', 'w'])).toMatchObject({
      kind: 'serve',
      port: 0,
      host: '::1',
      webRoot: 'w',
    });
  });

  it('recognises help and version', () => {
    expect(parseCommand(['--help'])).toEqual({ kind: 'help' });
    expect(parseCommand(['-h'])).toEqual({ kind: 'help' });
    expect(parseCommand(['analyze', '--help'])).toEqual({ kind: 'help' });
    expect(parseCommand(['--version'])).toEqual({ kind: 'version' });
  });

  it.each([
    [[], 'Missing command.'],
    [['bogus'], 'Unknown command: bogus'],
    [['analyze'], 'analyze needs a directory.'],
    [['serve'], 'serve needs a directory.'],
    [['analyze', 'a', 'b'], 'Unexpected argument: b'],
    [['serve', 'a', '--port', 'abc'], 'Invalid port: abc'],
    [['serve', 'a', '--port', '70000'], 'Invalid port: 70000'],
    [['serve', 'a', '--port=-1'], 'Invalid port: -1'],
  ])('rejects %j', (argv, message) => {
    expect(parseCommand(argv)).toEqual({ kind: 'usage-error', message });
  });

  it('turns an unknown option into a usage error', () => {
    const result = parseCommand(['analyze', 'a', '--nope']);
    expect(result.kind).toBe('usage-error');
  });
});
