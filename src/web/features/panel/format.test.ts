import { describe, expect, it } from 'vitest';
import { countLabel, kindBadge, kindName, linesLabel, usesLabel } from './format.js';

describe('format', () => {
  it('pluralises counts', () => {
    expect(countLabel(1, 'call')).toBe('1 call');
    expect(countLabel(0, 'call')).toBe('0 calls');
    expect(countLabel(12, 'caller')).toBe('12 callers');
  });

  it('counts uses by what they are, and calls a mix uses', () => {
    expect(usesLabel(1, ['call'])).toBe('1 call');
    expect(usesLabel(3, ['call', 'new'])).toBe('3 calls');
    expect(usesLabel(2, ['render'])).toBe('2 renders');
    expect(usesLabel(2, ['callback'])).toBe('2 references');
    expect(usesLabel(3, ['call', 'render'])).toBe('3 uses');
    expect(usesLabel(4, ['new', 'callback'])).toBe('4 uses');
    expect(usesLabel(2, ['render', 'callback'])).toBe('2 uses');
  });

  it('describes call lines briefly', () => {
    expect(linesLabel([])).toBe('');
    expect(linesLabel([4])).toBe('line 4');
    expect(linesLabel([4, 9])).toBe('lines 4, 9');
    expect(linesLabel([1, 2, 3, 4, 5])).toBe('lines 1, 2, 3 and 2 more');
  });

  it('names kinds for eyes and for screen readers', () => {
    expect(kindBadge('constructor')).toBe('new');
    expect(kindName('arrow')).toBe('arrow function');
  });
});
