import { describe, expect, it } from 'vitest';
import { analyze } from './analyze.js';
import { fixture, resolved, unresolved } from './test-helpers.js';

describe('functions assigned to properties', () => {
  const graph = analyze(fixture('assigned'));
  const byName = new Map(graph.symbols.map((s) => [s.name, s]));

  it('become symbols named after the property path', () => {
    expect([...byName.keys()].sort()).toEqual([
      'app.later',
      'app.run',
      'app.set',
      'exports.start',
      'helper',
      'module.exports.stop',
    ]);
    expect(byName.get('app.set')?.kind).toBe('function');
    expect(byName.get('app.later')?.kind).toBe('arrow');
  });

  it('cover the whole assignment statement', () => {
    const set = byName.get('app.set');
    expect([set?.line, set?.endLine]).toEqual([7, 9]);
  });

  it('are found by calls through the property, named or anonymous', () => {
    expect(resolved(graph, 'app.js#app.set')).toEqual(['call:app.js#helper']);
    expect(resolved(graph, 'app.js#app.run')).toEqual(['call:app.js#app.set']);
    expect(resolved(graph, 'app.js#app.later')).toEqual(['call:app.js#app.set']);
    expect(resolved(graph, 'app.js#exports.start')).toEqual(['call:app.js#app.run']);
    expect(resolved(graph, 'app.js#module.exports.stop')).toEqual(['call:app.js#helper']);
  });
});

describe('a property assigned more than once', () => {
  const graph = analyze(fixture('ambiguous'));

  it('is not resolved, because which assignment runs depends on the path taken', () => {
    expect(resolved(graph, 'app.js#user')).toEqual(['call:app.js#app.once']);
    expect(unresolved(graph, 'app.js#user')).toEqual(['app.f']);
  });

  it('keeps both assignments as symbols with their own ids', () => {
    const ids = graph.symbols.filter((s) => s.name === 'app.f').map((s) => s.id);
    expect(new Set(ids).size).toBe(2);
  });
});
