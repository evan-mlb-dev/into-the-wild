import { describe, expect, it } from 'vitest';
import { useMove } from './attack';
import { getUnit, parseMap } from './grid';
import { generateMission } from './mapgen';
import { moveUnit } from './movement';
import { objectiveDone, objectiveStatus } from './objectives';
import { resolveEvent, startEvent } from './events';
import { applyBattle, createRun } from './run';
import { tileAt } from './grid';
import type { GameState, Objective, Side, Unit } from './types';

const u = (id: string, species: string, x: number, y: number, side: Side, extra: Partial<Unit> = {}): Unit => ({
  id, species, side, pos: { x, y }, hp: 3, maxHp: 3, movement: 3, ...extra,
});
const withObjective = (s: GameState, objective: Objective): GameState => ({ ...s, objective, tally: { playerDamage: 0, buildingDamage: 0, wildKOs: 0, blocked: 0 } });

describe('secondary objectives', () => {
  it('every regular battle has one, boss fights none', () => {
    for (let seed = 0; seed < 30; seed++) expect(generateMission(seed, undefined, { recruitable: ['eevee'] }).objective).toBeDefined();
    expect(generateMission(1, undefined, { boss: 'golem' }).objective).toBeUndefined();
  });

  it('"take no damage" fails as soon as the squad is hurt', () => {
    const s = withObjective(parseMap(['...'], [u('m', 'machop', 1, 0, 'player'), u('r', 'rattata', 0, 0, 'wild')]), { kind: 'flawless', reward: { money: 50 } });
    expect(objectiveDone(s)).toBe(true);
    const hit = useMove(s, 'r', 'tackle', { x: 1, y: 0 }).state;
    expect(objectiveStatus(hit)).toBe('failed');
  });

  it('the Pokémon to protect is attacked by the wild side and must survive', () => {
    const s = withObjective(parseMap(['...'], [u('n', 'jigglypuff', 1, 0, 'neutral'), u('r', 'rattata', 0, 0, 'wild', { hp: 9 })]), { kind: 'protect', target: 'n', species: 'jigglypuff', reward: { money: 50, candy: true } });
    const ko = { ...s, units: s.units.map((x) => (x.id === 'n' ? { ...x, hp: 0 } : x)) };
    expect(objectiveStatus(ko)).toBe('failed');
    expect(objectiveDone(s)).toBe(true);
  });

  it('stepping on the cage frees the Pokémon in time', () => {
    const s = withObjective({ ...parseMap(['....'], [u('m', 'machop', 0, 0, 'player')]), turn: 1 }, { kind: 'rescue', pos: { x: 2, y: 0 }, species: 'eevee', byTurn: 3, reward: { money: 20, recruit: true } });
    expect(objectiveStatus(moveUnit(s, 'm', { x: 2, y: 0 }))).toBe('done');
  });

  it('a won battle pays the bonus, the freed Pokémon and the Poké Ball', () => {
    const run = createRun(5);
    const node = run.map.floors[1]![0]!;
    const mission = generateMission(node.seed, run.pc.slice(0, 3));
    const final: GameState = {
      ...mission,
      units: mission.units.map((x) => (x.side === 'wild' ? { ...x, hp: 0 } : x)),
      objective: { kind: 'rescue', pos: { x: 0, y: 0 }, species: 'eevee', byTurn: 3, reward: { money: 30, recruit: true } },
      tally: { playerDamage: 0, buildingDamage: 0, wildKOs: 0, blocked: 0, rescued: true },
      pokeball: { pos: { x: 0, y: 0 }, reward: 'move', picked: true },
    };
    const result = applyBattle(run, node, final, true);
    expect(result.run.pc.some((p) => p.species === 'eevee')).toBe(true);
    expect(result.bonus.length).toBeGreaterThanOrEqual(3);
  });
});

describe('environmental events', () => {
  it('about 30% of regular battles have one', () => {
    const ms = Array.from({ length: 200 }, (_, i) => generateMission(i * 3 + 1));
    const share = ms.filter((m) => m.event).length / ms.length;
    expect(share).toBeGreaterThan(0.18);
    expect(share).toBeLessThan(0.42);
  });

  it('the rising tide floods the marked column, then marks the next one', () => {
    const base = parseMap(['....', '....'], [u('m', 'charmander', 0, 1, 'player')]);
    const s = { ...base, event: startEvent(base, 'tide', 1) };
    expect(s.event.marked).toHaveLength(2);
    const after = resolveEvent(s).state;
    expect(tileAt(after, { x: 0, y: 0 })?.terrain).toBe('water');
    expect(getUnit(after, 'm').hp).toBe(2); // Fire is weak to Water: splash
    expect(after.event?.marked.every((p) => p.x === 1)).toBe(true);
  });

  it('lightning spares Ground types and hits the others', () => {
    const base = parseMap(['...'], [u('g', 'geodude', 0, 0, 'wild'), u('m', 'machop', 2, 0, 'player')]);
    const s: GameState = { ...base, event: { kind: 'storm', seed: 1, marked: [{ x: 0, y: 0 }, { x: 2, y: 0 }] } };
    const after = resolveEvent(s).state;
    expect(getUnit(after, 'g').hp).toBe(3);
    expect(getUnit(after, 'm').hp).toBe(1);
  });

  it('gusts blow everyone the same way', () => {
    const base = parseMap(['....'], [u('a', 'machop', 0, 0, 'player'), u('b', 'rattata', 1, 0, 'wild')]);
    const after = resolveEvent({ ...base, event: { kind: 'wind', seed: 1, marked: [], dir: 'right' } }).state;
    expect([getUnit(after, 'a').pos.x, getUnit(after, 'b').pos.x]).toEqual([1, 2]);
  });
});

describe('Poké Ball drops', () => {
  it('are rare and lie out of the way', () => {
    const ms = Array.from({ length: 300 }, (_, i) => generateMission(i * 7 + 2, undefined, { recruitable: ['eevee'] }));
    const balls = ms.filter((m) => m.pokeball);
    expect(balls.length / ms.length).toBeLessThan(0.12);
    expect(balls.length).toBeGreaterThan(0);
    for (const m of balls) expect(m.pokeball!.pos.x === 0 || m.pokeball!.pos.x === 7 || m.pokeball!.pos.y === 2).toBe(true);
  });
});
