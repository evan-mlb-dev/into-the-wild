import { describe, expect, it } from 'vitest';
import { ARCHETYPES } from './archetypes';
import { getUnit, parseMap } from './grid';
import { useMove } from './attack';
import { movesOf, SPECIES_MOVES } from './moves';
import { advanceSpawns } from './spawns';
import { EVOLUTIONS, isFinalForm, PARTNER_SPECIES, PLAYABLE_SPECIES, RECRUITABLE_SPECIES, SPECIES, speciesOf, WILD_SPECIES } from './species';
import type { GameState, Unit } from './types';

describe('every species follows its archetype budget', () => {
  it.each(Object.keys(SPECIES).filter((id) => !SPECIES[id]!.tier))('%s', (id) => {
    const def = speciesOf(id);
    const a = ARCHETYPES[def.archetype];
    // Ascended Prodigies (Eevee's evolutions) are meant to blow past their budget.
    if (!def.ascended) {
      // Evolved wild forms get +2 HP on top of their base form's adjustment.
      expect(Math.abs(def.hp - a.hp - (def.evolvedWild ? 2 : 0))).toBeLessThanOrEqual(1);
      expect(Math.abs(def.movement - a.movement)).toBeLessThanOrEqual(1);
    }
    const moves = movesOf(id);
    expect(moves.length).toBeGreaterThanOrEqual(2);
    expect(moves.length).toBeLessThanOrEqual(3);
    // Signature move = first move, in one of the archetype's patterns.
    expect(a.signature).toContain(moves[0]!.pattern);
    // Fully evolved partners may hit 1 harder.
    for (const m of moves) expect(m.damage).toBeLessThanOrEqual(a.maxDamage + (def.ascended ? 2 : isFinalForm(id) ? 1 : 0));
    expect(SPECIES_MOVES[id]).toBeDefined();
  });

  const SQUAD = ['machop', 'squirtle', 'bulbasaur'];

  it('the player squad covers three different archetypes', () => {
    expect(new Set(SQUAD.map((s) => speciesOf(s).archetype)).size).toBe(3);
  });

  it('every playable Pokémon stays in its lane: all its moves use its archetype patterns', () => {
    for (const s of PARTNER_SPECIES) {
      const allowed = ARCHETYPES[speciesOf(s).archetype].signature;
      for (const m of movesOf(s)) expect(allowed).toContain(m.pattern);
    }
  });

  it('Eevee starts very weak and ascends far above its archetype when it evolves', () => {
    expect(speciesOf('eevee').hp).toBe(ARCHETYPES.prodigy.hp);
    for (const e of EVOLUTIONS.eevee!) {
      expect(speciesOf(e).ascended).toBe(true);
      expect(speciesOf(e).hp).toBeGreaterThanOrEqual(ARCHETYPES.prodigy.hp * 2);
    }
  });

  it('threat grows with HP and defenses', () => {
    expect(speciesOf('rattata').threat).toBe(ARCHETYPES.brawler.threat - 1);
    expect(speciesOf('geodude').threat).toBe(ARCHETYPES.artillery.threat + 1 + 1);
  });
});

describe('rosters', () => {
  it('playable and wild Pokémon never overlap', () => {
    for (const s of PLAYABLE_SPECIES) expect(WILD_SPECIES as readonly string[]).not.toContain(s);
    expect(RECRUITABLE_SPECIES.every((s) => (PLAYABLE_SPECIES as readonly string[]).includes(s))).toBe(true);
  });

  it('bosses and legendaries are never playable', () => {
    for (const s of PLAYABLE_SPECIES) expect(speciesOf(s).tier).toBeUndefined();
  });
});

describe('evolutions', () => {
  it.each(Object.entries(EVOLUTIONS))('%s evolves within its archetype', (from, tos) => {
    for (const to of tos) {
      expect(speciesOf(to).archetype).toBe(speciesOf(from).archetype);
      expect(SPECIES[to]).toBeDefined();
      expect(RECRUITABLE_SPECIES).not.toContain(to);
    }
  });
});

describe('bosses and legendaries', () => {
  const tiered = Object.keys(SPECIES).filter((id) => SPECIES[id]!.tier);

  it.each(tiered)('%s is much tougher than its archetype and hits harder', (id) => {
    const def = speciesOf(id);
    expect(def.hp).toBeGreaterThanOrEqual(ARCHETYPES[def.archetype].hp * 2 + 1);
    expect(movesOf(id)).toHaveLength(3);
    expect(Math.max(...movesOf(id).map((m) => m.damage))).toBe(3);
  });

  it('the legendary outclasses the bosses', () => {
    const boss = Math.max(...tiered.filter((id) => SPECIES[id]!.tier === 'boss').map((id) => SPECIES[id]!.hp));
    const legendary = tiered.filter((id) => SPECIES[id]!.tier === 'legendary').map((id) => SPECIES[id]!.hp);
    for (const hp of legendary) expect(hp).toBeGreaterThan(boss);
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
