import { describe, expect, it } from 'vitest';
import { useMove } from './attack';
import { getUnit, parseMap } from './grid';
import { evolve, learnMove, learnTalent, levelUpEncounter, nextMove, pendingLevelUp } from './levelup';
import { reachableTiles } from './movement';
import { memberMaxHp, memberMovement } from './pc';
import { createRun, type RunState } from './run';
import { talentOffers } from './talents';
import { LEVEL_XP } from './xp';

const withPc = (pc: RunState['pc']): RunState => ({ ...createRun(1), pc });

describe('level-ups', () => {
  it('nothing pending below level 2', () => {
    expect(pendingLevelUp(withPc([{ species: 'machop', xp: LEVEL_XP[2]! - 1 }]))).toBeNull();
  });

  it('evolves at level 2 and again at level 3 when it can', () => {
    let run = withPc([{ species: 'machop', xp: LEVEL_XP[3]! }]);
    expect(pendingLevelUp(run)).toEqual({ species: 'machop', level: 2, kind: 'evolve', into: ['machoke'] });
    run = evolve(run, 'machop', 'machoke', 2);
    expect(pendingLevelUp(run)).toEqual({ species: 'machoke', level: 3, kind: 'evolve', into: ['machamp'] });
    run = evolve(run, 'machoke', 'machamp', 3);
    expect(pendingLevelUp(run)).toBeNull();
    expect(run.pc[0]).toMatchObject({ species: 'machamp', level: 3 });
  });

  it('Eevee lets the player choose its evolution', () => {
    const up = pendingLevelUp(withPc([{ species: 'eevee', xp: LEVEL_XP[2]! }]))!;
    expect(up.kind).toBe('evolve');
    expect(levelUpEncounter(up).choices.map((c) => c.id)).toEqual(['evolve-vaporeon', 'evolve-jolteon', 'evolve-flareon']);
  });

  it('offers a talent when there is no evolution left; type talents only for matching types', () => {
    const run = withPc([{ species: 'raichu', xp: LEVEL_XP[3]!, level: 2 }]);
    const up = pendingLevelUp(run)!;
    expect(up.kind).toBe('talent');
    if (up.kind !== 'talent') return;
    expect(up.options).toHaveLength(2);
    expect(up.options).not.toContain('swift-swim');
    expect(talentOffers('blastoise', [], 3)).toContain('swift-swim');
    const learned = learnTalent(run, 'raichu', up.options[0]!, 3);
    expect(learned.pc[0]).toMatchObject({ level: 3, talents: [up.options[0]] });
    expect(pendingLevelUp(learned)).toBeNull();
  });
});

describe('talents in battle', () => {
  it('Sturdy and Quick Feet raise HP and movement', () => {
    const base = { species: 'pikachu', xp: 0 };
    expect(memberMaxHp({ ...base, talents: ['sturdy'] })).toBe(memberMaxHp(base) + 2);
    expect(memberMovement({ ...base, talents: ['quick-feet'] })).toBe(memberMovement(base) + 1);
  });

  it("Torrent (Squirtle's line) adds 1 damage while standing in water", () => {
    const s = parseMap(['~...'], [
      { id: 'sq', species: 'squirtle', side: 'player', pos: { x: 0, y: 0 }, hp: 3, maxHp: 3, movement: 3 },
      { id: 'r', species: 'rattata', side: 'wild', pos: { x: 2, y: 0 }, hp: 5, maxHp: 5, movement: 3 },
    ]);
    expect(getUnit(useMove(s, 'sq', 'water-gun', { x: 2, y: 0 }).state, 'r').hp).toBe(5 - 2);
  });

  it('Signature Power boosts only the first move', () => {
    const s = parseMap(['....'], [
      { id: 'm', species: 'machop', side: 'player', pos: { x: 0, y: 0 }, hp: 3, maxHp: 3, movement: 3, talents: ['power'] },
      { id: 'r', species: 'rattata', side: 'wild', pos: { x: 1, y: 0 }, hp: 9, maxHp: 9, movement: 3 },
    ]);
    // Karate Chop (signature): 2 + 1 power, super effective on Normal: +1 => 4.
    expect(getUnit(useMove(s, 'm', 'karate-chop', { x: 1, y: 0 }).state, 'r').hp).toBe(9 - 4);
  });

  it('Thick Skin softens physical hits', () => {
    const s = parseMap(['....'], [
      { id: 'r', species: 'rattata', side: 'wild', pos: { x: 0, y: 0 }, hp: 3, maxHp: 3, movement: 3 },
      { id: 'p', species: 'pikachu', side: 'player', pos: { x: 1, y: 0 }, hp: 5, maxHp: 5, movement: 3, talents: ['thick-skin'] },
    ]);
    expect(getUnit(useMove(s, 'r', 'hyper-fang', { x: 1, y: 0 }).state, 'p').hp).toBe(5 - 1);
  });

  it('Swift Swim makes wading free', () => {
    const s = parseMap(['.~.'], [{ id: 'a', species: 'machop', side: 'player', pos: { x: 0, y: 0 }, hp: 3, maxHp: 3, movement: 2, talents: ['swift-swim'] }]);
    expect(reachableTiles(s, 'a')).toHaveLength(2);
  });
});

describe('learning moves', () => {
  it('a new Pokémon only knows its signature move', () => {
    const run = withPc([{ species: 'squirtle', xp: 0 }]);
    expect(nextMove(run.pc[0]!)).toBe('whirlpool');
  });

  it('evolving teaches the next move', () => {
    const run = evolve(withPc([{ species: 'squirtle', xp: LEVEL_XP[2]! }]), 'squirtle', 'wartortle', 2);
    expect(run.pc[0]).toMatchObject({ species: 'wartortle', moves: 2 });
  });

  it('a level-up without evolution offers the next move or a talent', () => {
    const run = withPc([{ species: 'raichu', xp: LEVEL_XP[3]!, level: 2, moves: 2 }]);
    const up = pendingLevelUp(run)!;
    const enc = levelUpEncounter(up);
    expect(enc.choices[0]!.id).toBe('learn-grass-knot');
    const learned = enc.choices[0]!.apply(run).run;
    expect(learned.pc[0]).toMatchObject({ moves: 3, level: 3 });
    expect(learnMove(learned, 'raichu').pc[0]!.moves).toBe(3); // capped at the species' list
  });

  it('player Pokémon cannot use moves they have not learned', () => {
    const s = parseMap(['....'], [
      { id: 'p', species: 'squirtle', side: 'player', pos: { x: 0, y: 0 }, hp: 3, maxHp: 3, movement: 3, moveSlots: 1 },
      { id: 'r', species: 'rattata', side: 'wild', pos: { x: 2, y: 0 }, hp: 3, maxHp: 3, movement: 3 },
    ]);
    expect(() => useMove(s, 'p', 'water-pulse', { x: 2, y: 0 })).toThrow();
    expect(() => useMove(s, 'p', 'water-gun', { x: 2, y: 0 })).not.toThrow();
  });
});
