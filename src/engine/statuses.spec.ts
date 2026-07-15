import { describe, expect, it } from 'vitest';
import { planTurn } from './ai';
import { applyEffects, useMove } from './attack';
import { getUnit, parseMap } from './grid';
import { reachableTiles } from './movement';
import { applyStatus, endOfTurnStatuses, isImmune } from './statuses';
import type { Side, Unit } from './types';

const u = (id: string, species: string, x: number, side: Side, extra: Partial<Unit> = {}): Unit => ({
  id, species, side, pos: { x, y: 0 }, hp: 3, maxHp: 3, movement: 3, ...extra,
});

describe('status immunities follow the type chart', () => {
  it('Poison and Steel types cannot be poisoned', () => {
    expect(isImmune('poison', 'ekans')).toBe(true);
    expect(isImmune('poison', 'bulbasaur')).toBe(true);
    expect(isImmune('poison', 'rattata')).toBe(false);
    const s = parseMap(['..'], [u('e', 'ekans', 0, 'wild')]);
    expect(applyStatus(s, 'e', 'poison', 3)).toEqual({ state: s, immune: true });
  });
});

describe('poison', () => {
  it('Poison Powder poisons and pushes every adjacent unit, except poison types', () => {
    const s = parseMap(['.....'], [u('b', 'bulbasaur', 2, 'player'), u('r', 'rattata', 1, 'wild'), u('e', 'ekans', 3, 'wild')]);
    const { state, events } = useMove(s, 'b', 'poison-powder', { x: 1, y: 0 });
    expect(getUnit(state, 'r')).toMatchObject({ status: { poison: 3 }, hp: 3, pos: { x: 0, y: 0 } });
    expect(getUnit(state, 'e').status?.poison).toBeUndefined();
    expect(events).toContainEqual({ kind: 'status', unitId: 'e', status: 'poison', turns: 3, immune: true });
  });

  it("deals 1 damage at the end of the unit's turn and loses a charge", () => {
    const s = parseMap(['..'], [u('r', 'rattata', 0, 'wild', { status: { poison: 2 } })]);
    const once = endOfTurnStatuses(s, 'wild');
    expect(getUnit(once.state, 'r')).toMatchObject({ hp: 2, status: { poison: 1 } });
    expect(once.ticks).toEqual([{ kind: 'damage', status: 'poison', unitId: 'r', hp: 2, left: 1 }]);
    const twice = endOfTurnStatuses(once.state, 'wild');
    expect(getUnit(twice.state, 'r')).toMatchObject({ hp: 1, status: { poison: 0 } });
    expect(endOfTurnStatuses(twice.state, 'wild').ticks).toEqual([]);
  });

  it('only ticks for the side ending its turn', () => {
    const s = parseMap(['..'], [u('r', 'rattata', 0, 'wild', { status: { poison: 2 } })]);
    expect(endOfTurnStatuses(s, 'player').ticks).toEqual([]);
  });
});

describe('Wrap', () => {
  it('binds an adjacent target for its next turn, without damage', () => {
    const s = parseMap(['....'], [u('e', 'ekans', 0, 'wild'), u('p', 'machop', 1, 'player')]);
    const { state } = useMove(s, 'e', 'wrap', { x: 1, y: 0 });
    expect(getUnit(state, 'p')).toMatchObject({ pos: { x: 1, y: 0 }, status: { rooted: 1 }, hp: getUnit(s, 'p').hp, boundBy: 'e' });
    expect(reachableTiles({ ...state, units: state.units.map((x) => ({ ...x, moved: false })) }, 'p')).toEqual([]);
    const after = endOfTurnStatuses(state, 'player').state;
    expect(getUnit(after, 'p').status?.rooted).toBe(0);
  });

  it('lands during the enemy phase, before the player can act (not telegraphed)', () => {
    const s = parseMap(['....'], [{ ...u('e', 'ekans', 0, 'wild'), movement: 2 }, u('p', 'machop', 2, 'player')]);
    const { state, plans } = planTurn(s, 'wild');
    expect(plans[0]?.instant).toBeDefined();
    expect(getUnit(state, 'p').status?.rooted).toBe(1);
    // Then the strike on the held target is telegraphed, for the player to answer.
    expect(state.intents).toEqual([plans[0]!.followUp]);
    expect(state.intents?.[0]?.moveId).toBe('poison-sting');
  });

  it('strikes the Pokémon it holds, not another target', () => {
    // Ekans between two Machops: it binds one and must strike that one.
    const s = parseMap(['.....'], [u('a', 'machop', 0, 'player', { hp: 1 }), { ...u('e', 'ekans', 1, 'wild'), movement: 0 }, u('p', 'machop', 2, 'player')]);
    const { state, plans } = planTurn(s, 'wild');
    const held = state.units.find((x) => x.boundBy === 'e')!;
    const intent = plans[0]!.followUp!;
    expect(held).toBeDefined();
    expect({ x: 1 + intent.offset.x, y: intent.offset.y }).toEqual(held.pos);
  });

  it('breaks when the holder is pushed away', () => {
    const s = parseMap(['.....'], [u('e', 'ekans', 1, 'wild'), u('p', 'machop', 2, 'player')]);
    const bound = useMove(s, 'e', 'wrap', { x: 2, y: 0 }).state;
    expect(getUnit(bound, 'p').boundBy).toBe('e');
    const shoved = applyEffects(bound, [{ kind: 'push', at: { x: 1, y: 0 }, dir: 'left' }]).state;
    const free = getUnit(shoved, 'p');
    expect(free.boundBy).toBeUndefined();
    expect(free.status?.rooted).toBe(0);
  });

  it('holds while the holder stays next to its target', () => {
    const s = parseMap(['....'], [u('e', 'ekans', 0, 'wild'), u('p', 'machop', 1, 'player')]);
    const bound = useMove(s, 'e', 'wrap', { x: 1, y: 0 }).state;
    const hit = applyEffects(bound, [{ kind: 'damage', at: { x: 0, y: 0 }, amount: 1 }]).state;
    expect(getUnit(hit, 'p')).toMatchObject({ boundBy: 'e', status: { rooted: 1 } });
  });
});
