import { describe, expect, it } from 'vitest';
import { useMove } from './attack';
import { computeDamage } from './damage';
import { getUnit, parseMap } from './grid';
import { typeMultiplier } from './types-chart';
import type { Side, Unit } from './types';

describe('typeMultiplier', () => {
  it('handles single and dual types', () => {
    expect(typeMultiplier('fire', ['grass'])).toBe(2);
    expect(typeMultiplier('fire', ['water'])).toBe(0.5);
    expect(typeMultiplier('water', ['rock', 'ground'])).toBe(4);
    expect(typeMultiplier('fire', ['rock', 'ground'])).toBe(0.5);
    expect(typeMultiplier('grass', ['grass', 'poison'])).toBe(0.25);
  });

  it('immunity wins over everything', () => {
    expect(typeMultiplier('ground', ['normal', 'flying'])).toBe(0);
    expect(typeMultiplier('normal', ['ghost'])).toBe(0);
  });
});

describe('computeDamage', () => {
  const fireSpecial = { type: 'fire', category: 'special' } as const;

  it('adds 1 per super-effective step and removes 1 per resisted step', () => {
    expect(computeDamage(1, fireSpecial, 'bulbasaur')).toMatchObject({ effectiveness: 'super' });
    expect(computeDamage(1, { type: 'water', category: 'special' }, 'geodude')).toMatchObject({ amount: 3, effectiveness: 'super' });
    expect(computeDamage(2, fireSpecial, 'squirtle')).toMatchObject({ amount: 1, effectiveness: 'resisted' });
  });

  it('returns 0 for immunities', () => {
    expect(computeDamage(2, { type: 'ground', category: 'physical' }, 'spearow')).toEqual({
      amount: 0, multiplier: 0, effectiveness: 'immune', reducedBy: null,
    });
  });

  it('armor softens physical hits only', () => {
    expect(computeDamage(2, { type: 'normal', category: 'physical' }, 'geodude')).toMatchObject({ amount: 0, reducedBy: 'armor' });
    expect(computeDamage(2, { type: 'grass', category: 'special' }, 'geodude')).toMatchObject({ amount: 4, reducedBy: null });
  });

  it('barrier softens special hits only', () => {
    // Bulbasaur (grass/poison, barrier): Ember is super effective (+1) but the barrier takes 1 off.
    expect(computeDamage(1, fireSpecial, 'bulbasaur')).toMatchObject({ amount: 1, reducedBy: 'barrier' });
    expect(computeDamage(1, { type: 'flying', category: 'physical' }, 'bulbasaur')).toMatchObject({ amount: 2, reducedBy: null });
  });

  it('never goes below 0', () => {
    expect(computeDamage(1, { type: 'grass', category: 'physical' }, 'bulbasaur').amount).toBe(0);
  });
});

describe('moves use type matchups', () => {
  const unit = (id: string, species: string, x: number, side: Side): Unit => ({
    id, species, side, pos: { x, y: 0 }, hp: 3, maxHp: 3, movement: 3,
  });

  it('Water Gun knocks out a Geodude in one hit', () => {
    const s = parseMap(['.....'], [unit('sq', 'squirtle', 0, 'player'), unit('geo', 'geodude', 2, 'wild')]);
    const { state, events } = useMove(s, 'sq', 'water-gun', { x: 2, y: 0 });
    expect(getUnit(state, 'geo').hp).toBe(0);
    expect(events[0]).toMatchObject({ kind: 'damage', amount: 3, effectiveness: 'super' });
  });

  it('Magnitude does not touch a flying Spearow but still pushes it', () => {
    const s = parseMap(['....'], [unit('geo', 'geodude', 1, 'wild'), unit('sp', 'spearow', 2, 'wild')]);
    const { state } = useMove(s, 'geo', 'magnitude', { x: 2, y: 0 });
    expect(getUnit(state, 'sp')).toMatchObject({ hp: 3, pos: { x: 3, y: 0 } });
  });
});
