import { describe, expect, it } from 'vitest';
import { useMove } from './attack';
import { getUnit, parseMap } from './grid';
import { generateMission } from './mapgen';
import { regionOf } from './regions';
import { continueToRegion, createRun, missionOptions } from './run';
import { nextRegion } from './regions';
import { endOfTurnStatuses } from './statuses';
import { WILD_EVOLUTIONS } from './species';
import type { GameState, Side, Unit } from './types';

const u = (id: string, species: string, x: number, side: Side, extra: Partial<Unit> = {}): Unit => ({
  id, species, side, pos: { x, y: 0 }, hp: 5, maxHp: 5, movement: 3, ...extra,
});
const cast = (s: GameState) => [...s.units.filter((x) => x.side === 'wild' && x.id !== 'boss').map((x) => x.species), ...(s.reinforcements ?? []).map((r) => r.species)];

describe('Johto', () => {
  it('fields only Johto wild Pokémon (or their evolved forms)', () => {
    const allowed = new Set([...regionOf('johto').wild, ...regionOf('johto').wild.map((s) => WILD_EVOLUTIONS[s]!)]);
    for (let seed = 0; seed < 20; seed++) for (const sp of cast(generateMission(seed, undefined, { region: 'johto', difficulty: 6 }))) expect(allowed.has(sp)).toBe(true);
  });

  it('starts harder than Kanto', () => {
    const run = createRun(4, 'johto');
    const node = run.map.floors[0]![0]!;
    expect(missionOptions(run, node).difficulty).toBe(6);
    expect(run.map.floors.flat().some((n) => n.boss === 'ho-oh')).toBe(true);
  });

  it('Ampharos guards the coast with Mareep, Tyranitar Mt. Silver with Larvitar', () => {
    const coast = generateMission(3, undefined, { boss: 'ampharos', region: 'johto', difficulty: 10 });
    expect(coast.arena).toBe('coast');
    expect(coast.tiles.filter((t) => t.terrain === 'water').length).toBeGreaterThanOrEqual(8);
    expect(cast(coast).every((s) => s === 'mareep' || s === 'flaaffy')).toBe(true);
    const peak = generateMission(3, undefined, { boss: 'tyranitar', region: 'johto', difficulty: 14 });
    expect(peak.arena).toBe('peak');
    expect(cast(peak).every((s) => s === 'larvitar' || s === 'pupitar')).toBe(true);
  });

  it('String Shot pins a target down from afar', () => {
    const s = parseMap(['.....'], [u('s', 'spinarak', 0, 'wild'), u('m', 'machop', 3, 'player')]);
    expect(getUnit(useMove(s, 's', 'string-shot', { x: 3, y: 0 }).state, 'm').status?.rooted).toBe(1);
  });

  it('Houndour hunts in packs', () => {
    const lone = parseMap(['...', '...'], [u('h', 'houndour', 0, 'wild'), u('m', 'machop', 1, 'player')]);
    const pack = parseMap(['...', '...'], [u('h', 'houndour', 0, 'wild'), u('m', 'machop', 1, 'player'), { ...u('k', 'houndour', 1, 'wild'), pos: { x: 1, y: 1 } }]);
    const hit = (s: GameState) => 5 - getUnit(useMove(s, 'h', 'bite', { x: 1, y: 0 }).state, 'm').hp;
    expect(hit(pack)).toBe(hit(lone) + 1);
  });

  it("Slugma's lava leaves embers that burn whoever ends a turn there", () => {
    const s = parseMap(['......'], [u('s', 'slugma', 0, 'wild'), u('m', 'machop', 3, 'player')]);
    const after = useMove(s, 's', 'ember-lob', { x: 3, y: 0 }).state;
    expect(after.embers).toEqual([{ pos: { x: 3, y: 0 }, turns: 2 }]);
    expect(getUnit(endOfTurnStatuses(after, 'player').state, 'm').status?.burn).toBe(1);
  });

  it('beating Kanto opens Johto: the run carries on with the same team', () => {
    expect(nextRegion('kanto')).toBe('johto');
    expect(nextRegion('johto')).toBeUndefined();
    const kanto = { ...createRun(9), status: 'won' as const, money: 321, trust: 2, pc: [{ species: 'machamp', xp: 70 }] };
    const johto = continueToRegion(kanto, 'johto');
    expect(johto).toMatchObject({ region: 'johto', status: 'active', money: 321, trust: johto.maxTrust, currentId: null, pc: kanto.pc });
    expect(johto.map.floors.flat().some((n) => n.boss === 'ho-oh')).toBe(true);
  });

  it('a run started in Johto gives the starters a level', () => {
    expect(createRun(2, 'johto').pc.every((p) => p.xp === 15)).toBe(true);
    expect(createRun(2).pc.every((p) => p.xp === 0)).toBe(true);
  });
});
