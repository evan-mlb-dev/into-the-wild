import { describe, expect, it } from 'vitest';
import { dealDamage, isKO } from './damage';
import { getUnit, parseMap } from './grid';
import type { Unit } from './types';

const u: Unit = { id: 'a', species: 'test', side: 'player', pos: { x: 0, y: 0 }, hp: 3, maxHp: 3, movement: 2 };

describe('dealDamage', () => {
  it('removes HP immutably', () => {
    const s = parseMap(['.'], [u]);
    const next = dealDamage(s, 'a', 2);
    expect(getUnit(next, 'a').hp).toBe(1);
    expect(getUnit(s, 'a').hp).toBe(3);
  });

  it('clamps at 0 and marks the unit KO', () => {
    const next = dealDamage(parseMap(['.'], [u]), 'a', 5);
    expect(getUnit(next, 'a').hp).toBe(0);
    expect(isKO(next, 'a')).toBe(true);
  });
});
