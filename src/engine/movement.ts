import { checkRescue } from './objectives';
import { DIRECTIONS, getUnit, isSolid, samePos, step, tileAt, unitAt, updateUnit } from './grid';
import { passiveOf, speciesOf } from './species';
import { canMoveWith } from './statuses';
import type { GameState, Position, Unit } from './types';

const key = (p: Position) => `${p.x},${p.y}`;

/** Entering water costs 2 movement, except for Water and Flying types. */
export const WATER_COST = 2;

/** At ease in water: Water and Flying types, and Swift Swim. Others wade slowly and hit softer from it. */
export function waterAffinity(unit: Pick<Unit, 'species' | 'talents'>): boolean {
  return !!unit.talents?.includes('swift-swim') || speciesOf(unit.species).types.some((t) => t === 'water' || t === 'flying');
}

/** Damage lost by a Pokémon without water affinity attacking from a water tile. */
export const WADING_MALUS = 1;

export function stepCost(state: GameState, unit: Pick<Unit, 'species' | 'talents'>, to: Position): number {
  if (tileAt(state, to)?.terrain !== 'water') return 1;
  return waterAffinity(unit) ? 1 : WATER_COST;
}

/**
 * Cheapest-path search over walkable tiles (4-directional; cannot pass through units or solids),
 * within the unit's movement points. Returns each reachable tile mapped to the tile it was reached from.
 */
function explore(state: GameState, unitId: string): Map<string, { pos: Position; from: Position; cost: number }> {
  const unit = getUnit(state, unitId);
  const budget = movementLeft(unit);
  const visited = new Map<string, { pos: Position; from: Position; cost: number }>();
  const best = new Map([[key(unit.pos), 0]]);
  // Movement is tiny (a few points): a simple sorted queue is plenty.
  const queue: { pos: Position; cost: number }[] = [{ pos: unit.pos, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const { pos, cost } = queue.shift()!;
    if (cost > (best.get(key(pos)) ?? Infinity)) continue;
    for (const dir of DIRECTIONS) {
      const to = step(pos, dir);
      if (samePos(to, unit.pos) || isSolid(state, to) || unitAt(state, to)) continue;
      const next = cost + stepCost(state, unit, to);
      if (next > budget || next >= (best.get(key(to)) ?? Infinity)) continue;
      best.set(key(to), next);
      visited.set(key(to), { pos: to, from: pos, cost: next });
      queue.push({ pos: to, cost: next });
    }
  }
  return visited;
}

/** Tiles a unit can end its move on. */
/** Movement points left this turn: base, plus this turn's bonus, minus what was already walked. */
export function movementLeft(unit: Unit): number {
  return unit.movement + (unit.bonusMove ?? 0) - (unit.stepsUsed ?? 0);
}

export function reachableTiles(state: GameState, unitId: string): Position[] {
  const unit = getUnit(state, unitId);
  // Volt Switch may finish its move after attacking.
  const afterAttack = unit.acted && passiveOf(unit.species) === 'volt-switch';
  if (unit.moved || (unit.acted && !afterAttack) || unit.hp <= 0 || !canMoveWith(unit)) return [];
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
  const unit = getUnit(state, unitId);
  const cost = explore(state, unitId).get(key(to))?.cost ?? 0;
  // Volt Switch keeps its leftover movement for after its attack.
  if (passiveOf(unit.species) === 'volt-switch') {
    const stepsUsed = (unit.stepsUsed ?? 0) + cost;
    return checkRescue(updateUnit(state, unitId, { pos: to, stepsUsed, moved: unit.acted || stepsUsed >= unit.movement + (unit.bonusMove ?? 0) }));
  }
  // Walking onto a cage frees the Pokémon inside (rescue objective).
  return checkRescue(updateUnit(state, unitId, { pos: to, moved: true, stepsUsed: (unit.stepsUsed ?? 0) + cost }));
}
