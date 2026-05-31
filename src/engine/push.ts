import { damageStructure, dealDamage } from './damage';
import { getUnit, isSolid, step, structureAt, unitAt, updateUnit } from './grid';
import type { Direction, GameState } from './types';

/** Damage dealt when a pushed unit bumps into something. */
export const BUMP_DAMAGE = 1;

export type PushOutcome =
  | { readonly kind: 'moved' }
  | { readonly kind: 'blocked-by-terrain' }
  /** Bumped into a building: the building takes the bump damage too (and the region loses trust). */
  | { readonly kind: 'blocked-by-structure'; readonly structureId: string }
  | { readonly kind: 'blocked-by-unit'; readonly otherId: string };

export interface PushResult {
  readonly state: GameState;
  readonly outcome: PushOutcome;
}

/**
 * Pushes a unit one tile. If the destination is a solid tile or the map edge,
 * the unit stays and takes bump damage. If another unit is there, both take bump damage.
 */
export function push(state: GameState, unitId: string, dir: Direction): PushResult {
  const unit = getUnit(state, unitId);
  const to = step(unit.pos, dir);
  const damage = (s: GameState, id: string) => dealDamage(s, id, BUMP_DAMAGE);

  const building = structureAt(state, to);
  if (building) {
    const hit = damageStructure(damage(state, unitId), building.id, BUMP_DAMAGE);
    return { state: hit.state, outcome: { kind: 'blocked-by-structure', structureId: building.id } };
  }
  if (isSolid(state, to)) {
    return { state: damage(state, unitId), outcome: { kind: 'blocked-by-terrain' } };
  }
  const other = unitAt(state, to);
  if (other) {
    return {
      state: damage(damage(state, unitId), other.id),
      outcome: { kind: 'blocked-by-unit', otherId: other.id },
    };
  }
  return { state: updateUnit(state, unitId, { pos: to }), outcome: { kind: 'moved' } };
}
