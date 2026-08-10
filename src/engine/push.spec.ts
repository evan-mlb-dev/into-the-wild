import { describe, expect, it } from 'vitest';
import { getUnit, parseMap } from './grid';
import { push } from './push';
import type { Unit } from './types';

const u = (id: string, x: number, y: number): Unit => ({
  id, species: 'test', side: 'wild', pos: { x, y }, hp: 3, maxHp: 3, movement: 2,
});

describe('push', () => {
  it('moves the unit one tile into open ground', () => {
    const { state, outcome } = push(parseMap(['...'], [u('a', 0, 0)]), 'a', 'right');
    expect(outcome.kind).toBe('moved');
    expect(getUnit(state, 'a').pos).toEqual({ x: 1, y: 0 });
    expect(getUnit(state, 'a').hp).toBe(3);
  });

  it('stays put without damage against the map edge, bumps against rocks', () => {
    const edge = push(parseMap(['...'], [u('a', 0, 0)]), 'a', 'left');
    expect(edge.outcome.kind).toBe('blocked-by-edge');
    expect(getUnit(edge.state, 'a')).toMatchObject({ pos: { x: 0, y: 0 }, hp: 3 });

    const rock = push(parseMap(['.#'], [u('a', 0, 0)]), 'a', 'right');
    expect(rock.outcome.kind).toBe('blocked-by-terrain');
    expect(getUnit(rock.state, 'a').hp).toBe(2);
  });

  it('damages both units on a collision', () => {
    const { state, outcome } = push(parseMap(['..'], [u('a', 0, 0), u('b', 1, 0)]), 'a', 'right');
    expect(outcome).toEqual({ kind: 'blocked-by-unit', otherId: 'b' });
    expect(getUnit(state, 'a').hp).toBe(2);
    expect(getUnit(state, 'b').hp).toBe(2);
  });

  it('can push a unit into water (it lands there)', () => {
    const { state, outcome } = push(parseMap(['.~'], [u('a', 0, 0)]), 'a', 'right');
    expect(outcome.kind).toBe('moved');
    expect(getUnit(state, 'a').pos).toEqual({ x: 1, y: 0 });
  });
});
