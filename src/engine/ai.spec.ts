import { describe, expect, it } from 'vitest';
import { intentTarget, planTurn, resolveIntent } from './ai';
import { createDemoState } from './demo';
import { push } from './push';
import { getUnit, parseMap } from './grid';
import type { Side, Unit } from './types';

const u = (id: string, species: string, x: number, y: number, side: Side, hp = 3, movement = 3): Unit => ({
  id, species, side, pos: { x, y }, hp, maxHp: 3, movement,
});

describe('planTurn', () => {
  it('telegraphs an attack on a player in reach', () => {
    const s = parseMap(['.....'], [u('geo', 'geodude', 0, 0, 'wild', 3, 0), u('p', 'charmander', 1, 0, 'player')]);
    const { state, plans } = planTurn(s, 'wild');
    expect(plans[0]?.intent).not.toBeNull();
    expect(state.intents).toHaveLength(1);
    // Nothing is applied yet: the attack only lands when resolved.
    expect(getUnit(state, 'p').hp).toBe(3);
  });

  it('walks into range before telegraphing', () => {
    const s = parseMap(['......'], [u('sp', 'spearow', 0, 0, 'wild', 2, 4), u('p', 'squirtle', 5, 0, 'player')]);
    const { state, plans } = planTurn(s, 'wild');
    expect(plans[0]?.path.length).toBeGreaterThan(0);
    const target = intentTarget(state, state.intents![0]!);
    expect(target).toEqual({ x: 5, y: 0 });
  });

  it('closes in when nothing can be hit', () => {
    const s = parseMap(['..........'], [u('sp', 'spearow', 0, 0, 'wild', 2, 2), u('p', 'squirtle', 9, 0, 'player')]);
    const { state, plans } = planTurn(s, 'wild');
    expect(plans[0]?.intent).toBeNull();
    expect(getUnit(state, 'sp').pos).toEqual({ x: 2, y: 0 });
  });

  it('avoids hitting its own side', () => {
    // Magnitude would also hit the allied Geodude; Tackle on the player alone is preferred.
    const s = parseMap(['.....'], [u('ally', 'geodude', 0, 0, 'wild', 3, 0), u('geo', 'geodude', 1, 0, 'wild', 3, 0), u('p', 'charmander', 2, 0, 'player')]);
    const { state } = planTurn(s, 'wild');
    const intent = state.intents!.find((i) => i.unitId === 'geo');
    expect(intent?.moveId).not.toBe('magnitude');
  });
});

describe('resolveIntent', () => {
  it('follows the attacker when it gets pushed', () => {
    const s = parseMap(['.....', '.....'], [u('sp', 'spearow', 1, 0, 'wild', 2, 0), u('p', 'charmander', 2, 0, 'player')]);
    const planned = planTurn(s, 'wild').state;
    const intent = planned.intents![0]!;
    expect(intent.offset).toEqual({ x: 1, y: 0 });
    // Push the Spearow down a row: its peck now lands one row down, missing the player.
    const pushed = push(planned, 'sp', 'down').state;
    const result = resolveIntent(pushed, intent);
    expect(result?.target).toEqual({ x: 2, y: 1 });
    expect(getUnit(result!.state, 'p').hp).toBe(3);
  });

  it('fizzles when the attacker is knocked out', () => {
    const s = parseMap(['.....'], [u('geo', 'geodude', 1, 0, 'wild', 3, 0), u('p', 'charmander', 2, 0, 'player')]);
    const planned = planTurn(s, 'wild').state;
    const ko = { ...planned, units: planned.units.map((x) => (x.id === 'geo' ? { ...x, hp: 0 } : x)) };
    expect(resolveIntent(ko, planned.intents![0]!)).toBeNull();
  });
});

describe('demo mission', () => {
  it('plans every wild Pokémon without moving into occupied tiles', () => {
    const { state, plans } = planTurn(createDemoState(), 'wild');
    expect(plans).toHaveLength(state.units.filter((x) => x.side === 'wild').length);
    const tiles = state.units.map((x) => `${x.pos.x},${x.pos.y}`);
    expect(new Set(tiles).size).toBe(tiles.length);
  });
});
