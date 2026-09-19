import { describe, expect, it } from 'vitest';
import { generateMission } from './mapgen';
import {
  applyBattle,
  chooseStarters,
  recruitPool,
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
import { speciesOf } from './species';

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

  it('starts on the first floor with a 6-Pokémon PC covering four archetypes', () => {
    expect(availableNodes(run)).toEqual(run.map.floors[0]);
    expect(run.pc.map((p) => p.species)).toEqual(['machop', 'charmander', 'squirtle', 'bulbasaur', 'pikachu', 'cubone']);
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
    // Every building still stands: a clean win gives 1 trust back.
    expect(after.trust).toBe(4);
    expect(after.pc.find((p) => p.species === run.pc[0]!.species)?.xp).toBe(12);
    const ruined = { ...final, structures: final.structures!.map((b, i) => (i === 0 ? { ...b, hp: 0 } : b)) };
    expect(applyBattle(run, node, ruined, true).run.trust).toBe(3);
    // Boss reward: a single partner not yet in the PC.
    expect(offers).toHaveLength(1);
    expect(offers.every((s) => !run.pc.some((p) => p.species === s))).toBe(true);
    expect(recruit(after, offers[0]!).pc).toHaveLength(run.pc.length + 1);
  });

  it('knocked-out Pokémon are gone for good', () => {
    const node = run.map.floors[0]![0]!;
    const mission = generateMission(node.seed, run.pc.slice(0, 3));
    const lost = mission.units.find((u) => u.side === 'player')!;
    const final = { ...mission, units: mission.units.map((u) => (u.id === lost.id ? { ...u, hp: 0 } : u.side === 'wild' ? { ...u, hp: 0 } : u)) };
    const result = applyBattle(run, node, final, true);
    expect(result.fainted).toEqual([lost.species]);
    expect(result.run.pc.some((p) => p.species === lost.species)).toBe(false);
    expect(result.run.pc).toHaveLength(run.pc.length - 1);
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

describe('starters and recruits', () => {
  it('the first squad is the whole team; the others stay behind', () => {
    const run = createRun(5);
    const started = chooseStarters(run, ['machop', 'squirtle', 'cubone']);
    expect(started.pc.map((p) => p.species)).toEqual(['machop', 'squirtle', 'cubone']);
    // Only once per run.
    expect(chooseStarters(started, ['machop'])).toBe(started);
    // Those left behind can be met again.
    expect(recruitPool(started)).toContain('bulbasaur');
  });

  it('never offers a species whose line is already in the PC', () => {
    const run = { ...createRun(5), pc: [{ species: 'wartortle', xp: 30 }] };
    expect(recruitPool(run)).not.toContain('squirtle');
    expect(recruit(run, 'squirtle')).toBe(run);
  });
});
