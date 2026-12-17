import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';

const scratch = mkdtempSync(path.join(tmpdir(), 'calltrail-hard-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function project(name: string, files: Record<string, string>): string {
  const dir = path.join(scratch, name);
  mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(path.join(dir, file), text);
  return dir;
}

describe('files outside the analysed folder', () => {
  it('stay out of the graph when a symlink points at them', () => {
    const outside = project('outside', { 'secret.js': 'function leakedSecret() {}\n' });
    const dir = project('inside', { 'main.js': 'function main() {}\n' });
    symlinkSync(path.join(outside, 'secret.js'), path.join(dir, 'linked.js'));
    symlinkSync(outside, path.join(dir, 'linked-dir'));

    const names = analyze(dir).symbols.map((s) => s.name);
    expect(names).toEqual(['main']);
  });
});

describe('symbol ids', () => {
  it('stay unique when the same name repeats on one line', () => {
    const dir = project('dupes', { 'd.js': 'function a() {} function a() {} function a() {}\n' });
    const symbols = analyze(dir).symbols.filter((s) => s.name === 'a');
    expect(symbols).toHaveLength(3);
    expect(new Set(symbols.map((s) => s.id)).size).toBe(3);
  });
});
