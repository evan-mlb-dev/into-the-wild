import { applyEffects, isValidTarget, resolveMove, validTargets, type BattleEvent, type Effect } from './attack';
import { getUnit, inBounds, samePos, updateUnit } from './grid';
import { findPath, reachableTiles } from './movement';
import { knownMoves, MOVES, type MoveId } from './moves';
import type { ArchetypeId } from './archetypes';
import { speciesOf } from './species';
import { canAttackWith } from './statuses';
import { startTurn } from './turn';
import type { GameState, Intent, Position, Side, Unit } from './types';

/** What one enemy decided this turn: where it walks and what it telegraphs. */
export interface EnemyPlan {
  readonly unitId: string;
  /** Tiles walked, excluding the start tile (empty if it stays). */
  readonly path: readonly Position[];
  readonly intent: Intent | null;
  /**
   * Instant moves (Wrap...) are not telegraphed: they land right away, before the player's turn.
   * `before`/`after` are the states around that hit, for the animation.
   */
  /** After an instant bind: the strike telegraphed on the held target. */
  readonly followUp?: Intent;
  readonly instant?: { readonly before: GameState; readonly after: GameState; readonly events: BattleEvent[]; readonly effects: Effect[]; readonly target: Position };
}

const SCORE = {
  ownHp: -12,
  ownKo: -25,
  /** Per tile of distance to the nearest opponent: tie-breaker that makes units close in. */
  distance: -0.05,
};

/** What each archetype likes to hit: ranged Pokémon shell the village, close-range ones hunt the squad. */
interface Personality {
  /** Bombers don't count their own knock-out (they explode on purpose). */
  readonly selfless?: boolean;
  readonly structureHp: number;
  readonly opponentHp: number;
  readonly opponentKo: number;
  /** Per status charge put on an opponent (binds, poison...). */
  readonly status: number;
}

const PERSONALITIES: Record<ArchetypeId, Personality> = {
  artillery: { structureHp: 25, opponentHp: 8, opponentKo: 15, status: 3 },
  shooter: { structureHp: 20, opponentHp: 12, opponentKo: 18, status: 3 },
  brawler: { structureHp: 12, opponentHp: 15, opponentKo: 25, status: 3 },
  skirmisher: { structureHp: 10, opponentHp: 15, opponentKo: 30, status: 3 },
  support: { structureHp: 12, opponentHp: 10, opponentKo: 15, status: 8 },
  prodigy: { structureHp: 15, opponentHp: 12, opponentKo: 20, status: 3 },
  // Explodes only when it is worth it: several targets or a village blow.
  bomber: { structureHp: 25, opponentHp: 14, opponentKo: 25, status: 3, selfless: true },
};

const statusCharges = (u: { status?: Partial<Record<string, number>> } | undefined) =>
  Object.values(u?.status ?? {}).reduce((t: number, v) => t + (v ?? 0), 0);

const manhattan = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function nearestOpponentDistance(state: GameState, side: Side, from: Position): number {
  const ds = state.units.filter((u) => u.side !== side && u.hp > 0).map((u) => manhattan(u.pos, from));
  return ds.length ? Math.min(...ds) : 0;
}

