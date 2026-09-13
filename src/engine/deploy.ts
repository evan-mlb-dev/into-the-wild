import { getUnit, inBounds, isSolid, samePos, tileAt, unitAt, updateUnit } from './grid';
import type { GameState, Position } from './types';

/**
 * Deployment, as in Into the Breach: before the first enemy turn the player places the squad
 * anywhere inside a restricted zone, on the side opposite to where wild Pokémon arrive.
 */

/** Default zone: the southern half of the board, away from the northern spawns. */
export function defaultDeployZone(state: GameState): Position[] {
  const zone: Position[] = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      if (y >= state.height - 4) zone.push({ x, y });
    }
  }
  return zone;
}

/** Tiles of the zone a Pokémon can stand on: no water, rocks or buildings. */
export function deployTiles(state: GameState): Position[] {
  return (state.deployZone ?? defaultDeployZone(state)).filter(
    (p) => inBounds(state, p) && !isSolid(state, p) && tileAt(state, p)?.terrain !== 'water',
  );
}

export function canDeploy(state: GameState, unitId: string, pos: Position): boolean {
  const unit = getUnit(state, unitId);
  if (unit.side !== 'player') return false;
  if (!deployTiles(state).some((p) => samePos(p, pos))) return false;
  const other = unitAt(state, pos);
  return !other || other.side === 'player';
}

/** Moves a squad member to a zone tile; if a teammate stands there, they swap places. */
export function deployUnit(state: GameState, unitId: string, pos: Position): GameState {
  if (!canDeploy(state, unitId, pos)) throw new Error(`Cannot deploy ${unitId} at ${pos.x},${pos.y}`);
  const unit = getUnit(state, unitId);
  const other = unitAt(state, pos);
  let s = updateUnit(state, unitId, { pos });
  if (other && other.id !== unitId) s = updateUnit(s, other.id, { pos: unit.pos });
  return s;
}
