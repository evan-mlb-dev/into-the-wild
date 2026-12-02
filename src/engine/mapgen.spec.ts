import { describe, expect, it } from 'vitest';
import { planTurn } from './ai';
import { structureAt, tileAt } from './grid';
import { _internals, generateMission } from './mapgen';
import { speciesOf, WILD_EVOLUTIONS } from './species';
import type { GameState } from './types';

const { inSpawnZone, villageArea, connected, threatOf, rangeOf, START_THREAT, REINFORCEMENT_THREAT, BUILDING_HP, MAX_TURNS, MAX_ARTILLERY } =
  _internals;
const SEEDS = Array.from({ length: 150 }, (_, i) => i * 31 + 7);
const threat = (species: readonly string[]) => species.reduce((t, s) => t + threatOf(s), 0);

describe('generateMission', () => {
  it('is reproducible for a given seed and varies across seeds', () => {
    expect(generateMission(42)).toEqual(generateMission(42));
    expect(generateMission(42)).not.toEqual(generateMission(43));
  });

  it.each(SEEDS)('seed %i is coherent and balanced', (seed) => {
    const s: GameState = generateMission(seed);

    // Layout: walkable area connected, units on free dry tiles, no overlaps.
    expect(connected(s)).toBe(true);
    const occupied = s.units.map((u) => `${u.pos.x},${u.pos.y}`);
    expect(new Set(occupied).size).toBe(occupied.length);
    for (const u of s.units) {
      expect(tileAt(s, u.pos)?.terrain).not.toBe('water');
      expect(structureAt(s, u.pos)).toBeUndefined();
    }

    // Village: inside its area, spaced out, building HP within budget.
    const buildings = s.structures ?? [];
    for (const b of buildings) {
      expect(villageArea(b.pos)).toBe(true);
      expect(inSpawnZone(b.pos)).toBe(false);
      // Never diagonal neighbors (side by side is allowed).
      for (const o of buildings) if (o !== b) expect(Math.abs(o.pos.x - b.pos.x) === 1 && Math.abs(o.pos.y - b.pos.y) === 1).toBe(false);
    }
    const hp = buildings.reduce((t, b) => t + b.maxHp, 0);
    expect(hp).toBeGreaterThanOrEqual(BUILDING_HP.min);
    expect(hp).toBeLessThanOrEqual(BUILDING_HP.max + 1);

    // Forces: full squad, wild Pokémon start in the spawn zone within the threat budget.
    expect(s.units.filter((u) => u.side === 'player')).toHaveLength(3);
    const wild = s.units.filter((u) => u.side === 'wild');
    for (const w of wild) expect(inSpawnZone(w.pos)).toBe(true);
    // A budget is under-spent by less than the cheapest species of the mission's pool.
    const cast = new Set([...wild, ...(s.reinforcements ?? [])].map((x) => x.species));
    const MIN = Math.min(...[...cast].map((sp) => threat([sp])));
    expect(threat(wild.map((w) => w.species))).toBeGreaterThanOrEqual(START_THREAT.min - MIN + 1);

    // A readable cast: 4 lines at most (a species and its evolved form count once), mixing roles.
    const base = (sp: string) => Object.entries(WILD_EVOLUTIONS).find(([, e]) => e === sp)?.[0] ?? sp;
    expect(new Set([...cast].map(base)).size).toBeLessThanOrEqual(4);
    expect([...cast].some((sp) => ['brawler', 'skirmisher'].includes(speciesOf(sp).archetype))).toBe(true);
    // The pack leader of a "leader" objective is promoted to its evolved form on top of the budget.
    const budgeted = wild.map((w) => (s.objective?.kind === 'leader' && w.id === s.objective.target ? base(w.species) : w.species));
    expect(threat(budgeted)).toBeLessThanOrEqual(START_THREAT.max);

    // The opening wave mixes close-range with ranged or utility archetypes.
    if (wild.length >= 2) {
      expect(wild.some((w) => rangeOf(w.species) === 'melee')).toBe(true);
      expect(wild.some((w) => rangeOf(w.species) !== 'melee')).toBe(true);
    }

    // Reinforcements: within budget, spread out, all emerge before the last turn.
    const reinf = s.reinforcements ?? [];
    const reinfThreat = threat(reinf.map((r) => r.species));
    expect(reinfThreat).toBeGreaterThanOrEqual(REINFORCEMENT_THREAT.min - MIN + 1);
    expect(reinfThreat).toBeLessThanOrEqual(REINFORCEMENT_THREAT.max);
    for (const r of reinf) expect(r.turn + r.delay).toBeLessThanOrEqual(MAX_TURNS - 1);
    for (let t = 0; t < MAX_TURNS; t++) expect(reinf.filter((r) => r.turn === t).length).toBeLessThanOrEqual(2);

    // No alphas any more (evolved wild Pokémon replace them); artillery capped over the whole mission.
    expect(reinf.some((r) => r.alpha)).toBe(false);
    const artillery = [...wild.map((w) => w.species), ...reinf.map((r) => r.species)].filter((sp) => speciesOf(sp).archetype === 'artillery');
    expect(artillery.length).toBeLessThanOrEqual(MAX_ARTILLERY);

    // The AI can play it.
    expect(() => planTurn(s, 'wild')).not.toThrow();
  });
});

describe('village layout', () => {
  it.each(SEEDS)('seed %i: no diagonal houses, no dead-end tiles, mountains on the edges', (seed) => {
    const s = generateMission(seed);
    expect(_internals.noDeadEnds(s)).toBe(true);
    const b = s.structures ?? [];
    for (const x of b) for (const y of b) if (x !== y) expect(Math.abs(x.pos.x - y.pos.x) === 1 && Math.abs(x.pos.y - y.pos.y) === 1).toBe(false);
    s.tiles.forEach((t, i) => {
      if (t.terrain !== 'rock') return;
      const x = i % s.width;
      const y = Math.floor(i / s.width);
      expect(x <= 1 || y <= 1 || x >= s.width - 2 || y >= s.height - 2).toBe(true);
    });
  });

  it('villages are grouped and mountains appear on most maps', () => {
    let grouped = 0;
    let withMountains = 0;
    for (const seed of SEEDS) {
      const s = generateMission(seed);
      const b = s.structures ?? [];
      if (b.some((x) => b.some((y) => x !== y && Math.abs(x.pos.x - y.pos.x) + Math.abs(x.pos.y - y.pos.y) === 1))) grouped++;
      if (s.tiles.some((t) => t.terrain === 'rock')) withMountains++;
    }
    expect(grouped / SEEDS.length).toBeGreaterThan(0.5);
    expect(withMountains / SEEDS.length).toBeGreaterThan(0.8);
  });
});
