import { describe, expect, it } from 'vitest';
import { parseMap } from './grid';
import { canMoveTo, findPath, moveUnit, reachableTiles } from './movement';
import type { Unit } from './types';

const u = (id: string, x: number, y: number, movement = 2): Unit => ({
  id, species: 'test', side: 'player', pos: { x, y }, hp: 3, maxHp: 3, movement,
});

describe('movement', () => {
  it('reaches every open tile within range', () => {
    const s = parseMap(['.....', '.....', '.....'], [u('a', 2, 1, 1)]);
    const tiles = reachableTiles(s, 'a');
    expect(tiles).toHaveLength(4);
  });

  it('cannot cross rocks or other units', () => {
    const s = parseMap(['.#.', '...', '...'], [u('a', 0, 0, 2), u('b', 0, 1)]);
    expect(reachableTiles(s, 'a')).toEqual([]);
  });

  it('wading costs 2 movement', () => {
    const s = parseMap(['.~.'], [u('a', 0, 0, 2)]);
    expect(reachableTiles(s, 'a')).toEqual([{ x: 1, y: 0 }]);
    const far = parseMap(['.~.'], [u('a', 0, 0, 3)]);
    expect(reachableTiles(far, 'a')).toEqual([{ x: 1, y: 0 }, { x: 2, y: 0 }]);
  });

  it('Water and Flying types cross water at normal cost', () => {
    for (const species of ['squirtle', 'spearow']) {
      const s = parseMap(['.~.'], [{ ...u('a', 0, 0, 2), species }]);
      expect(reachableTiles(s, 'a')).toEqual([{ x: 1, y: 0 }, { x: 2, y: 0 }]);
    }
  });

  it('rooted units cannot move', () => {
    const s = parseMap(['...'], [{ ...u('a', 0, 0, 2), status: { rooted: 1 } }]);
    expect(reachableTiles(s, 'a')).toEqual([]);
  });

  it('paths around obstacles within movement budget', () => {
    const s = parseMap(['.#.', '...'], [u('a', 0, 0, 4)]);
    expect(canMoveTo(s, 'a', { x: 2, y: 0 })).toBe(true);
    const short = parseMap(['.#.', '...'], [u('a', 0, 0, 3)]);
    expect(canMoveTo(short, 'a', { x: 2, y: 0 })).toBe(false);
  });

  it('moves immutably and rejects illegal moves', () => {
    const s = parseMap(['...'], [u('a', 0, 0)]);
    const next = moveUnit(s, 'a', { x: 2, y: 0 });
    expect(next.units[0]?.pos).toEqual({ x: 2, y: 0 });
    expect(s.units[0]?.pos).toEqual({ x: 0, y: 0 });
    expect(() => moveUnit(s, 'a', { x: 0, y: 0 })).toThrow();
  });
});

describe('findPath', () => {
  it('returns the step-by-step path around obstacles', () => {
    const s = parseMap(['.#.', '...'], [u('a', 0, 0, 4)]);
    expect(findPath(s, 'a', { x: 2, y: 0 })).toEqual([
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 0 },
    ]);
  });

  it('returns undefined for unreachable tiles', () => {
    const s = parseMap(['.#.', '...'], [u('a', 0, 0, 3)]);
    expect(findPath(s, 'a', { x: 2, y: 0 })).toBeUndefined();
  });
});
