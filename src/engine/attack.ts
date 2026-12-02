import { checkRescue } from './objectives';
import { computeDamage, damageStructure, dealDamage, type DamageSource, type Effectiveness } from './damage';
import { DIRECTIONS, getUnit, inBounds, isSolid, samePos, step, structureAt, tileAt, unitAt, updateUnit } from './grid';
import { knownMoves, MOVES, movesOf, type MoveDef, type MoveId } from './moves';
import { BUMP_DAMAGE, displace, push } from './push';
import { WADING_MALUS, waterAffinity } from './movement';
import { EVOLVED_WILD, passiveOf, speciesOf } from './species';
import { typeMultiplier } from './types-chart';
import { applyStatus, canAttackWith, releaseBinds, spreadWildfire, statusOf, type StatusId } from './statuses';
import { xpFromEvents } from './xp';
import type { Direction, GameState, Position, Terrain, Unit } from './types';

/**
 * An atomic consequence of a move, applied in order. Effects target tiles, not units.
 * `by` is the user of the move: Retaliate, Earthshaker, shields and Storm Drain read it.
 */
export type Effect =
  /** `amount` is the base damage; with a `source`, type matchups and armor/barrier apply. `contact`: close combat. */
  | { readonly kind: 'damage'; readonly at: Position; readonly amount: number; readonly source?: DamageSource; readonly by?: string; readonly contact?: boolean }
  /** `far`: slides until it hits something (Roar). */
  | { readonly kind: 'push'; readonly at: Position; readonly dir: Direction; readonly by?: string; readonly far?: boolean }
  /** Thrown over the attacker onto `to`, travelling toward `dir` (Seismic Toss). */
  | { readonly kind: 'toss'; readonly at: Position; readonly to: Position; readonly dir: Direction; readonly by?: string }
  /** `holder`: the unit holding the target in a bind (Wrap). */
  | { readonly kind: 'status'; readonly at: Position; readonly status: StatusId; readonly turns: number; readonly holder?: string; readonly by?: string }
  /** The tile becomes water, or a boulder if it is empty (Whirlpool, Rock Slide). */
  | { readonly kind: 'terrain'; readonly at: Position; readonly terrain: 'water' | 'rock'; readonly by?: string }
  /** The user's ally or building on the tile is shielded from its next hit (Aqua Ring). */
  | { readonly kind: 'shield'; readonly at: Position; readonly by?: string }
  /** The user swaps places with the unit on the tile (Teleport). */
  | { readonly kind: 'swap'; readonly at: Position; readonly by?: string }
  /** The enemy on the tile has its telegraphed attack turned around (Confuse Ray). */
  | { readonly kind: 'flip'; readonly at: Position; readonly by?: string }
  /** The unit on `at` moves to `to` (dash, leap). */
  | { readonly kind: 'relocate'; readonly at: Position; readonly to: Position; readonly leap?: boolean; readonly by?: string }
  /** Lava embers glow on the tile (Slugma). */
  | { readonly kind: 'embers'; readonly at: Position; readonly by?: string }
  /** The unit on the tile gains a buff (Acid Armor, Dragon Dance). */
  | { readonly kind: 'buff'; readonly at: Position; readonly buff: 'invulnerable' | 'dance'; readonly by?: string };

/** What actually happened when effects were applied, for animation. */
export type BattleEvent =
  | {
      readonly kind: 'damage';
      readonly unitId: string;
      readonly amount: number;
      readonly hp: number;
      readonly effectiveness: Effectiveness;
      readonly reducedBy: 'armor' | 'barrier' | null;
      /** Damage that doesn't come from the move itself (thrown into water, Retaliate...), or none (invulnerable). */
      readonly cause?: 'splash' | 'retaliate' | 'invulnerable' | 'earthshaker';
    }
  | { readonly kind: 'push'; readonly unitId: string; readonly from: Position; readonly to: Position; readonly dir: Direction; readonly toss?: boolean }
  | {
      readonly kind: 'bump';
      readonly unitId: string;
      readonly at: Position;
      readonly dir: Direction;
      readonly hp: number;
      /** Damage of the knock. */
      readonly amount: number;
      readonly other?: { readonly unitId: string; readonly hp: number };
      /** Building the unit was pushed into; it took the bump damage too. */
      readonly structure?: { readonly structureId: string; readonly hp: number };
    }
  /** A status was applied (or resisted thanks to the unit's type). */
  | { readonly kind: 'status'; readonly unitId: string; readonly status: StatusId; readonly turns: number; readonly immune: boolean }
  /** A building took a direct hit (typeless: base damage). */
  | { readonly kind: 'structure'; readonly structureId: string; readonly amount: number; readonly hp: number }
  /** A unit changed tiles without being pushed. */
  | { readonly kind: 'relocate'; readonly unitId: string; readonly from: Position; readonly to: Position; readonly how: 'dash' | 'leap' | 'swap' | 'teleport' }
  | { readonly kind: 'terrain'; readonly at: Position; readonly terrain: Terrain }
  /** A shield was raised, or broke on a hit it cancelled. */
  | { readonly kind: 'shield'; readonly unitId?: string; readonly structureId?: string; readonly broken: boolean }
  | { readonly kind: 'flip'; readonly unitId: string }
  | { readonly kind: 'embers'; readonly at: Position }
  | { readonly kind: 'buff'; readonly unitId: string; readonly buff: 'invulnerable' | 'dance' };

