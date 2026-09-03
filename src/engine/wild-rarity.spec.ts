import { describe, expect, it } from 'vitest';
import { planTurn } from './ai';
import { getUnit, parseMap } from './grid';
import { generateMission } from './mapgen';
import { useMove } from './attack';
import type { GameState, Side, Unit } from './types';

const u = (id: string, species: string, x: number, y: number, side: Side, hp = 3): Unit => ({
  id, species, side, pos: { x, y }, hp, maxHp: hp, movement: 0,
});

describe('rare wild Pokémon', () => {
  it('Voltorb is rare and never more than one per mission', () => {
    let missions = 0;
    let withVoltorb = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const s = generateMission(seed, undefined, { difficulty: 4 });
      const count = [...s.units.filter((x) => x.side === 'wild').map((x) => x.species), ...(s.reinforcements ?? []).map((r) => r.species)].filter(
        (sp) => sp === 'voltorb' || sp === 'electrode',
      ).length;
      expect(count).toBeLessThanOrEqual(1);
      missions++;
      if (count) withVoltorb++;
    }
    expect(withVoltorb / missions).toBeLessThan(0.35);
    expect(withVoltorb).toBeGreaterThan(0);
  });

  it('Magnemite can show up', () => {
    const found = Array.from({ length: 100 }, (_, i) => generateMission(i + 1, undefined, { difficulty: 4 })).some((s) =>
      [...s.units.map((x) => x.species), ...(s.reinforcements ?? []).map((r) => r.species)].includes('magnemite'),
    );
    expect(found).toBe(true);
  });
});

describe('Self-Destruct', () => {
  it('blasts every neighbor and knocks Voltorb out', () => {
    const s = parseMap(['.....', '.....', '.....'], [u('v', 'voltorb', 2, 1, 'wild', 2), u('a', 'rattata', 1, 1, 'player', 5), u('b', 'rattata', 3, 1, 'player', 5)]);
    const { state } = useMove(s, 'v', 'self-destruct', { x: 1, y: 1 });
    expect(getUnit(state, 'v').hp).toBe(0);
    expect(getUnit(state, 'a')).toMatchObject({ hp: 2, pos: { x: 0, y: 1 } });
    expect(getUnit(state, 'b')).toMatchObject({ hp: 2, pos: { x: 4, y: 1 } });
  });

  it('the AI only explodes for a real payoff', () => {
    const lone: GameState = parseMap(['.....'], [u('v', 'voltorb', 1, 0, 'wild', 2), u('a', 'rattata', 2, 0, 'player', 5)]);
    expect(planTurn(lone, 'wild').state.intents?.[0]?.moveId).not.toBe('self-destruct');
    const crowd: GameState = parseMap(['.....', '.....', '.....'], [u('v', 'voltorb', 2, 1, 'wild', 2), u('a', 'rattata', 1, 1, 'player', 3), u('b', 'rattata', 3, 1, 'player', 3), u('c', 'rattata', 2, 0, 'player', 3)]);
    expect(planTurn(crowd, 'wild').state.intents?.[0]?.moveId).toBe('self-destruct');
  });
});
