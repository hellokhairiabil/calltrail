import { describe, expect, it } from 'vitest';
import { decodeHash, encodeHash } from './hash-codec.js';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALPHABET = ['a', 'Z', '0', '#', ',', '@', '%', ' ', '/', '.', '<', '>', '-', '_', '$', 'é', '日', '😀', '"', "'", '&', '=', '?', '+', '\\'];

describe('hash codec', () => {
  it('encodes an empty trail as no hash', () => {
    expect(encodeHash([])).toBe('');
    expect(decodeHash('')).toEqual([]);
    expect(decodeHash('#')).toEqual([]);
  });

  it('writes ids separated by commas, each encoded', () => {
    expect(encodeHash(['src/a.js#main', 'b.js#x@3'])).toBe('#src%2Fa.js%23main,b.js%23x%403');
  });

  it('decodes with or without the leading hash', () => {
    expect(decodeHash('#a%23b,c')).toEqual(['a#b', 'c']);
    expect(decodeHash('a%23b,c')).toEqual(['a#b', 'c']);
  });

  it('skips empty and malformed pieces', () => {
    expect(decodeHash('#a,,%E0%A4%A,b%')).toEqual(['a']);
    expect(decodeHash('#a,%zz,b')).toEqual(['a', 'b']);
  });

  for (const seed of [7, 8, 9, 1234, 777777]) {
    it(`round-trips random ids (seed ${seed})`, () => {
      const random = rng(seed);
      for (let round = 0; round < 300; round += 1) {
        const count = 1 + Math.floor(random() * 5);
        const ids: string[] = [];
        for (let i = 0; i < count; i += 1) {
          const length = 1 + Math.floor(random() * 12);
          let id = '';
          for (let c = 0; c < length; c += 1) id += ALPHABET[Math.floor(random() * ALPHABET.length)];
          ids.push(id);
        }
        const hash = encodeHash(ids);
        expect(decodeHash(hash), `seed ${seed} round ${round} ids ${JSON.stringify(ids)}`).toEqual(ids);
        expect(hash.slice(1).split(',').length, `seed ${seed} round ${round}`).toBe(ids.length);
      }
    });
  }
});
