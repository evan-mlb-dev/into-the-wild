import type { BattleEvent } from './attack';
import { getUnit } from './grid';
import type { GameState } from './types';

/** XP needed to gain a level. */
export const XP_PER_LEVEL = 10;
/** Bonus XP for knocking out an opponent. */
export const KO_XP = 2;

export function levelOf(xp: number): number {
  return 1 + Math.floor(xp / XP_PER_LEVEL);
}

/** Progress toward the next level, from 0 to 1. */
export function levelProgress(xp: number): number {
  return (xp % XP_PER_LEVEL) / XP_PER_LEVEL;
}

/**
 * XP earned by `attackerId` from the events of its move: 1 per damage dealt to opponents
 * (bumps included) plus a bonus per opponent knocked out. Hitting allies earns nothing.
 */
export function xpFromEvents(before: GameState, after: GameState, attackerId: string, events: readonly BattleEvent[]): number {
  const side = getUnit(before, attackerId).side;
  const isOpponent = (id: string) => getUnit(before, id).side !== side;
  let xp = 0;
  for (const e of events) {
    if (e.kind === 'damage' && isOpponent(e.unitId)) xp += e.amount;
    if (e.kind === 'bump') {
      if (isOpponent(e.unitId)) xp += getUnit(before, e.unitId).hp > 0 ? 1 : 0;
      if (e.other && isOpponent(e.other.unitId)) xp += 1;
    }
  }
  for (const u of before.units) {
    if (u.hp > 0 && isOpponent(u.id) && getUnit(after, u.id).hp <= 0) xp += KO_XP;
  }
  return xp;
}
