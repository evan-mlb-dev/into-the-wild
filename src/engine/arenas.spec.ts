import { describe, expect, it } from 'vitest';
import { generateMission } from './mapgen';

describe('themed boss arenas', () => {
  it("Golem waits in a cave with only Geodude around", () => {
    for (let seed = 0; seed < 40; seed++) {
      const s = generateMission(seed, undefined, { boss: 'golem', difficulty: 4 });
      expect(s.arena).toBe('cave');
      expect(s.tiles.some((t) => t.terrain === 'water' || t.terrain === 'grass')).toBe(false);
      // A small hamlet only: 2 to 3 building HP.
      const hp = (s.structures ?? []).reduce((t, b) => t + b.maxHp, 0);
      expect(hp).toBeGreaterThanOrEqual(2);
      expect(hp).toBeLessThanOrEqual(3);
      const escorts = [...s.units.filter((u) => u.side === 'wild' && u.id !== 'boss').map((u) => u.species), ...(s.reinforcements ?? []).map((r) => r.species)];
      expect(escorts.length).toBeGreaterThan(0);
      // At most one Geodude when the fight opens: they shell the village hard.
      expect(s.units.filter((u) => u.species === 'geodude' || u.species === 'graveler').length).toBeLessThanOrEqual(1);
      expect(escorts.every((e) => e === 'geodude' || e === 'graveler')).toBe(true);
    }
  });

  it('Gyarados rules a pond with Magikarp', () => {
    for (let seed = 0; seed < 40; seed++) {
      const s = generateMission(seed, undefined, { boss: 'gyarados', difficulty: 8 });
      expect(s.arena).toBe('pond');
      expect(s.tiles.filter((t) => t.terrain === 'water').length).toBeGreaterThanOrEqual(8);
      for (const r of s.reinforcements ?? []) expect(r.species).toBe('magikarp');
    }
  });

  it('regular battles have no arena', () => {
    expect(generateMission(3).arena).toBeUndefined();
  });
});
