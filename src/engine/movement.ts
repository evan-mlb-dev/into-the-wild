import { DIRECTIONS, getUnit, isSolid, samePos, step, tileAt, unitAt, updateUnit } from './grid';
import type { GameState, Position } from './types';

/** Tiles a unit can end its move on (BFS, 4-directional, cannot pass through units, solids or water). */
export function reachableTiles(state: GameState, unitId: string): Position[] {
  const unit = getUnit(state, unitId);
  const key = (p: Position) => `${p.x},${p.y}`;
  const seen = new Set([key(unit.pos)]);
  const result: Position[] = [];
  let frontier: Position[] = [unit.pos];

  for (let dist = 0; dist < unit.movement; dist++) {
    const next: Position[] = [];
    for (const pos of frontier) {
      for (const dir of DIRECTIONS) {
        const to = step(pos, dir);
        if (seen.has(key(to))) continue;
        seen.add(key(to));
        if (isSolid(state, to) || tileAt(state, to)?.terrain === 'water' || unitAt(state, to)) continue;
        result.push(to);
        next.push(to);
      }
    }
    frontier = next;
  }
  return result;
}

export function canMoveTo(state: GameState, unitId: string, to: Position): boolean {
  return reachableTiles(state, unitId).some((p) => samePos(p, to));
}

export function moveUnit(state: GameState, unitId: string, to: Position): GameState {
  if (!canMoveTo(state, unitId, to)) {
    throw new Error(`Unit ${unitId} cannot move to ${to.x},${to.y}`);
  }
  return updateUnit(state, unitId, { pos: to });
}
