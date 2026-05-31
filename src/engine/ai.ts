import { applyEffects, isValidTarget, resolveMove, validTargets, type BattleEvent, type Effect } from './attack';
import { getUnit, inBounds, samePos, updateUnit } from './grid';
import { findPath, reachableTiles } from './movement';
import { MOVES, movesOf, type MoveId } from './moves';
import { startTurn } from './turn';
import type { GameState, Intent, Position, Side, Unit } from './types';

/** What one enemy decided this turn: where it walks and what it telegraphs. */
export interface EnemyPlan {
  readonly unitId: string;
  /** Tiles walked, excluding the start tile (empty if it stays). */
  readonly path: readonly Position[];
  readonly intent: Intent | null;
}

const SCORE = {
  /** Wild Pokémon go for the village first, as Vek go for buildings. */
  structureHp: 25,
  opponentHp: 10,
  opponentKo: 15,
  ownHp: -12,
  ownKo: -25,
  /** Per tile of distance to the nearest opponent: tie-breaker that makes units close in. */
  distance: -0.05,
};

const manhattan = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function nearestOpponentDistance(state: GameState, side: Side, from: Position): number {
  const ds = state.units.filter((u) => u.side !== side && u.hp > 0).map((u) => manhattan(u.pos, from));
  return ds.length ? Math.min(...ds) : 0;
}

/** How good an outcome is for `side`: damage to opponents (and buildings, for the wild side) minus friendly fire. */
function evaluate(before: GameState, after: GameState, side: Side): number {
  let score = 0;
  if (side === 'wild') {
    for (const b of before.structures ?? []) {
      const now = after.structures?.find((x) => x.id === b.id)?.hp ?? b.hp;
      score += (b.hp - now) * SCORE.structureHp;
    }
  }
  for (const u of before.units) {
    if (u.hp <= 0) continue;
    const hp = getUnit(after, u.id).hp;
    const lost = u.hp - hp;
    const ko = hp <= 0;
    if (u.side === side) score += lost * SCORE.ownHp + (ko ? SCORE.ownKo : 0);
    else score += lost * SCORE.opponentHp + (ko ? SCORE.opponentKo : 0);
  }
  return score;
}

/**
 * Plans every unit of `side` in order: each picks the destination and move that maximise
 * damage on opponents while sparing allies, then telegraphs it. Units that cannot hit
 * anything walk toward the nearest opponent. Deterministic: ties keep the first option.
 */
export function planTurn(state: GameState, side: Side): { state: GameState; plans: EnemyPlan[] } {
  let s: GameState = { ...startTurn(state, side), intents: [] };
  const plans: EnemyPlan[] = [];
  const intents: Intent[] = [];

  for (const unit of state.units.filter((u) => u.side === side && u.hp > 0)) {
    const current = getUnit(s, unit.id);
    // Never stand on an announced spawn tile: it would block (and hurt) the reinforcement.
    const destinations = [current.pos, ...reachableTiles(s, unit.id).filter((p) => !s.spawns?.some((sp) => samePos(sp.pos, p)))];
    let best: { dest: Position; intent: Intent | null; score: number } | null = null;

    for (const dest of destinations) {
      const moved = samePos(dest, current.pos) ? s : updateUnit(s, unit.id, { pos: dest });
      const positional = SCORE.distance * nearestOpponentDistance(moved, side, dest);
      if (!best || positional > best.score) best = { dest, intent: null, score: positional };

      for (const move of movesOf(unit.species)) {
        for (const target of validTargets(moved, unit.id, move.id as MoveId)) {
          const effects = resolveMove(moved, unit.id, move.id as MoveId, target);
          const outcome = evaluate(moved, applyEffects(moved, effects).state, side);
          if (outcome <= 0) continue;
          const score = outcome + positional;
          if (score > best.score) {
            best = { dest, score, intent: { unitId: unit.id, moveId: move.id, offset: { x: target.x - dest.x, y: target.y - dest.y } } };
          }
        }
      }
    }

    const dest = best?.dest ?? current.pos;
    const path = samePos(dest, current.pos) ? [] : (findPath(s, unit.id, dest) ?? []);
    s = updateUnit(s, unit.id, { pos: dest, moved: true });
    if (best?.intent) intents.push(best.intent);
    plans.push({ unitId: unit.id, path, intent: best?.intent ?? null });
  }
  return { state: { ...s, intents }, plans };
}

/** Where a telegraphed attack currently lands, or undefined if it fizzles (user KO, target off the board). */
export function intentTarget(state: GameState, intent: Intent): Position | undefined {
  const unit: Unit = getUnit(state, intent.unitId);
  if (unit.hp <= 0) return undefined;
  // Around moves hit every neighbor whatever tile was clicked: any valid neighbor will do.
  if (MOVES[intent.moveId as MoveId].pattern === 'around') return validTargets(state, unit.id, intent.moveId as MoveId)[0];
  const target = { x: unit.pos.x + intent.offset.x, y: unit.pos.y + intent.offset.y };
  if (!inBounds(state, target) || !isValidTarget(state, unit.id, intent.moveId as MoveId, target)) return undefined;
  return target;
}

/** Effects a telegraphed attack would have right now (for the danger preview). */
export function intentEffects(state: GameState, intent: Intent): Effect[] {
  const target = intentTarget(state, intent);
  return target ? resolveMove(state, intent.unitId, intent.moveId as MoveId, target) : [];
}

/** Resolves one telegraphed attack from the attacker's current position. Null if it fizzles. */
export function resolveIntent(
  state: GameState,
  intent: Intent,
): { state: GameState; events: BattleEvent[]; effects: Effect[]; target: Position } | null {
  const target = intentTarget(state, intent);
  if (!target) return null;
  const effects = resolveMove(state, intent.unitId, intent.moveId as MoveId, target);
  return { ...applyEffects(state, effects), effects, target };
}

export function moveOfIntent(intent: Intent) {
  return MOVES[intent.moveId as MoveId];
}
