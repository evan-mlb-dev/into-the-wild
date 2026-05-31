import { computeDamage, damageStructure, dealDamage, type DamageSource, type Effectiveness } from './damage';
import { DIRECTIONS, getUnit, inBounds, isSolid, samePos, step, structureAt, unitAt, updateUnit } from './grid';
import { MOVES, type MoveDef, type MoveId } from './moves';
import { push } from './push';
import { xpFromEvents } from './xp';
import type { Direction, GameState, Position } from './types';

/** An atomic consequence of a move, applied in order. Effects target tiles, not units. */
export type Effect =
  /** `amount` is the base damage; with a `source`, type matchups and armor/barrier apply. */
  | { readonly kind: 'damage'; readonly at: Position; readonly amount: number; readonly source?: DamageSource }
  | { readonly kind: 'push'; readonly at: Position; readonly dir: Direction };

/** What actually happened when effects were applied, for animation. */
export type BattleEvent =
  | {
      readonly kind: 'damage';
      readonly unitId: string;
      readonly amount: number;
      readonly hp: number;
      readonly effectiveness: Effectiveness;
      readonly reducedBy: 'armor' | 'barrier' | null;
    }
  | { readonly kind: 'push'; readonly unitId: string; readonly from: Position; readonly to: Position; readonly dir: Direction }
  | {
      readonly kind: 'bump';
      readonly unitId: string;
      readonly at: Position;
      readonly dir: Direction;
      readonly hp: number;
      readonly other?: { readonly unitId: string; readonly hp: number };
      /** Building the unit was pushed into; it took the bump damage too. */
      readonly structure?: { readonly structureId: string; readonly hp: number };
    }
  /** A building took a direct hit (typeless: base damage). */
  | { readonly kind: 'structure'; readonly structureId: string; readonly amount: number; readonly hp: number };

export const OPPOSITE: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Direction from `from` to `to` when they share a row or column, else undefined. */
export function lineDirection(from: Position, to: Position): Direction | undefined {
  if (samePos(from, to)) return undefined;
  if (from.x === to.x) return to.y < from.y ? 'up' : 'down';
  if (from.y === to.y) return to.x < from.x ? 'left' : 'right';
  return undefined;
}

function line(state: GameState, from: Position, dir: Direction): Position[] {
  const tiles: Position[] = [];
  for (let p = step(from, dir); inBounds(state, p); p = step(p, dir)) tiles.push(p);
  return tiles;
}

/** First tile in a line holding a unit or an obstacle, else the last tile before the edge. */
function firstHit(state: GameState, from: Position, dir: Direction): Position | undefined {
  const tiles = line(state, from, dir);
  return tiles.find((p) => unitAt(state, p) || isSolid(state, p)) ?? tiles[tiles.length - 1];
}

/** Tiles the player can click to aim the move. */
export function validTargets(state: GameState, unitId: string, moveId: MoveId): Position[] {
  const unit = getUnit(state, unitId);
  const move = MOVES[moveId];
  switch (move.pattern) {
    case 'melee':
    case 'around':
      return DIRECTIONS.map((d) => step(unit.pos, d)).filter((p) => inBounds(state, p));
    case 'projectile':
    case 'pull':
      return DIRECTIONS.flatMap((d) => line(state, unit.pos, d));
    case 'artillery':
      return DIRECTIONS.flatMap((d) => line(state, unit.pos, d).slice(1));
  }
}

export function isValidTarget(state: GameState, unitId: string, moveId: MoveId, target: Position): boolean {
  return validTargets(state, unitId, moveId).some((p) => samePos(p, target));
}

function damageEffect(move: MoveDef, at: Position): Effect {
  return { kind: 'damage', at, amount: move.damage, source: { type: move.type, category: move.category } };
}

function hitEffects(move: MoveDef, at: Position, pushDir: Direction | null): Effect[] {
  const effects: Effect[] = [];
  if (move.damage > 0) effects.push(damageEffect(move, at));
  if (pushDir) effects.push({ kind: 'push', at, dir: pushDir });
  return effects;
}