/** Damage taken when pushed or pulled into water: 1 for Pokémon weak to Water (Fire, Rock, Ground...). */
export const SPLASH_DAMAGE = 1;
/** Rounds lava embers keep glowing. */
export const EMBER_TURNS = 2;
/** Extra damage of Earthshaker when a foe is knocked into a mountain. */
export const EARTHSHAKER_DAMAGE = 1;
/** Damage sent back by Retaliate. */
export const RETALIATE_DAMAGE = 1;

export function splashDamage(state: GameState, unitId: string): number {
  const unit = getUnit(state, unitId);
  if (tileAt(state, unit.pos)?.terrain !== 'water') return 0;
  return typeMultiplier('water', speciesOf(unit.species).types) > 1 ? SPLASH_DAMAGE : 0;
}

export const OPPOSITE: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const SIDEWAYS: Record<Direction, readonly Direction[]> = { up: ['left', 'right'], down: ['left', 'right'], left: ['up', 'down'], right: ['up', 'down'] };

const manhattan = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Direction from `from` to `to` when they share a row or column, else undefined. */
export function lineDirection(from: Position, to: Position): Direction | undefined {
  if (samePos(from, to)) return undefined;
  if (from.x === to.x) return to.y < from.y ? 'up' : 'down';
  if (from.y === to.y) return to.x < from.x ? 'left' : 'right';
  return undefined;
}

/** Tiles in a line from `from` (excluded), up to the board edge or `range` tiles. */
function line(state: GameState, from: Position, dir: Direction, range = Infinity): Position[] {
  const tiles: Position[] = [];
  for (let p = step(from, dir); inBounds(state, p) && tiles.length < range; p = step(p, dir)) tiles.push(p);
  return tiles;
}

const blocks = (state: GameState, p: Position) => !!unitAt(state, p) || isSolid(state, p);

/** First tile in a line holding a unit or an obstacle, else the last tile in reach. */
function firstHit(state: GameState, from: Position, dir: Direction, range?: number): Position | undefined {
  const tiles = line(state, from, dir, range);
  return tiles.find((p) => blocks(state, p)) ?? tiles[tiles.length - 1];
}

/** Tiles the player can click to aim the move. */
export function validTargets(state: GameState, unitId: string, moveId: MoveId): Position[] {
  const unit = getUnit(state, unitId);
  const move = MOVES[moveId];
  switch (move.pattern) {
    case 'melee':
    case 'around':
    case 'cross':
      return DIRECTIONS.map((d) => step(unit.pos, d)).filter((p) => inBounds(state, p));
    case 'projectile':
    case 'pull':
    case 'dash':
      return DIRECTIONS.flatMap((d) => line(state, unit.pos, d, move.range));
    case 'artillery':
      return DIRECTIONS.flatMap((d) => line(state, unit.pos, d, move.range).slice(1));
    case 'self':
      return [unit.pos];
    case 'leap': {
      const range = move.range ?? 4;
      const tiles: Position[] = [];
      for (let y = 0; y < state.height; y++) {
        for (let x = 0; x < state.width; x++) {
          const p = { x, y };
          const d = manhattan(p, unit.pos);
          if (d > 0 && d <= range && !blocks(state, p)) tiles.push(p);
        }
      }
      return tiles;
    }
  }
}

export function isValidTarget(state: GameState, unitId: string, moveId: MoveId, target: Position): boolean {
  return validTargets(state, unitId, moveId).some((p) => samePos(p, target));
}

function damageEffect(move: MoveDef, at: Position, amount = move.damage): Effect {
  return { kind: 'damage', at, amount, source: { type: move.type, category: move.category } };
}

