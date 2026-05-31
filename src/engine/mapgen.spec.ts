import { describe, expect, it } from 'vitest';
import { planTurn } from './ai';
import { structureAt, tileAt } from './grid';
import { _internals, generateMission } from './mapgen';
import { speciesOf } from './species';
import type { GameState } from './types';

const { inSpawnZone, villageArea, connected, threatOf, rangeOf, START_THREAT, REINFORCEMENT_THREAT, BUILDING_HP, MAX_TURNS, MAX_ARTILLERY, ALPHA_FROM_TURN } =
  _internals;
const SEEDS = Array.from({ length: 150 }, (_, i) => i * 31 + 7);
const threat = (species: readonly string[]) => species.reduce((t, s) => t + threatOf(s), 0);
const MIN = 2; // cheapest wild species: a budget can be under-spent by less than this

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
      for (const o of buildings) if (o !== b) expect(Math.abs(o.pos.x - b.pos.x) + Math.abs(o.pos.y - b.pos.y)).toBeGreaterThanOrEqual(2);
    }
    const hp = buildings.reduce((t, b) => t + b.maxHp, 0);
    expect(hp).toBeGreaterThanOrEqual(BUILDING_HP.min);
    expect(hp).toBeLessThanOrEqual(BUILDING_HP.max + 1);

    // Forces: full squad, wild Pokémon start in the spawn zone within the threat budget.
    expect(s.units.filter((u) => u.side === 'player')).toHaveLength(3);
    const wild = s.units.filter((u) => u.side === 'wild');
    for (const w of wild) expect(inSpawnZone(w.pos)).toBe(true);
    expect(threat(wild.map((w) => w.species))).toBeGreaterThanOrEqual(START_THREAT.min - MIN + 1);
    expect(threat(wild.map((w) => w.species))).toBeLessThanOrEqual(START_THREAT.max);

    // The opening wave mixes close-range and ranged archetypes.
    if (wild.length >= 2) {
      expect(wild.some((w) => rangeOf(w.species) === 'melee')).toBe(true);
      expect(wild.some((w) => rangeOf(w.species) === 'ranged')).toBe(true);
    }

    // Reinforcements: within budget (alpha included), spread out, all emerge before the last turn.
    const reinf = s.reinforcements ?? [];
    const alphas = reinf.filter((r) => r.alpha);
    const reinfThreat = threat(reinf.map((r) => r.species)) + alphas.length * 2;
    expect(reinfThreat).toBeGreaterThanOrEqual(REINFORCEMENT_THREAT.min - MIN - 2 + 1);
    expect(reinfThreat).toBeLessThanOrEqual(REINFORCEMENT_THREAT.max);
    for (const r of reinf) expect(r.turn + r.delay).toBeLessThanOrEqual(MAX_TURNS - 1);
    for (let t = 0; t < MAX_TURNS; t++) expect(reinf.filter((r) => r.turn === t).length).toBeLessThanOrEqual(2);

    // At most one alpha, and only late; artillery capped over the whole mission.
    expect(alphas.length).toBeLessThanOrEqual(1);
    for (const a of alphas) expect(a.turn).toBeGreaterThanOrEqual(ALPHA_FROM_TURN);
    const artillery = [...wild.map((w) => w.species), ...reinf.map((r) => r.species)].filter((sp) => speciesOf(sp).archetype === 'artillery');
    expect(artillery.length).toBeLessThanOrEqual(MAX_ARTILLERY);

    // The AI can play it.
    expect(() => planTurn(s, 'wild')).not.toThrow();
  });
});
