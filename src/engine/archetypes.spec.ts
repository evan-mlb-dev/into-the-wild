import { describe, expect, it } from 'vitest';
import { ARCHETYPES } from './archetypes';
import { getUnit, parseMap } from './grid';
import { useMove } from './attack';
import { movesOf, SPECIES_MOVES } from './moves';
import { advanceSpawns } from './spawns';
import { SPECIES, speciesOf } from './species';
import type { GameState, Unit } from './types';

describe('every species follows its archetype budget', () => {
  it.each(Object.keys(SPECIES))('%s', (id) => {
    const def = speciesOf(id);
    const a = ARCHETYPES[def.archetype];
    expect(Math.abs(def.hp - a.hp)).toBeLessThanOrEqual(1);
    expect(Math.abs(def.movement - a.movement)).toBeLessThanOrEqual(1);
    const moves = movesOf(id);
    expect(moves.length).toBeGreaterThanOrEqual(2);
    expect(moves.length).toBeLessThanOrEqual(3);
    // Signature move = first move, in one of the archetype's patterns.
    expect(a.signature).toContain(moves[0]!.pattern);
    for (const m of moves) expect(m.damage).toBeLessThanOrEqual(a.maxDamage);
    expect(SPECIES_MOVES[id]).toBeDefined();
  });

  const SQUAD = ['machop', 'squirtle', 'bulbasaur'];

  it('the player squad covers three different archetypes', () => {
    expect(new Set(SQUAD.map((s) => speciesOf(s).archetype)).size).toBe(3);
  });

  it('each squad member stays in its lane: every move uses its own archetype patterns', () => {
    for (const s of SQUAD) {
      const allowed = ARCHETYPES[speciesOf(s).archetype].signature;
      for (const m of movesOf(s)) expect(allowed).toContain(m.pattern);
    }
  });

  it('threat grows with HP and defenses', () => {
    expect(speciesOf('rattata').threat).toBe(ARCHETYPES.brawler.threat - 1);
    expect(speciesOf('geodude').threat).toBe(ARCHETYPES.artillery.threat + 1 + 1);
  });
});

describe('alpha variants', () => {
  const base = (alpha: boolean): GameState => ({
    ...parseMap(['....']),
    units: [
      { id: 'w', species: 'rattata', side: 'wild', pos: { x: 0, y: 0 }, hp: 2, maxHp: 2, movement: 3, ...(alpha ? { alpha: true } : {}) },
      { id: 'p', species: 'test', side: 'player', pos: { x: 1, y: 0 }, hp: 5, maxHp: 5, movement: 3 } as Unit,
    ],
  });

  it('deal 1 more damage with every damaging move', () => {
    expect(getUnit(useMove(base(false), 'w', 'hyper-fang', { x: 1, y: 0 }).state, 'p').hp).toBe(3);
    expect(getUnit(useMove(base(true), 'w', 'hyper-fang', { x: 1, y: 0 }).state, 'p').hp).toBe(2);
  });

  it('emerge with 1 more HP', () => {
    const s: GameState = {
      ...parseMap(['....']),
      units: [],
      spawns: [{ id: 'sp', species: 'rattata', pos: { x: 0, y: 0 }, turnsLeft: 1, alpha: true }],
    };
    const { state, results } = advanceSpawns(s);
    const unit = getUnit(state, results[0]!.kind === 'emerged' ? results[0]!.unitId : '');
    expect(unit).toMatchObject({ alpha: true, hp: speciesOf('rattata').hp + 1, maxHp: speciesOf('rattata').hp + 1 });
  });
});
