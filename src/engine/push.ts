import { damageStructure, dealDamage } from './damage';
import { getUnit, inBounds, isSolid, step, structureAt, unitAt, updateUnit } from './grid';
import type { Position } from './types';
import { speciesOf } from './species';
import type { Direction, GameState } from './types';

/** Damage dealt when a pushed unit bumps into something. */
export const BUMP_DAMAGE = 1;

export type PushOutcome =
  | { readonly kind: 'moved' }
  | { readonly kind: 'blocked-by-terrain' }
  /** Pushed against the edge of the map: it just stays put, no damage. */
  | { readonly kind: 'blocked-by-edge' }
  /** Bosses and legendaries are too massive to be moved: nothing happens. */
  | { readonly kind: 'immovable' }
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
export function push(state: GameState, unitId: string, dir: Direction, bump = BUMP_DAMAGE): PushResult {
  return displace(state, unitId, step(getUnit(state, unitId).pos, dir), bump);
}

/** Moves a unit onto `to` (pushed next door, or thrown over its attacker), bumping if it can't land. */
export function displace(state: GameState, unitId: string, to: Position, bump = BUMP_DAMAGE): PushResult {
  const unit = getUnit(state, unitId);
  // Bosses can be pushed like anyone else now; the outcome stays for future heavyweights.
  void speciesOf(unit.species);
  const damage = (s: GameState, id: string) => dealDamage(s, id, bump);
  if (!inBounds(state, to)) return { state, outcome: { kind: 'blocked-by-edge' } };

  // Only standing buildings stop a push: rubble is walkable.
  const building = structureAt(state, to);
  if (building && building.hp <= 0) return { state: updateUnit(state, unitId, { pos: to }), outcome: { kind: 'moved' } };
  if (building) {
    const hit = damageStructure(damage(state, unitId), building.id, bump);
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