/** Effects of using a move on a target tile. Assumes the target is valid. */
export function resolveMove(state: GameState, unitId: string, moveId: MoveId, target: Position): Effect[] {
  const unit = getUnit(state, unitId);
  const base = MOVES[moveId];
  // Alpha variants hit 1 harder with every damaging move.
  const move = unit.alpha && base.damage > 0 ? { ...base, damage: base.damage + 1 } : base;
  const dir = lineDirection(unit.pos, target);
  if (!dir) return [];

  switch (move.pattern) {
    case 'melee':
      return hitEffects(move, target, move.push ? dir : null);
    case 'projectile': {
      const hit = firstHit(state, unit.pos, dir);
      return hit ? hitEffects(move, hit, move.push ? dir : null) : [];
    }
    case 'pull': {
      const hit = firstHit(state, unit.pos, dir);
      return hit ? hitEffects(move, hit, OPPOSITE[dir]) : [];
    }
    case 'artillery': {
      const effects: Effect[] = move.damage > 0 ? [damageEffect(move, target)] : [];
      if (move.push) {
        for (const d of DIRECTIONS) {
          const p = step(target, d);
          if (inBounds(state, p)) effects.push({ kind: 'push', at: p, dir: d });
        }
      }
      return effects;
    }
    case 'around':
      return DIRECTIONS.map((d) => ({ d, p: step(unit.pos, d) }))
        .filter(({ p }) => inBounds(state, p))
        .flatMap(({ d, p }) => hitEffects(move, p, move.push ? d : null));
  }
}

/** Applies effects in order. Each effect hits whoever stands on its tile at that moment. */
export function applyEffects(state: GameState, effects: readonly Effect[]): { state: GameState; events: BattleEvent[] } {
  const events: BattleEvent[] = [];
  let s = state;
  for (const e of effects) {
    const target = unitAt(s, e.at);
    if (!target) {
      const building = e.kind === 'damage' ? structureAt(s, e.at) : undefined;
      if (e.kind === 'damage' && building && building.hp > 0) {
        const hit = damageStructure(s, building.id, e.amount);
        s = hit.state;
        events.push({ kind: 'structure', structureId: building.id, amount: hit.lost, hp: building.hp - hit.lost });
      }
      continue;
    }
    if (e.kind === 'damage') {
      const calc = e.source
        ? computeDamage(e.amount, e.source, target.species)
        : { amount: e.amount, effectiveness: 'neutral' as const, reducedBy: null };
      s = dealDamage(s, target.id, calc.amount);
      events.push({
        kind: 'damage',
        unitId: target.id,
        amount: calc.amount,
        hp: getUnit(s, target.id).hp,
        effectiveness: calc.effectiveness,
        reducedBy: calc.reducedBy,
      });
      continue;
    }
    const result = push(s, target.id, e.dir);
    s = result.state;
    if (result.outcome.kind === 'moved') {
      events.push({ kind: 'push', unitId: target.id, from: target.pos, to: getUnit(s, target.id).pos, dir: e.dir });
    } else {
      const other = result.outcome.kind === 'blocked-by-unit' ? result.outcome.otherId : undefined;
      const building = result.outcome.kind === 'blocked-by-structure' ? result.outcome.structureId : undefined;
      const buildingHp = building ? s.structures!.find((x) => x.id === building)!.hp : 0;
      events.push({
        kind: 'bump',
        unitId: target.id,
        at: target.pos,
        dir: e.dir,
        hp: getUnit(s, target.id).hp,
        ...(other ? { other: { unitId: other, hp: getUnit(s, other).hp } } : {}),
        ...(building ? { structure: { structureId: building, hp: buildingHp } } : {}),
      });
    }
  }
  return { state: s, events };
}

export function canAct(state: GameState, unitId: string): boolean {
  const unit = getUnit(state, unitId);
  return !unit.acted && unit.hp > 0;
}

/** Uses a move: resolves and applies its effects, then marks the user as done for the turn. */
export function useMove(
  state: GameState,
  unitId: string,
  moveId: MoveId,
  target: Position,
): { state: GameState; events: BattleEvent[]; effects: Effect[]; xpGained: number } {
  if (!canAct(state, unitId)) throw new Error(`Unit ${unitId} cannot act`);
  if (!isValidTarget(state, unitId, moveId, target)) throw new Error(`Invalid target for ${moveId}`);
  const effects = resolveMove(state, unitId, moveId, target);
  const result = applyEffects(state, effects);
  const xpGained = xpFromEvents(state, result.state, unitId, result.events);
  const xp = (getUnit(result.state, unitId).xp ?? 0) + xpGained;
  return { ...result, effects, xpGained, state: updateUnit(result.state, unitId, { acted: true, moved: true, xp }) };
}
