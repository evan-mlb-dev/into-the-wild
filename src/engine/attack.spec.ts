import { describe, expect, it } from 'vitest';
import { applyEffects, lineDirection, resolveMove, useMove, validTargets } from './attack';
import { getUnit, parseMap } from './grid';
import { moveUnit, reachableTiles } from './movement';
import { startTurn } from './turn';
import type { Side, Unit } from './types';

const u = (id: string, x: number, y: number, side: Side = 'wild', hp = 3): Unit => ({
  id, species: 'test', side, pos: { x, y }, hp, maxHp: 3, movement: 3,
});
const me = (x: number, y: number) => u('me', x, y, 'player');

describe('lineDirection', () => {
  it('finds the direction of aligned tiles only', () => {
    expect(lineDirection({ x: 2, y: 2 }, { x: 2, y: 0 })).toBe('up');
    expect(lineDirection({ x: 2, y: 2 }, { x: 4, y: 2 })).toBe('right');
    expect(lineDirection({ x: 2, y: 2 }, { x: 3, y: 3 })).toBeUndefined();
  });
});

describe('melee', () => {
  it('targets the 4 adjacent tiles', () => {
    const s = parseMap(['...', '...', '...'], [me(1, 1)]);
    expect(validTargets(s, 'me', 'tackle')).toHaveLength(4);
  });

  it('damages and pushes the target away', () => {
    const s = parseMap(['....'], [me(0, 0), u('e', 1, 0)]);
    const { state, events } = useMove(s, 'me', 'tackle', { x: 1, y: 0 });
    expect(getUnit(state, 'e')).toMatchObject({ hp: 2, pos: { x: 2, y: 0 } });
    expect(events.map((e) => e.kind)).toEqual(['damage', 'push']);
  });

  it('Fury Attack deals 2 without pushing', () => {
    const s = parseMap(['....'], [me(0, 0), u('e', 1, 0)]);
    const { state } = useMove(s, 'me', 'fury-attack', { x: 1, y: 0 });
    expect(getUnit(state, 'e')).toMatchObject({ hp: 1, pos: { x: 1, y: 0 } });
  });
});

describe('projectile', () => {
  it('hits the first unit in the line, not the clicked tile', () => {
    const s = parseMap(['.....'], [me(0, 0), u('a', 2, 0), u('b', 3, 0)]);
    const effects = resolveMove(s, 'me', 'ember', { x: 4, y: 0 });
    expect(effects).toEqual([
      { kind: 'damage', at: { x: 2, y: 0 }, amount: 1, source: { type: 'fire', category: 'special' } },
      { kind: 'push', at: { x: 2, y: 0 }, dir: 'right' },
    ]);
  });

  it('bumps the target into the unit behind it', () => {
    const s = parseMap(['....'], [me(0, 0), u('a', 2, 0), u('b', 3, 0)]);
    const { state, events } = useMove(s, 'me', 'water-gun', { x: 2, y: 0 });
    expect(getUnit(state, 'a').hp).toBe(1); // 1 damage + 1 bump
    expect(getUnit(state, 'b').hp).toBe(2); // bump
    expect(events[1]).toMatchObject({ kind: 'bump', unitId: 'a', other: { unitId: 'b' } });
  });

  it('stops at obstacles', () => {
    const s = parseMap(['..#.'], [me(0, 0), u('a', 3, 0)]);
    const { state } = useMove(s, 'me', 'ember', { x: 3, y: 0 });
    expect(getUnit(state, 'a').hp).toBe(3);
  });
});

describe('pull', () => {
  it('pulls the first target toward the user', () => {
    const s = parseMap(['.....'], [me(0, 0), u('a', 3, 0)]);
    const { state } = useMove(s, 'me', 'vine-whip', { x: 4, y: 0 });
    expect(getUnit(state, 'a')).toMatchObject({ hp: 2, pos: { x: 2, y: 0 } });
  });
});

describe('artillery', () => {
  it('cannot target adjacent tiles', () => {
    const s = parseMap(['.....'], [me(0, 0)]);
    expect(validTargets(s, 'me', 'rock-throw')).toEqual([{ x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }]);
  });

  it('damages the center and pushes neighbors outward', () => {
    const s = parseMap(['.....', '.....', '.....'], [me(0, 1), u('c', 3, 1), u('n', 3, 0), u('w', 2, 1)]);
    const { state } = useMove(s, 'me', 'rock-throw', { x: 3, y: 1 });
    expect(getUnit(state, 'c')).toMatchObject({ hp: 1, pos: { x: 3, y: 1 } });
    expect(getUnit(state, 'n')).toMatchObject({ hp: 2, pos: { x: 3, y: 0 } }); // bumped on the edge
    expect(getUnit(state, 'w')).toMatchObject({ hp: 3, pos: { x: 1, y: 1 } });
  });
});

describe('around', () => {
  it('damages and pushes all adjacent units outward', () => {
    const s = parseMap(['.....', '.....', '.....'], [me(2, 1), u('l', 1, 1), u('r', 3, 1, 'player')]);
    const { state } = useMove(s, 'me', 'magnitude', { x: 1, y: 1 });
    expect(getUnit(state, 'l')).toMatchObject({ hp: 2, pos: { x: 0, y: 1 } });
    expect(getUnit(state, 'r')).toMatchObject({ hp: 2, pos: { x: 4, y: 1 } }); // friendly fire
  });
});

describe('effects', () => {
  it('ignore empty tiles', () => {
    const s = parseMap(['...'], [me(0, 0)]);
    expect(applyEffects(s, [{ kind: 'damage', at: { x: 2, y: 0 }, amount: 1 }]).events).toEqual([]);
  });
});

describe('turn flow', () => {
  it('acting ends the unit turn until the next one starts', () => {
    const s = parseMap(['....'], [me(0, 0), u('e', 1, 0)]);
    const { state } = useMove(s, 'me', 'tackle', { x: 1, y: 0 });
    expect(() => useMove(state, 'me', 'tackle', { x: 1, y: 0 })).toThrow();
    expect(reachableTiles(state, 'me')).toEqual([]);
    const next = startTurn(state, 'player');
    expect(reachableTiles(next, 'me').length).toBeGreaterThan(0);
  });

  it('a unit moves once per turn but can still act', () => {
    const s = parseMap(['....'], [me(0, 0), u('e', 3, 0)]);
    const moved = moveUnit(s, 'me', { x: 2, y: 0 });
    expect(reachableTiles(moved, 'me')).toEqual([]);
    expect(() => useMove(moved, 'me', 'tackle', { x: 3, y: 0 })).not.toThrow();
  });
});
