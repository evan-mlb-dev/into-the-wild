import { describe, expect, it } from 'vitest';
import { planTurn } from './ai';
import { useMove } from './attack';
import { getUnit, isSolid, parseMap, structureAt } from './grid';
import { reachableTiles } from './movement';
import { push } from './push';
import type { GameState, Side, Unit } from './types';

const u = (id: string, species: string, x: number, y: number, side: Side, movement = 3): Unit => ({
  id, species, side, pos: { x, y }, hp: 3, maxHp: 3, movement,
});
const withTrust = (s: GameState, trust = 5): GameState => ({ ...s, trust, maxTrust: 7 });

describe('structures', () => {
  it('are parsed from H and M on plain ground', () => {
    const s = parseMap(['H.M']);
    expect(s.structures).toEqual([
      { id: 's1', kind: 'house', pos: { x: 0, y: 0 }, hp: 1, maxHp: 1 },
      { id: 's2', kind: 'manor', pos: { x: 2, y: 0 }, hp: 2, maxHp: 2 },
    ]);
    expect(s.tiles.every((t) => t.terrain === 'plain')).toBe(true);
  });

  it('block movement, even as rubble', () => {
    const s = parseMap(['.H..'], [u('a', 'test', 0, 0, 'player')]);
    expect(reachableTiles(s, 'a')).toEqual([]);
    const rubble = { ...s, structures: s.structures!.map((b) => ({ ...b, hp: 0 })) };
    expect(isSolid(rubble, { x: 1, y: 0 })).toBe(true);
  });

  it('take direct hits and cost trust', () => {
    const s = withTrust(parseMap(['..M'], [u('geo', 'geodude', 0, 0, 'wild')]));
    const { state, events } = useMove(s, 'geo', 'rock-throw', { x: 2, y: 0 });
    expect(structureAt(state, { x: 2, y: 0 })?.hp).toBe(0);
    expect(state.trust).toBe(3);
    expect(events).toContainEqual({ kind: 'structure', structureId: 's1', amount: 2, hp: 0 });
  });

  it('never lose more HP (or trust) than they have', () => {
    const s = withTrust(parseMap(['..H'], [u('geo', 'geodude', 0, 0, 'wild')]));
    const { state } = useMove(s, 'geo', 'rock-throw', { x: 2, y: 0 });
    expect(state.trust).toBe(4);
  });

  it('take bump damage when a unit is pushed into them', () => {
    const s = withTrust(parseMap(['.M'], [u('a', 'test', 0, 0, 'wild')]));
    const { state, outcome } = push(s, 'a', 'right');
    expect(outcome).toEqual({ kind: 'blocked-by-structure', structureId: 's1' });
    expect(getUnit(state, 'a').hp).toBe(2);
    expect(structureAt(state, { x: 1, y: 0 })?.hp).toBe(1);
    expect(state.trust).toBe(4);
  });

  it('are the favourite target of wild Pokémon', () => {
    // Spearow can peck the house or the Charmander: it goes for the house.
    const s = withTrust(parseMap(['H..'], [u('sp', 'spearow', 1, 0, 'wild', 0), u('p', 'charmander', 2, 0, 'player')]));
    const { state } = planTurn(s, 'wild');
    expect(state.intents?.[0]?.offset).toEqual({ x: -1, y: 0 });
  });
});
