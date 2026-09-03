import { describe, expect, it } from 'vitest';
import { resolveMove, useMove } from './attack';
import { getUnit, parseMap } from './grid';
import { push } from './push';
import { applyStatus, endOfTurnStatuses } from './statuses';
import type { Side, Unit } from './types';

const u = (id: string, species: string, x: number, y: number, side: Side, extra: Partial<Unit> = {}): Unit => ({
  id, species, side, pos: { x, y }, hp: 12, maxHp: 12, movement: 3, ...extra,
});

describe('bosses', () => {
  it('can be pushed', () => {
    const s = parseMap(['...'], [u('g', 'golem', 0, 0, 'wild')]);
    expect(push(s, 'g', 'right').outcome.kind).toBe('moved');
  });

  it('hit 3 tiles wide', () => {
    const s = parseMap(['.....', '.....', '.....'], [u('y', 'gyarados', 0, 1, 'wild')]);
    const hits = resolveMove(s, 'y', 'hydro-pump', { x: 4, y: 1 }).filter((e) => e.kind === 'damage').map((e) => e.at);
    expect(hits).toEqual(expect.arrayContaining([{ x: 4, y: 1 }, { x: 4, y: 0 }, { x: 4, y: 2 }]));
  });

  it('rage after shaking a status off: immune for 2 turns', () => {
    let s = parseMap(['...'], [u('g', 'golem', 0, 0, 'wild', { status: { paralyzed: 1 } })]);
    s = endOfTurnStatuses(s, 'wild').state;
    expect(getUnit(s, 'g').rage).toBe(2);
    expect(applyStatus(s, 'g', 'frozen', 1).immune).toBe(true);
    s = endOfTurnStatuses(endOfTurnStatuses(s, 'wild').state, 'wild').state;
    expect(getUnit(s, 'g').rage).toBe(0);
    expect(applyStatus(s, 'g', 'frozen', 1).immune).toBe(false);
  });

  it("enemies' Tackle doesn't push", () => {
    const s = parseMap(['....'], [u('r', 'rattata', 0, 0, 'wild', { hp: 2 }), u('m', 'machop', 1, 0, 'player', { hp: 3 })]);
    expect(getUnit(useMove(s, 'r', 'tackle', { x: 1, y: 0 }).state, 'm').pos).toEqual({ x: 1, y: 0 });
  });
});