/** Damage, then statuses (while the target still stands on the tile), then the push. */
function hitEffects(move: MoveDef, at: Position, pushDir: Direction | null): Effect[] {
  const effects: Effect[] = [];
  if (move.damage > 0) effects.push(damageEffect(move, at));
  if (move.inflict) effects.push({ kind: 'status', at, status: move.inflict.status, turns: move.inflict.turns });
  if (move.also) effects.push({ kind: 'status', at, status: move.also.status, turns: move.also.turns });
  if (pushDir) effects.push({ kind: 'push', at, dir: pushDir, ...(move.slide ? { far: true } : {}) });
  return effects;
}

/** Contact moves: Retaliate answers them. */
const CONTACT: ReadonlySet<MoveDef['pattern']> = new Set(['melee', 'around', 'dash', 'leap']);

/** Effects of using a move on a target tile, recoil included. Assumes the target is valid. */
export function resolveMove(state: GameState, unitId: string, moveId: MoveId, target: Position): Effect[] {
  const unit = getUnit(state, unitId);
  const move = MOVES[moveId];
  const contact = CONTACT.has(move.pattern);
  const passive = passiveOf(unit.species);
  // Tag every effect with its author; close-combat hits are marked for Retaliate.
  const effects = resolveMoveEffects(state, unitId, moveId, target).map((e): Effect => {
    if (e.kind !== 'damage') return { ...e, by: unitId };
    // Per-target bonuses: Static Charge against paralyzed foes, Guard Dog against threats.
    const victim = unitAt(state, e.at);
    const extra =
      e.amount > 0 && victim && victim.side !== unit.side
        ? (passive === 'static-charge' && statusOf(victim, 'paralyzed') > 0 ? 1 : 0) +
          (passive === 'guard-dog' && threatens(state, victim) ? 1 : 0) +
          (passive === 'pack' && packNearby(state, unit, victim.pos) ? 1 : 0)
        : 0;
    return { ...e, amount: e.amount + extra, by: unitId, contact };
  });
  // Bosses hit wide: every hit also lands on the tiles beside it.
  const all = speciesOf(unit.species).tier ? widen(state, unit, move, target, effects) : effects;
  // Flash Fire: no recoil. Recoil hits the user last, typeless.
  const recoil = passive === 'flash-fire' ? 0 : move.recoil;
  return recoil && all.length ? [...all, { kind: 'damage', at: unit.pos, amount: recoil }] : all;
}

/**
 * Boss attacks are 3 tiles wide: each hit also strikes the two tiles beside it (across the
 * line of fire), with the same damage, statuses and push. Lobs hit the whole cross.
 */
function widen(state: GameState, unit: Unit, move: MoveDef, target: Position, effects: Effect[]): Effect[] {
  const hits = effects.filter((e): e is Extract<Effect, { kind: 'damage' }> => e.kind === 'damage' && !samePos(e.at, unit.pos));
  const taken = new Set(effects.filter((e) => e.kind === 'damage').map((e) => `${e.at.x},${e.at.y}`));
  const extra: Effect[] = [];
  const strike = (hit: Extract<Effect, { kind: 'damage' }>, p: Position, dir: Direction | null) => {
    const k = `${p.x},${p.y}`;
    if (taken.has(k) || !inBounds(state, p) || samePos(p, unit.pos)) return;
    taken.add(k);
    extra.push({ ...hit, at: p });
    if (move.inflict) extra.push({ kind: 'status', at: p, status: move.inflict.status, turns: move.inflict.turns, by: unit.id });
    if (dir && move.push && move.pattern !== 'artillery') extra.push({ kind: 'push', at: p, dir, by: unit.id });
  };
  for (const hit of hits) {
    if (move.pattern === 'artillery') {
      for (const d of DIRECTIONS) strike(hit, step(hit.at, d), null);
      continue;
    }
    const dir = lineDirection(unit.pos, hit.at) ?? lineDirection(unit.pos, target);
    if (!dir) continue;
    for (const side of SIDEWAYS[dir]) strike(hit, step(hit.at, side), dir);
  }
  return [...effects, ...extra];
}

/** Pack Hunter: another pack member of the attacker's side stands next to the target. */
function packNearby(state: GameState, attacker: Unit, at: Position): boolean {
  return state.units.some(
    (u) => u.hp > 0 && u.id !== attacker.id && u.side === attacker.side && passiveOf(u.species) === 'pack' && manhattan(u.pos, at) === 1,
  );
}