/** How good an outcome is for `side`: damage to opponents (and buildings, for the wild side) minus friendly fire. */
function evaluate(before: GameState, after: GameState, side: Side, p: Personality, selfId?: string): number {
  let score = 0;
  if (side === 'wild') {
    for (const b of before.structures ?? []) {
      const now = after.structures?.find((x) => x.id === b.id)?.hp ?? b.hp;
      score += (b.hp - now) * p.structureHp;
    }
  }
  for (const u of before.units) {
    if (u.hp <= 0) continue;
    const hp = getUnit(after, u.id).hp;
    const lost = u.hp - hp;
    const ko = hp <= 0;
    if (p.selfless && u.id === selfId) continue;
    if (u.side === side) score += lost * SCORE.ownHp + (ko ? SCORE.ownKo : 0);
    else score += lost * p.opponentHp + (ko ? p.opponentKo : 0) + (statusCharges(getUnit(after, u.id)) - statusCharges(u)) * p.status;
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

      // Frozen or flinched Pokémon can still move (unless frozen) but cannot telegraph an attack.
      for (const move of canAttackWith(current) ? knownMoves(current) : []) {
        for (const target of validTargets(moved, unit.id, move.id as MoveId)) {
          const effects = resolveMove(moved, unit.id, move.id as MoveId, target);
          const personality = PERSONALITIES[speciesOf(unit.species).archetype];
          const applied = applyEffects(moved, effects).state;
          // An instant bind is worth what the follow-up strike on the held target will do.
          const instant = MOVES[move.id as MoveId].instant;
          // ...but only if the bind itself lands on someone.
          if (instant && evaluate(moved, applied, side, personality, unit.id) <= 0) continue;
          const follow = instant ? followUp(applied, unit.id, side, personality) : null;
          const outcome = evaluate(moved, follow ? follow.after : applied, side, personality, unit.id);
          // A bomber only blows up for a real payoff, not to scratch a single target.
          if (personality.selfless && outcome < 50) continue;
          // Instant moves can't be dodged: worth more than a telegraphed hit of the same size.
          const certain = MOVES[move.id as MoveId].instant ? 15 : 0;
          if (outcome <= 0) continue;
          const score = outcome + positional + certain;
          if (score > best.score) {
            best = { dest, score, intent: { unitId: unit.id, moveId: move.id, offset: { x: target.x - dest.x, y: target.y - dest.y } } };
          }
        }
      }
    }

    const dest = best?.dest ?? current.pos;
    const path = samePos(dest, current.pos) ? [] : (findPath(s, unit.id, dest) ?? []);
    s = updateUnit(s, unit.id, { pos: dest, moved: true });
    const intent = best?.intent ?? null;
    if (intent && MOVES[intent.moveId as MoveId].instant) {
      // Resolved on the spot: the player starts the turn already bound, then the strike is telegraphed.
      const before = s;
      const r = resolveIntent(s, intent);
      if (r) s = r.state;
      const follow = followUp(s, unit.id, side, PERSONALITIES[speciesOf(unit.species).archetype]);
      if (follow) intents.push(follow.intent);
      plans.push({
        unitId: unit.id,
        path,
        intent,
        ...(follow ? { followUp: follow.intent } : {}),
        ...(r ? { instant: { before, after: s, events: r.events, effects: r.effects, target: r.target } } : {}),
      });
      continue;
    }
    if (intent) intents.push(intent);
    plans.push({ unitId: unit.id, path, intent });
  }
  return { state: { ...s, intents }, plans };
}

/**
 * Best telegraphed (non-instant) attack from where the unit stands after a bind: it always
 * strikes the Pokémon it holds, never something else.
 */
function followUp(state: GameState, unitId: string, side: Side, personality: Personality): { intent: Intent; after: GameState } | null {
  const unit = getUnit(state, unitId);
  if (!canAttackWith(unit)) return null;
  const held = state.units.find((u) => u.boundBy === unitId && u.hp > 0);
  if (!held) return null;
  let best: { intent: Intent; after: GameState; score: number } | null = null;
  for (const move of knownMoves(unit)) {
    if (MOVES[move.id as MoveId].instant) continue;
    for (const target of validTargets(state, unitId, move.id as MoveId)) {
      const effects = resolveMove(state, unitId, move.id as MoveId, target);
      if (!effects.some((e) => e.kind === 'damage' && samePos(e.at, held.pos))) continue;
      const after = applyEffects(state, resolveMove(state, unitId, move.id as MoveId, target)).state;
      const score = evaluate(state, after, side, personality, unitId);
      if (score > 0 && (!best || score > best.score)) {
        best = { score, after, intent: { unitId, moveId: move.id, offset: { x: target.x - unit.pos.x, y: target.y - unit.pos.y } } };
      }
    }
  }
  return best && { intent: best.intent, after: best.after };
}

/** Where a telegraphed attack currently lands, or undefined if it fizzles (user KO, target off the board). */
export function intentTarget(state: GameState, intent: Intent): Position | undefined {
  const unit: Unit = getUnit(state, intent.unitId);
  // A knocked-out, frozen or flinched attacker drops its telegraphed attack.
  if (unit.hp <= 0 || !canAttackWith(unit)) return undefined;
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
