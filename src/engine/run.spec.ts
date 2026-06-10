import { describe, expect, it } from 'vitest';
import { generateMission } from './mapgen';
import {
  applyBattle,
  availableNodes,
  BOSS_FLOORS,
  createRun,
  enterNode,
  findNode,
  FLOORS,
  generateRunMap,
  jumpToFloor,
  LEGENDARY_FLOOR,
  MAP_COLUMNS,
  missionOptions,
  nodeDifficulty,
  recruit,
  type RunState,
} from './run';
import { regionOf } from './regions';
import { RECRUITABLE_SPECIES, speciesOf } from './species';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 97 + 3);

describe('generateRunMap', () => {
  it('is reproducible', () => {
    expect(generateRunMap(5)).toEqual(generateRunMap(5));
  });

  it.each(SEEDS)('seed %i: a connected branching route ending on the legendary', (seed) => {
    const map = generateRunMap(seed);
    expect(map.floors).toHaveLength(FLOORS);
    const all = map.floors.flat();
    const byId = new Map(all.map((n) => [n.id, n]));

    for (const n of all) {
      expect(n.col).toBeGreaterThanOrEqual(0);
      expect(n.col).toBeLessThan(MAP_COLUMNS);
      if (n.floor < FLOORS - 1) expect(n.next.length).toBeGreaterThan(0);
      for (const id of n.next) expect(byId.get(id)?.floor).toBe(n.floor + 1);
    }
    // Every node can be reached from the first floor.
    const reached = new Set(map.floors[0]!.map((n) => n.id));
    for (const floor of map.floors) for (const n of floor) if (reached.has(n.id)) n.next.forEach((id) => reached.add(id));
    expect(reached.size).toBe(all.length);

    // Bosses and legendary gather every path; regular floors offer choices.
    for (const [f, index] of Object.entries(BOSS_FLOORS)) {
      const species = regionOf('kanto').bosses[index]!;
      expect(map.floors[Number(f)]).toHaveLength(1);
      expect(map.floors[Number(f)]![0]).toMatchObject({ kind: 'boss', boss: species });
      expect(speciesOf(species).tier).toBe('boss');
    }
    expect(map.floors[LEGENDARY_FLOOR]).toHaveLength(1);
    expect(map.floors[LEGENDARY_FLOOR]![0]).toMatchObject({ kind: 'legendary' });
    expect(map.floors[0]!.length).toBeGreaterThanOrEqual(2);
    expect(map.floors[0]!.every((n) => n.kind === 'battle')).toBe(true);
    for (const n of all) if (n.kind === 'elite') expect(n.floor).toBeGreaterThanOrEqual(2);
  });
});

describe('run flow', () => {
  const run = createRun(7);

  it('starts on the first floor with a 4-Pokémon PC', () => {
    expect(availableNodes(run)).toEqual(run.map.floors[0]);
    expect(run.pc).toHaveLength(4);
  });

  it('only lets the player move along the map edges', () => {
    const first = run.map.floors[0]![0]!;
    const moved = enterNode(run, first.id);
    expect(availableNodes(moved).map((n) => n.id)).toEqual(first.next);
    const elsewhere = run.map.floors[2]![0]!;
    expect(() => enterNode(moved, elsewhere.id)).toThrow();
  });

  it('makes battles harder floor after floor', () => {
    const floors = run.map.floors.map((f) => f[0]!);
    for (let i = 1; i < floors.length; i++) expect(nodeDifficulty(floors[i]!)).toBeGreaterThanOrEqual(floors[i - 1]!.floor);
    const easy = generateMission(1, undefined, missionOptions(run, floors[0]!));
    const hard = generateMission(1, undefined, { ...missionOptions(run, floors[9]!), difficulty: 9 });
    const threat = (s: typeof easy) => (s.reinforcements ?? []).length + s.units.filter((u) => u.side === 'wild').length;
    expect(threat(hard)).toBeGreaterThan(threat(easy));
  });

  it('boss fights field the boss and are won by knocking it out', () => {
    const bossNode = run.map.floors[4]![0]!;
    const mission = generateMission(bossNode.seed, undefined, missionOptions(run, bossNode));
    expect(mission.bossId).toBe('boss');
    expect(mission.units.find((u) => u.id === 'boss')?.species).toBe(bossNode.boss);
    expect(mission.maxTurns).toBeUndefined();
  });

  it('pays out, keeps XP and trust, and offers recruits after a win', () => {
    const node = findNode(run, run.map.floors[4]![0]!.id);
    const mission = generateMission(node.seed, run.pc.slice(0, 3), missionOptions(run, node));
    const final = {
      ...mission,
      trust: 3,
      units: mission.units.map((u) => (u.side === 'player' ? { ...u, xp: 12 } : { ...u, hp: 0 })),
    };
    const { run: after, money, offers } = applyBattle(run, node, final, true);
    expect(money).toBeGreaterThan(0);
    expect(after.money).toBe(run.money + money);
    expect(after.trust).toBe(3);
    expect(after.pc.find((p) => p.species === run.pc[0]!.species)?.xp).toBe(12);
    // Boss reward: up to 3 partners not yet in the PC.
    const pool = RECRUITABLE_SPECIES.filter((sp) => !run.pc.some((p) => p.species === sp));
    expect(offers).toHaveLength(Math.min(3, pool.length));
    expect(offers.every((s) => !run.pc.some((p) => p.species === s))).toBe(true);
    expect(recruit(after, offers[0]!).pc).toHaveLength(run.pc.length + 1);
  });

  it('a defeat or running out of trust ends the run; the legendary wins it', () => {
    const node = run.map.floors[0]![0]!;
    const mission = generateMission(node.seed);
    expect(applyBattle(run, node, mission, false).run.status).toBe('lost');
    expect(applyBattle(run, node, { ...mission, trust: 0 }, true).run.status).toBe('lost');
    const legendary = run.map.floors[LEGENDARY_FLOOR]![0]!;
    expect(applyBattle(run, legendary, mission, true).run.status).toBe('won');
  });

  it('debug jump puts the next floor within reach', () => {
    for (const f of [0, 3, 4, 8, 10]) {
      const jumped: RunState = jumpToFloor(run, f);
      expect(availableNodes(jumped).every((n) => n.floor === f)).toBe(true);
      expect(availableNodes(jumped).length).toBeGreaterThan(0);
    }
  });
});