/** True if the enemy's telegraphed attack would hit a standing building (Guard Dog). */
function threatens(state: GameState, enemy: Unit): boolean {
  const intent = state.intents?.find((i) => i.unitId === enemy.id);
  if (!intent) return false;
  const at = { x: enemy.pos.x + intent.offset.x, y: enemy.pos.y + intent.offset.y };
  if (!inBounds(state, at)) return false;
  return resolveMoveEffects(state, enemy.id, intent.moveId as MoveId, at).some(
    (e) => e.kind === 'damage' && !unitAt(state, e.at) && (structureAt(state, e.at)?.hp ?? 0) > 0,
  );
}

function resolveMoveEffects(state: GameState, unitId: string, moveId: MoveId, target: Position): Effect[] {
  const unit = getUnit(state, unitId);
  const base = MOVES[moveId];
  const inWater = tileAt(state, unit.pos)?.terrain === 'water';
  // Alpha variants hit 1 harder with every damaging move; so do some talents and passives.
  const signature = movesOf(unit.species)[0]?.id === moveId;
  const bonus =
    (unit.alpha ? 1 : 0) +
    (speciesOf(unit.species).evolvedWild ? EVOLVED_WILD.damage : 0) +
    (signature && unit.talents?.includes('power') ? 1 : 0) +
    (passiveOf(unit.species) === 'torrent' && inWater ? 1 : 0) +
    (passiveOf(unit.species) === 'moxie' ? (unit.kos ?? 0) : 0) +
    (unit.charged ? 1 : 0) -
    // Wading Pokémon without water affinity hit softer (down to 0: the push still happens).
    (inWater && !waterAffinity(unit) ? WADING_MALUS : 0);
  const move = bonus !== 0 && base.damage > 0 ? { ...base, damage: Math.max(0, base.damage + bonus) } : base;

  // Patterns that don't need a straight line.
  if (move.pattern === 'self') return move.buff ? [{ kind: 'buff', at: unit.pos, buff: move.buff }] : [];
  if (move.pattern === 'leap') {
    const landing: Effect = { kind: 'relocate', at: unit.pos, to: target, leap: true };
    const strikes = DIRECTIONS.map((d) => ({ d, p: step(target, d) }))
      .filter(({ p }) => inBounds(state, p) && !samePos(p, unit.pos))
      .flatMap(({ d, p }) => hitEffects(move, p, move.push ? d : null));
    return [landing, ...strikes];
  }
  if (move.pattern === 'cross') {
    return DIRECTIONS.flatMap((d) => {
      const hit = firstHit(state, unit.pos, d, move.range);
      return hit && (unitAt(state, hit) || structureAt(state, hit)) ? hitEffects(move, hit, move.push ? d : null) : [];
    });
  }

  const dir = lineDirection(unit.pos, target);
  if (!dir) return [];
  const effects = patternEffects(state, unit, move, dir, target);
  // Binds are held by the user: tag them so they break when it gets pushed away.
  return move.binds ? effects.map((e) => (e.kind === 'status' ? { ...e, holder: unitId } : e)) : effects;
}

