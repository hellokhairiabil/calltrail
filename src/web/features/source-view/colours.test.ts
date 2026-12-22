import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TokenType } from './tokens.js';

const css = readFileSync(new URL('../../static/styles.css', import.meta.url), 'utf8');
const [light = '', dark = ''] = css.split('@media (prefers-color-scheme: dark)');

const colourOf = (theme: string, name: string): string => new RegExp(`--${name}: (#[\\da-f]{6});`).exec(theme)?.[1] ?? '';

/** Relative luminance and contrast as WCAG 2 defines them. */
function luminance(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5]
    .map((at) => parseInt(colour.slice(at, at + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(a: string, b: string): number {
  const [darker = 0, lighter = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (lighter + 0.05) / (darker + 0.05);
}

const coloured: Exclude<TokenType, 'plain'>[] = ['comment', 'string', 'template', 'number', 'keyword', 'regex', 'tag'];

describe('the colour of a token', () => {
  it.each(coloured)('is set for %s and can be read on the background of the code in both themes', (type) => {
    expect(css).toContain(`.tok-${type} { color: var(--tok-${type});`);
    for (const theme of [light, dark]) expect(contrast(colourOf(theme, `tok-${type}`), colourOf(theme, 'sheet-2'))).toBeGreaterThanOrEqual(4.5);
  });
});
