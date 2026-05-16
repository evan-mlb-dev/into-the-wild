import { getUnit, updateUnit } from './grid';
import type { GameState } from './types';

/** Removes `amount` HP from a unit, never going below 0. A unit at 0 HP is KO. */
export function dealDamage(state: GameState, unitId: string, amount: number): GameState {
  const unit = getUnit(state, unitId);
  return updateUnit(state, unitId, { hp: Math.max(0, unit.hp - amount) });
}

export function isKO(state: GameState, unitId: string): boolean {
  return getUnit(state, unitId).hp <= 0;
}