function patternEffects(state: GameState, unit: Unit, move: MoveDef, dir: Direction, target: Position): Effect[] {
  const from = unit.pos;
  switch (move.pattern) {
    case 'melee': {
      if (move.toss) {
        // Over the user's head, onto the tile right behind it.
        const back = OPPOSITE[dir];
        return [...hitEffects(move, target, null), { kind: 'toss', at: target, to: step(from, back), dir: back }];
      }
      const tiles = [target];
      if (move.reach2) tiles.push(step(target, dir));
      if (move.fan) tiles.push(...SIDEWAYS[dir].map((d) => step(target, d)));
      return tiles.filter((p) => inBounds(state, p)).flatMap((p) => hitEffects(move, p, move.push || move.slide ? dir : null));
    }
    case 'projectile': {
      const hit = firstHit(state, from, dir, move.range);
      if (!hit) return [];
      if (move.shield) return [{ kind: 'shield', at: hit }];
      if (move.swap) return unitAt(state, hit) ? [{ kind: 'swap', at: hit }] : [];
      if (move.flip) return unitAt(state, hit) ? [{ kind: 'flip', at: hit }] : [];
      if (move.chain) return chainTiles(state, hit, unit.id).map((p) => damageEffect(move, p));
      if (move.pierce !== undefined && unitAt(state, hit)) {
        // The jet carries on to the next unit or obstacle in the line.
        const second = line(state, hit, dir).find((p) => blocks(state, p));
        const pushes: Effect[] = move.push ? [...(second ? [{ kind: 'push', at: second, dir } as Effect] : []), { kind: 'push', at: hit, dir }] : [];
        return [damageEffect(move, hit), ...(second ? [damageEffect(move, second, move.pierce)] : []), ...pushes];
      }
      return [...hitEffects(move, hit, move.push ? dir : null), ...(move.terrain ? [{ kind: 'terrain', at: hit, terrain: move.terrain } as Effect] : [])];
    }
    case 'pull': {
      const hit = firstHit(state, from, dir, move.range);
      return hit ? hitEffects(move, hit, OPPOSITE[dir]) : [];
    }
    case 'dash': {
      // Charge up to the first unit or obstacle, stop in front of it, and hit it if it is a unit.
      const tiles = line(state, from, dir, move.range);
      const idx = tiles.findIndex((p) => blocks(state, p));
      const stop = idx === -1 ? tiles[tiles.length - 1] : idx > 0 ? tiles[idx - 1] : undefined;
      const effects: Effect[] = stop ? [{ kind: 'relocate', at: from, to: stop }] : [];
      const hit = idx === -1 ? undefined : tiles[idx]!;
      if (hit && unitAt(state, hit)) effects.push(...hitEffects(move, hit, move.push ? dir : null));
      return effects;
    }
    case 'artillery': {
      const effects: Effect[] = move.damage > 0 ? [damageEffect(move, target)] : [];
      if (move.inflict) effects.push({ kind: 'status', at: target, status: move.inflict.status, turns: move.inflict.turns });
      if (move.push) {
        for (const d of DIRECTIONS) {
          const p = step(target, d);
          if (inBounds(state, p)) effects.push({ kind: 'push', at: p, dir: d });
        }
      }
      if (move.terrain) effects.push({ kind: 'terrain', at: target, terrain: move.terrain });
      if (move.embers) effects.push({ kind: 'embers', at: target });
      return effects;
    }
    case 'around':
      return DIRECTIONS.map((d) => ({ d, p: step(from, d) }))
        .filter(({ p }) => inBounds(state, p))
        .flatMap(({ d, p }) => hitEffects(move, p, move.push ? d : null));
    default:
      return [];
  }
}

/** The unit on `start` and every unit connected to it through adjacent units (the user excluded). */
function chainTiles(state: GameState, start: Position, userId: string): Position[] {
  if (!unitAt(state, start)) return [];
  const seen: Position[] = [start];
  for (let i = 0; i < seen.length; i++) {
    for (const d of DIRECTIONS) {
      const p = step(seen[i]!, d);
      const u = unitAt(state, p);
      if (u && u.id !== userId && !seen.some((q) => samePos(q, p))) seen.push(p);
    }
  }
  return seen;
}

/** A free dry tile as far as possible from the unit's opponents (Emergency Exit). */
function safeTile(state: GameState, unit: Unit): Position | undefined {
  const foes = state.units.filter((u) => u.hp > 0 && u.side !== unit.side);
  let best: { p: Position; d: number } | undefined;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const p = { x, y };
      if (blocks(state, p) || tileAt(state, p)?.terrain === 'water') continue;
      const d = foes.length ? Math.min(...foes.map((f) => manhattan(f.pos, p))) : 0;
      if (!best || d > best.d) best = { p, d };
    }
  }
  return best?.p;
}

function setTerrain(state: GameState, at: Position, terrain: Terrain): GameState {
  const tiles = state.tiles.slice();
  tiles[at.y * state.width + at.x] = { terrain };
  return { ...state, tiles };
}

/** XP earned by the Pokémon whose Aqua Ring cancelled a hit (its bubble did the work). */
export const SHIELD_XP = 2;

function rewardShield(state: GameState, casterId: string | undefined): GameState {
  const caster = casterId ? state.units.find((u) => u.id === casterId && u.hp > 0) : undefined;
  return caster ? updateUnit(state, caster.id, { xp: (caster.xp ?? 0) + SHIELD_XP }) : state;
}

/** A Storm Drain Pokémon of `side` next to `pos` that takes the hit instead (not the target itself). */
function drainFor(state: GameState, pos: Position, side: Unit['side'], exceptId?: string): Unit | undefined {
  return state.units.find(
    (u) => u.hp > 0 && u.side === side && u.id !== exceptId && passiveOf(u.species) === 'storm-drain' && manhattan(u.pos, pos) === 1,
  );
}

