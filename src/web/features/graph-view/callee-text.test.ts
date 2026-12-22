import { describe, expect, it } from 'vitest';
import { onOneLine } from './callee-text.js';

describe('onOneLine', () => {
  it.each([
    ['db\n    .select()\n    .from', 'db.select().from'],
    ['user\r\n\t?.address\r\n\t?.city', 'user?.address?.city'],
    ['pick(\n  first,\n  second\n).run', 'pick( first, second ).run'],
    ['sql`\n  select 1\n`.execute', 'sql` select 1 `.execute'],
  ])('writes %j as %j', (callee, line) => {
    expect(onOneLine(callee)).toBe(line);
  });

  it.each(['[first, ...rest].map', '(small ? .5 : 1).toFixed'])('keeps the space in %j, where the dot is no member access', (callee) => {
    expect(onOneLine(callee)).toBe(callee);
  });

  it.each([
    ["find('.menu .item')\n  .click", "find('.menu .item').click"],
    ['text.split("  ")\n  .map', 'text.split("  ").map'],
    ['read(`${name}  .css`)\n  .then', 'read(`${name}  .css`).then'],
    ["findAll('.menu .item, .menu .li…", "findAll('.menu .item, .menu .li…"],
  ])('leaves the text in quotes alone in %j', (callee, line) => {
    expect(onOneLine(callee)).toBe(line);
  });
});
