import { describe, expect, it } from 'vitest';
import { useMove } from './attack';
import { getUnit, parseMap } from './grid';
import { KO_XP, LEVEL_XP, levelOf, levelProgress, MAX_LEVEL } from './xp';
import type { Side, Unit } from './types';

const u = (id: string, x: number, side: Side, hp = 3, xp = 0): Unit => ({
  id, species: 'test', side, pos: { x, y: 0 }, hp, maxHp: 3, movement: 3, xp,
});

describe('levels', () => {
  it('computes level and progress from XP, capped at level 3', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(14)).toBe(1);
    expect(levelOf(15)).toBe(2);
    expect(levelOf(39)).toBe(2);
    expect(levelOf(40)).toBe(MAX_LEVEL);
    expect(levelOf(999)).toBe(MAX_LEVEL);
    expect(levelProgress(LEVEL_XP[2]! + (LEVEL_XP[3]! - LEVEL_XP[2]!) / 2)).toBe(0.5);
    expect(levelProgress(999)).toBe(1);
  });
});

describe('XP from moves', () => {
  it('earns 1 XP per damage dealt to an opponent', () => {
    const s = parseMap(['....'], [u('me', 0, 'player'), u('e', 1, 'wild')]);
    const r = useMove(s, 'me', 'fury-attack', { x: 1, y: 0 });
    expect(r.xpGained).toBe(2);
    expect(getUnit(r.state, 'me').xp).toBe(2);
  });

  it('adds a bonus for a knockout', () => {
    const s = parseMap(['....'], [u('me', 0, 'player', 3, 4), u('e', 1, 'wild', 1)]);
    const r = useMove(s, 'me', 'tackle', { x: 1, y: 0 });
    expect(r.xpGained).toBe(1 + KO_XP);
    expect(getUnit(r.state, 'me').xp).toBe(4 + 1 + KO_XP);
  });

  it('earns nothing for hitting allies', () => {
    const s = parseMap(['....'], [u('me', 0, 'player'), u('ally', 1, 'player')]);
    expect(useMove(s, 'me', 'fury-attack', { x: 1, y: 0 }).xpGained).toBe(0);
  });
});