function bumpEvent(
  s: GameState,
  unitId: string,
  at: Position,
  dir: Direction,
  amount: number,
  outcome: { readonly kind: string; readonly otherId?: string; readonly structureId?: string },
): BattleEvent {
  const other = outcome.kind === 'blocked-by-unit' ? outcome.otherId : undefined;
  const building = outcome.kind === 'blocked-by-structure' ? outcome.structureId : undefined;
  const buildingHp = building ? s.structures!.find((x) => x.id === building)!.hp : 0;
  return {
    kind: 'bump',
    unitId,
    at,
    dir,
    amount,
    hp: getUnit(s, unitId).hp,
    ...(other ? { other: { unitId: other, hp: getUnit(s, other).hp } } : {}),
    ...(building ? { structure: { structureId: building, hp: buildingHp } } : {}),
  };
}

/** Applies effects in order. Each effect hits whoever stands on its tile at that moment. */
export function applyEffects(state: GameState, effects: readonly Effect[]): { state: GameState; events: BattleEvent[] } {
  const events: BattleEvent[] = [];
  let s = state;
  // Units and buildings whose shield cancelled this hit: the rest of the hit misses them too.
  const blocked = new Set<string>();

  for (const e of effects) {
    const by = e.by ? s.units.find((u) => u.id === e.by) : undefined;
    switch (e.kind) {
      case 'terrain': {
        const tile = tileAt(s, e.at);
        if (!tile || tile.terrain === 'rock' || tile.terrain === 'building' || tile.terrain === e.terrain || structureAt(s, e.at)) continue;
        if (e.terrain === 'rock' && unitAt(s, e.at)) continue;
        s = setTerrain(s, e.at, e.terrain);
        events.push({ kind: 'terrain', at: e.at, terrain: e.terrain });
        const wet = unitAt(s, e.at);
        const splash = wet ? splashDamage(s, wet.id) : 0;
        if (wet && splash > 0) {
          s = dealDamage(s, wet.id, splash);
          events.push({ kind: 'damage', unitId: wet.id, amount: splash, hp: getUnit(s, wet.id).hp, effectiveness: 'neutral', reducedBy: null, cause: 'splash' });
        }
        continue;
      }
      case 'embers': {
        if (isSolid(s, e.at) || tileAt(s, e.at)?.terrain === 'water') continue;
        s = { ...s, embers: [...(s.embers ?? []).filter((x) => !samePos(x.pos, e.at)), { pos: e.at, turns: EMBER_TURNS }] };
        events.push({ kind: 'embers', at: e.at });
        continue;
      }
      case 'relocate': {
        const mover = unitAt(s, e.at);
        if (!mover || blocks(s, e.to)) continue;
        s = updateUnit(s, mover.id, { pos: e.to });
        events.push({ kind: 'relocate', unitId: mover.id, from: e.at, to: e.to, how: e.leap ? 'leap' : 'dash' });
        continue;
      }
      case 'buff': {
        const u = unitAt(s, e.at);
        if (!u) continue;
        s = updateUnit(s, u.id, e.buff === 'invulnerable' ? { invulnerable: true } : { charged: true, danceMove: true });
        events.push({ kind: 'buff', unitId: u.id, buff: e.buff });
        continue;
      }
      case 'swap': {
        const other = unitAt(s, e.at);
        if (!by || !other || other.id === by.id) continue;
        s = updateUnit(updateUnit(s, by.id, { pos: other.pos }), other.id, { pos: by.pos });
        events.push({ kind: 'relocate', unitId: by.id, from: by.pos, to: other.pos, how: 'swap' });
        events.push({ kind: 'relocate', unitId: other.id, from: other.pos, to: by.pos, how: 'swap' });
        continue;
      }
      case 'flip': {
        const other = unitAt(s, e.at);
        if (!by || !other || other.side === by.side) continue;
        s = { ...s, intents: (s.intents ?? []).map((i) => (i.unitId === other.id ? { ...i, offset: { x: -i.offset.x || 0, y: -i.offset.y || 0 } } : i)) };
        events.push({ kind: 'flip', unitId: other.id });
        continue;
      }
      case 'shield': {
        const u = unitAt(s, e.at);
        if (u) {
          if (by && u.side !== by.side) continue;
          s = updateUnit(s, u.id, { shielded: true, ...(by ? { shieldedBy: by.id } : {}) });
          events.push({ kind: 'shield', unitId: u.id, broken: false });
          continue;
        }
        const b = structureAt(s, e.at);
        if (b && b.hp > 0) {
          s = { ...s, structures: s.structures!.map((x) => (x.id === b.id ? { ...x, shielded: true, ...(by ? { shieldedBy: by.id } : {}) } : x)) };
          events.push({ kind: 'shield', structureId: b.id, broken: false });
        }
        continue;
      }
      default:
        break;
    }

    let target = unitAt(s, e.at);
    if (!target) {
      const building = e.kind === 'damage' ? structureAt(s, e.at) : undefined;
      if (e.kind !== 'damage' || !building || building.hp <= 0 || blocked.has(building.id)) continue;
      const hostile = by?.side === 'wild';
      if (building.shielded && hostile) {
        blocked.add(building.id);
        s = rewardShield({ ...s, structures: s.structures!.map((x) => (x.id === building.id ? { ...x, shielded: false } : x)) }, building.shieldedBy);
        events.push({ kind: 'shield', structureId: building.id, broken: true });
        continue;
      }
      // Storm Drain: a Pokémon next to the building takes the hit instead.
      const drain = hostile ? drainFor(s, building.pos, 'player') : undefined;
      if (!drain) {
        const hit = damageStructure(s, building.id, e.amount);
        s = hit.state;
        events.push({ kind: 'structure', structureId: building.id, amount: hit.lost, hp: building.hp - hit.lost });
        continue;
      }
      target = drain;
    }
    if (blocked.has(target.id)) continue;
    const hostile = !!by && by.side !== target.side;
    if (target.shielded && hostile) {
      blocked.add(target.id);
      s = rewardShield(updateUnit(s, target.id, { shielded: false }), target.shieldedBy);
      events.push({ kind: 'shield', unitId: target.id, broken: true });
      continue;
    }

    if (e.kind === 'damage') {
      // Storm Drain: an adjacent ally with it takes the hit instead.
      if (hostile) target = drainFor(s, target.pos, target.side, target.id) ?? target;
      const calc = target.invulnerable
        ? { amount: 0, effectiveness: 'neutral' as const, reducedBy: null }
        : e.source
          ? computeDamage(e.amount, e.source, target.species, target.talents?.includes('thick-skin'))
          : { amount: e.amount, effectiveness: 'neutral' as const, reducedBy: null };
      // Emergency Exit: once per battle, a knock-out blow makes it teleport away instead.
      if (hostile && calc.amount > 0 && calc.amount >= target.hp && passiveOf(target.species) === 'emergency-exit' && !target.exitUsed) {
        const to = safeTile(s, target);
        if (to) {
          s = updateUnit(s, target.id, { pos: to, exitUsed: true });
          events.push({ kind: 'relocate', unitId: target.id, from: target.pos, to, how: 'teleport' });
          continue;
        }
      }
      s = dealDamage(s, target.id, calc.amount);
      events.push({
        kind: 'damage',
        unitId: target.id,
        amount: calc.amount,
        hp: getUnit(s, target.id).hp,
        effectiveness: calc.effectiveness,
        reducedBy: calc.reducedBy,
        ...(target.invulnerable ? { cause: 'invulnerable' as const } : {}),
      });
      const victim = getUnit(s, target.id);
      // Moxie counts the knock-outs.
      if (hostile && by && victim.hp <= 0 && calc.amount > 0) s = updateUnit(s, by.id, { kos: (getUnit(s, by.id).kos ?? 0) + 1 });
      // Retaliate: a close-combat hit is answered with 1 damage, if the victim is still standing.
      const attacker = by ? getUnit(s, by.id) : undefined;
      if (e.contact && attacker && attacker.hp > 0 && hostile && calc.amount > 0 && victim.hp > 0 && passiveOf(victim.species) === 'retaliate') {
        s = dealDamage(s, attacker.id, RETALIATE_DAMAGE);
        events.push({ kind: 'damage', unitId: attacker.id, amount: RETALIATE_DAMAGE, hp: getUnit(s, attacker.id).hp, effectiveness: 'neutral', reducedBy: null, cause: 'retaliate' });
      }
      continue;
    }
    if (e.kind === 'status') {
      const applied = applyStatus(s, target.id, e.status, e.turns);
      s = applied.state;
      if (e.holder && !applied.immune) s = updateUnit(s, target.id, { boundBy: e.holder });
      events.push({ kind: 'status', unitId: target.id, status: e.status, turns: e.turns, immune: applied.immune });
      continue;
    }
    if (e.kind !== 'push' && e.kind !== 'toss') continue;

    const bump = BUMP_DAMAGE;
    const from = target.pos;
    let result = e.kind === 'toss' ? displace(s, target.id, e.to, bump) : push(s, target.id, e.dir, bump);
    // Roar: keep sliding until something stops it.
    let stoppedAt: Position | undefined;
    while (e.kind === 'push' && e.far && result.outcome.kind === 'moved') {
      const next = push(result.state, target.id, e.dir, bump);
      if (next.outcome.kind === 'moved') {
        result = next;
        continue;
      }
      stoppedAt = getUnit(result.state, target.id).pos;
      events.push({ kind: 'push', unitId: target.id, from, to: stoppedAt, dir: e.dir });
      s = next.state;
      if (next.outcome.kind !== 'immovable' && next.outcome.kind !== 'blocked-by-edge') events.push(bumpEvent(s, target.id, stoppedAt, e.dir, bump, next.outcome));
      break;
    }
    if (stoppedAt) continue;
    s = result.state;
    if (result.outcome.kind === 'immovable' || result.outcome.kind === 'blocked-by-edge') continue;
    if (result.outcome.kind === 'moved') {
      const to = getUnit(s, target.id).pos;
      events.push({ kind: 'push', unitId: target.id, from, to, dir: e.dir, ...(e.kind === 'toss' ? { toss: true } : {}) });
      // Thrown into water: Pokémon weak to Water take a splash of damage.
      const splash = splashDamage(s, target.id);
      if (splash > 0) {
        s = dealDamage(s, target.id, splash);
        events.push({ kind: 'damage', unitId: target.id, amount: splash, hp: getUnit(s, target.id).hp, effectiveness: 'neutral', reducedBy: null, cause: 'splash' });
      }
    } else {
      events.push(bumpEvent(s, target.id, from, e.dir, bump, result.outcome));
      // Earthshaker: a foe knocked into a mountain takes 1 more damage.
      if (result.outcome.kind === 'blocked-by-terrain' && hostile && by && passiveOf(by.species) === 'earthshaker' && getUnit(s, target.id).hp > 0) {
        s = dealDamage(s, target.id, EARTHSHAKER_DAMAGE);
        events.push({ kind: 'damage', unitId: target.id, amount: EARTHSHAKER_DAMAGE, hp: getUnit(s, target.id).hp, effectiveness: 'neutral', reducedBy: null, cause: 'earthshaker' });
      }
    }
  }
  // Wildfire: burned foes that fainted spread their flames.
  const fire = spreadWildfire(s);
  s = fire.state;
  for (const b of fire.burned) events.push({ kind: 'status', unitId: b.unitId, status: 'burn', turns: b.turns, immune: b.immune });
  return { state: checkRescue(releaseBinds(s)), events };
}

