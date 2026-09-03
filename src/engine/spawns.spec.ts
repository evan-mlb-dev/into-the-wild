import { describe, expect, it } from 'vitest';
import { planTurn } from './ai';
import { getUnit, parseMap } from './grid';
import { advanceSpawns, announceSpawns, BLOCK_DAMAGE, hurryReinforcements, missionOutcome, nextTurn } from './spawns';
import type { GameState, Side, Unit } from './types';

const u = (id: string, x: number, y: number, side: Side, hp = 3): Unit => ({
  id, species: 'test', side, pos: { x, y }, hp, maxHp: 3, movement: 3,
});

const base = (units: Unit[] = [u('p', 0, 2, 'player')]): GameState => ({
  ...parseMap(['....', '....', '....'], units),
  turn: 0,
});

describe('announceSpawns', () => {
  it('announces the reinforcements scheduled for the turn that just ended', () => {
    const s: GameState = {
      ...base(),
      reinforcements: [
        { turn: 0, species: 'spearow', delay: 2 },
        { turn: 1, species: 'geodude', delay: 1 },
      ],
      spawnZone: [{ x: 3, y: 0 }],
    };
    const { state, announced } = announceSpawns(s);
    expect(announced).toEqual([{ id: 'spawn-1', species: 'spearow', pos: { x: 3, y: 0 }, turnsLeft: 2 }]);
    expect(state.spawns).toHaveLength(1);
  });

  it('only uses free, dry tiles of the spawn zone', () => {
    const s: GameState = {
      ...parseMap(['.~H.'], [u('p', 3, 0, 'player')]),
      turn: 0,
      reinforcements: [{ turn: 0, species: 'spearow', delay: 1 }],
    };
    expect(announceSpawns(s).announced[0]?.pos).toEqual({ x: 0, y: 0 });
  });

  it('is deterministic', () => {
    const s: GameState = { ...base(), reinforcements: [{ turn: 0, species: 'spearow', delay: 1 }] };
    expect(announceSpawns(s).announced).toEqual(announceSpawns(s).announced);
  });
});

describe('advanceSpawns', () => {
  const announced = (turnsLeft: number, units?: Unit[]): GameState => ({
    ...base(units),
    spawns: [{ id: 'spawn-1', species: 'spearow', pos: { x: 3, y: 0 }, turnsLeft }],
  });

  it('counts down without emerging early', () => {
    const { state, results } = advanceSpawns(announced(2));
    expect(results).toEqual([]);
    expect(state.spawns?.[0]?.turnsLeft).toBe(1);
  });

  it('emerges a wild unit with its species stats', () => {
    const { state, results } = advanceSpawns(announced(1));
    expect(results[0]).toMatchObject({ kind: 'emerged', unitId: 'wild-1' });
    expect(getUnit(state, 'wild-1')).toMatchObject({ species: 'spearow', side: 'wild', hp: 2, maxHp: 2, movement: 4, pos: { x: 3, y: 0 } });
    expect(state.spawns).toEqual([]);
  });

  it('is blocked by a unit standing on the tile, which takes damage', () => {
    const { state, results } = advanceSpawns(announced(1, [u('p', 3, 0, 'player')]));
    expect(results[0]).toMatchObject({ kind: 'blocked', blockerId: 'p', hp: 3 - BLOCK_DAMAGE });
    expect(state.units.filter((x) => x.side === 'wild')).toHaveLength(0);
    expect(getUnit(state, 'p').hp).toBe(3 - BLOCK_DAMAGE);
  });
});

describe('AI and spawns', () => {
  it('wild units never park on a spawn tile', () => {
    const s: GameState = {
      ...parseMap(['.....'], [u('w', 0, 0, 'wild'), u('p', 4, 0, 'player')]),
      spawns: [{ id: 'spawn-1', species: 'spearow', pos: { x: 3, y: 0 }, turnsLeft: 1 }],
    };
    const { state } = planTurn(s, 'wild');
    expect(getUnit(state, 'w').pos).not.toEqual({ x: 3, y: 0 });
  });
});

describe('missionOutcome', () => {
  it('wins once the last turn is survived', () => {
    const s = { ...base([u('p', 0, 0, 'player'), u('w', 1, 0, 'wild')]), maxTurns: 3 };
    expect(missionOutcome({ ...s, turn: 2 }, true)).toBeNull();
    expect(missionOutcome({ ...s, turn: 3 })).toBeNull(); // still playing the last turn
    expect(missionOutcome({ ...s, turn: 3 }, true)).toBe('victory');
  });

  it('does not win early while reinforcements are still coming', () => {
    const s: GameState = { ...base(), maxTurns: 5, reinforcements: [{ turn: 2, species: 'spearow', delay: 1 }] };
    expect(missionOutcome(s)).toBeNull();
    expect(missionOutcome({ ...s, turn: 3 })).toBe('victory');
  });

  it('loses when trust runs out', () => {
    expect(missionOutcome({ ...base(), trust: 0, maxTrust: 7 })).toBe('defeat');
  });

  it('counts turns', () => {
    expect(nextTurn(base()).turn).toBe(1);
  });
});

describe('hurryReinforcements', () => {
  it('leaves the schedule alone while wild Pokémon are on the board', () => {
    const s: GameState = { ...base([u('p', 0, 2, 'player'), u('w', 3, 0, 'wild')]), spawns: [{ id: 'sp', species: 'rattata', pos: { x: 3, y: 1 }, turnsLeft: 2 }] };
    expect(hurryReinforcements(s)).toBe(s);
  });

  it('makes announced spawns emerge now when the board is empty', () => {
    const s: GameState = { ...base(), spawns: [{ id: 'sp', species: 'rattata', pos: { x: 3, y: 0 }, turnsLeft: 2 }] };
    const { results } = advanceSpawns(hurryReinforcements(s));
    expect(results[0]?.kind).toBe('emerged');
  });

  it('pulls the next scheduled group forward when nothing is announced', () => {
    const s: GameState = {
      ...base(),
      turn: 1,
      spawnZone: [{ x: 3, y: 0 }, { x: 2, y: 0 }],
      reinforcements: [
        { turn: 3, species: 'spearow', delay: 1 },
        { turn: 4, species: 'rattata', delay: 1 },
      ],
    };
    const hurried = hurryReinforcements(s);
    expect(hurried.reinforcements).toEqual([{ turn: 4, species: 'rattata', delay: 1 }]);
    const { state, results } = advanceSpawns(hurried);
    expect(results.map((r) => r.kind)).toEqual(['emerged']);
    expect(state.units.some((x) => x.species === 'spearow')).toBe(true);
  });
});
