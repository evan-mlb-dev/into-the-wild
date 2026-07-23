import type { BattleEvent } from './attack';
import { getUnit } from './grid';
import type { GameState } from './types';

/** Levels go from 1 to 3. */
export const MAX_LEVEL = 3;
/** Total XP needed to reach each level (index = level): level 2 around floor 4, level 3 around floor 8. */
export const LEVEL_XP: readonly number[] = [0, 0, 15, 40];
/** Bonus XP for knocking out an opponent. */
export const KO_XP = 2;

export function levelOf(xp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && xp >= LEVEL_XP[level + 1]!) level++;
  return level;
}

/** Progress toward the next level, from 0 to 1 (1 at the max level). */
export function levelProgress(xp: number): number {
  const level = levelOf(xp);
  if (level >= MAX_LEVEL) return 1;
  const from = LEVEL_XP[level]!;
  return (xp - from) / (LEVEL_XP[level + 1]! - from);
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
