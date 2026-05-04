import { describe, expect, it } from 'vitest';
import { inBounds, isSolid, parseMap, step, tileAt, unitAt } from './grid';
import type { Unit } from './types';

const u = (id: string, x: number, y: number, hp = 3): Unit => ({
  id, species: 'test', side: 'player', pos: { x, y }, hp, maxHp: 3, movement: 3,
});

describe('grid', () => {
  it('parses an ASCII map row-major', () => {
    const s = parseMap(['.#', '~B']);
    expect(s.width).toBe(2);
    expect(s.height).toBe(2);
    expect(tileAt(s, { x: 1, y: 0 })?.terrain).toBe('rock');
    expect(tileAt(s, { x: 0, y: 1 })?.terrain).toBe('water');
    expect(tileAt(s, { x: 1, y: 1 })?.terrain).toBe('building');
  });

  it('rejects ragged rows and unknown symbols', () => {
    expect(() => parseMap(['..', '.'])).toThrow();
    expect(() => parseMap(['.?'])).toThrow();
  });

  it('steps in each direction', () => {
    expect(step({ x: 1, y: 1 }, 'up')).toEqual({ x: 1, y: 0 });
    expect(step({ x: 1, y: 1 }, 'right')).toEqual({ x: 2, y: 1 });
  });

  it('treats the map edge, rocks and buildings as solid', () => {
    const s = parseMap(['.#B']);
    expect(inBounds(s, { x: -1, y: 0 })).toBe(false);
    expect(isSolid(s, { x: -1, y: 0 })).toBe(true);
    expect(isSolid(s, { x: 0, y: 0 })).toBe(false);
    expect(isSolid(s, { x: 1, y: 0 })).toBe(true);
    expect(isSolid(s, { x: 2, y: 0 })).toBe(true);
  });

  it('ignores KO units when looking up a tile', () => {
    const s = parseMap(['..'], [u('a', 0, 0, 0), u('b', 1, 0)]);
    expect(unitAt(s, { x: 0, y: 0 })).toBeUndefined();
    expect(unitAt(s, { x: 1, y: 0 })?.id).toBe('b');
  });
});
