import { describe, expect, it } from 'vitest';
import { parseMap } from './grid';
import { canMoveTo, moveUnit, reachableTiles } from './movement';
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

  it('cannot cross rocks, water or other units', () => {
    const s = parseMap(['.#.', '.~.', '...'], [u('a', 0, 0, 2), u('b', 0, 1)]);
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
