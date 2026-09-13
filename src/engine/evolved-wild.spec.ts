import { describe, expect, it } from 'vitest';
import { useMove } from './attack';
import { getUnit, parseMap } from './grid';
import { generateMission } from './mapgen';
import { speciesOf, WILD_EVOLUTIONS } from './species';
import type { GameState } from './types';

const cast = (s: GameState) => [...s.units.filter((u) => u.side === 'wild').map((u) => u.species), ...(s.reinforcements ?? []).map((r) => r.species)];
const evolved = (species: string) => Object.values(WILD_EVOLUTIONS).includes(species);

describe('evolved wild Pokémon', () => {
  it('are tougher, hit harder and cost more threat than their base form', () => {
    for (const [base, evo] of Object.entries(WILD_EVOLUTIONS)) {
      expect(speciesOf(evo).hp).toBe(speciesOf(base).hp + 2);
      expect(speciesOf(evo).threat).toBe(speciesOf(base).threat + 3);
    }
    const s = parseMap(['...'], [
      { id: 'm', species: 'magneton', side: 'wild', pos: { x: 0, y: 0 }, hp: 4, maxHp: 4, movement: 3 },
      { id: 'b', species: 'machop', side: 'player', pos: { x: 1, y: 0 }, hp: 5, maxHp: 5, movement: 3 },
    ]);
    // Thunder Shock: 1 + 1 (evolved).
    expect(getUnit(useMove(s, 'm', 'thunder-shock', { x: 1, y: 0 }).state, 'b').hp).toBe(5 - 2);
  });

  it('show up from the first battles, more and more along the route, and alphas are gone', () => {
    const shareAt = (d: number) => {
      const ms = Array.from({ length: 30 }, (_, i) => generateMission(i, undefined, { difficulty: d }));
      return ms.flatMap(cast).filter(evolved).length / ms.flatMap(cast).length;
    };
    expect(shareAt(0)).toBeGreaterThan(0.05);
    expect(shareAt(8)).toBeGreaterThan(shareAt(0) + 0.2);
    const late = Array.from({ length: 30 }, (_, i) => generateMission(i, undefined, { difficulty: 8 }));
    expect(late.some((s) => s.units.some((u) => u.alpha) || (s.reinforcements ?? []).some((r) => r.alpha))).toBe(false);
  });

  it('late battles field fewer Pokémon than they would without evolutions', () => {
    const late = Array.from({ length: 30 }, (_, i) => generateMission(i, undefined, { difficulty: 8 }));
    const perBattle = late.flatMap(cast).length / late.length;
    expect(perBattle).toBeLessThan(12);
  });
});