export function canAct(state: GameState, unitId: string): boolean {
  const unit = getUnit(state, unitId);
  return !unit.acted && unit.hp > 0 && canAttackWith(unit);
}

/** Uses a move: resolves and applies its effects, then marks the user as done for the turn. */
export function useMove(
  state: GameState,
  unitId: string,
  moveId: MoveId,
  target: Position,
): { state: GameState; events: BattleEvent[]; effects: Effect[]; xpGained: number } {
  if (!canAct(state, unitId)) throw new Error(`Unit ${unitId} cannot act`);
  // Player Pokémon can only use the moves they have learned.
  const user = getUnit(state, unitId);
  if (user.moveSlots !== undefined && !knownMoves(user).some((m) => m.id === moveId)) throw new Error(`Unit ${unitId} does not know ${moveId}`);
  if (!isValidTarget(state, unitId, moveId, target)) throw new Error(`Invalid target for ${moveId}`);
  const move = MOVES[moveId];
  const effects = resolveMove(state, unitId, moveId, target);
  const result = applyEffects(state, effects);
  // Adaptability: 50% more XP.
  const earned = xpFromEvents(state, result.state, unitId, result.events);
  const xpGained = passiveOf(user.species) === 'adaptability' ? Math.ceil(earned * 1.5) : earned;
  const after = getUnit(result.state, unitId);
  // Outrage: knocking a foe out lets it attack again.
  const knockedOut = result.events.some((e) => e.kind === 'damage' && e.hp <= 0 && getUnit(state, e.unitId).side !== user.side && getUnit(state, e.unitId).hp > 0);
  const again = !!move.rampage && knockedOut;
  // Volt Switch may keep walking after attacking; everyone else is done moving.
  const voltSwitch = passiveOf(user.species) === 'volt-switch';
  return {
    ...result,
    effects,
    xpGained,
    state: updateUnit(result.state, unitId, {
      acted: !again,
      moved: voltSwitch ? !!after.moved : true,
      xp: (after.xp ?? 0) + xpGained,
      // Dragon Dance's power is spent on the next damaging move.
      ...(move.damage > 0 && user.charged ? { charged: false } : {}),
    }),
  };
}
