import { DIRECTIONS, getUnit, isSolid, samePos, step, unitAt, updateUnit } from './grid';
import type { GameState, Position } from './types';

const key = (p: Position) => `${p.x},${p.y}`;

/**
 * BFS over walkable tiles (4-directional; cannot pass through units or solids). Water is walkable.
 * Returns each reachable tile mapped to the tile it was reached from.
 */
function explore(state: GameState, unitId: string): Map<string, { pos: Position; from: Position }> {
  const unit = getUnit(state, unitId);
  const visited = new Map<string, { pos: Position; from: Position }>();
  const seen = new Set([key(unit.pos)]);
  let frontier: Position[] = [unit.pos];

  for (let dist = 0; dist < unit.movement; dist++) {
    const next: Position[] = [];
    for (const pos of frontier) {
      for (const dir of DIRECTIONS) {
        const to = step(pos, dir);
        if (seen.has(key(to))) continue;
        seen.add(key(to));
        if (isSolid(state, to) || unitAt(state, to)) continue;
        visited.set(key(to), { pos: to, from: pos });
        next.push(to);
      }
    }
    frontier = next;
  }
  return visited;
}

/** Tiles a unit can end its move on. */
export function reachableTiles(state: GameState, unitId: string): Position[] {
  const unit = getUnit(state, unitId);
  if (unit.moved || unit.acted || unit.hp <= 0) return [];
  return [...explore(state, unitId).values()].map((v) => v.pos);
}

export function canMoveTo(state: GameState, unitId: string, to: Position): boolean {
  return reachableTiles(state, unitId).some((p) => samePos(p, to));
}

/** Shortest walkable path to `to`, excluding the start tile and including `to`. Undefined if unreachable. */
export function findPath(state: GameState, unitId: string, to: Position): Position[] | undefined {
  if (!canMoveTo(state, unitId, to)) return undefined;
  const visited = explore(state, unitId);
  if (!visited.has(key(to))) return undefined;
  const path: Position[] = [];
  let cur = visited.get(key(to));
  while (cur) {
    path.unshift(cur.pos);
    cur = visited.get(key(cur.from));
  }
  return path;
}

export function moveUnit(state: GameState, unitId: string, to: Position): GameState {
  if (!canMoveTo(state, unitId, to)) {
    throw new Error(`Unit ${unitId} cannot move to ${to.x},${to.y}`);
  }
  return updateUnit(state, unitId, { pos: to, moved: true });
}
