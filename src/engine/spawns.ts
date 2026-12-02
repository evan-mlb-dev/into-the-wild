import { bumpTally } from './objectives';
import { dealDamage } from './damage';
import { getUnit, isSolid, samePos, tileAt, unitAt } from './grid';
import { speciesOf } from './species';
import type { GameState, Position, Spawn, Unit } from './types';

/** Damage taken by a unit standing on a spawn tile when the wild Pokémon tries to emerge. */
export const BLOCK_DAMAGE = 1;

export type SpawnResult =
  | { readonly kind: 'emerged'; readonly spawn: Spawn; readonly unitId: string }
  | { readonly kind: 'blocked'; readonly spawn: Spawn; readonly blockerId: string; readonly hp: number };

export function spawnAt(state: GameState, pos: Position): Spawn | undefined {
  return state.spawns?.find((s) => samePos(s.pos, pos));
}

/**
 * Counts every announced spawn down by one turn. Spawns reaching 0 emerge as wild units
 * (they act in this same enemy phase); a unit standing on the tile blocks the emergence
 * and takes BLOCK_DAMAGE instead.
 */
export function advanceSpawns(state: GameState): { state: GameState; results: SpawnResult[] } {
  let s: GameState = state;
  const results: SpawnResult[] = [];
  const remaining: Spawn[] = [];
  let nextId = state.nextSpawnId ?? 1;

  for (const spawn of state.spawns ?? []) {
    const turnsLeft = spawn.turnsLeft - 1;
    if (turnsLeft > 0) {
      remaining.push({ ...spawn, turnsLeft });
      continue;
    }
    const blocker = unitAt(s, spawn.pos);
    if (blocker) {
      s = dealDamage(s, blocker.id, BLOCK_DAMAGE);
      // "Block the arrivals" objective: only the squad's blocks count.
      if (blocker.side === 'player') s = bumpTally(s, (t) => ({ blocked: t.blocked + 1 }));
      results.push({ kind: 'blocked', spawn, blockerId: blocker.id, hp: getUnit(s, blocker.id).hp });
      continue;
    }
    const def = speciesOf(spawn.species);
    const hp = def.hp + (spawn.alpha ? 1 : 0);
    const unit: Unit = {
      id: `wild-${nextId++}`,
      species: spawn.species,
      side: 'wild',
      pos: spawn.pos,
      hp,
      maxHp: hp,
      movement: def.movement,
      ...(spawn.alpha ? { alpha: true } : {}),
    };
    s = { ...s, units: [...s.units, unit] };
    results.push({ kind: 'emerged', spawn, unitId: unit.id });
  }
  return { state: { ...s, spawns: remaining, nextSpawnId: nextId }, results };
}

/** Small deterministic hash so spawn placement is reproducible. */
function hash(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/** Free tiles where a new spawn could be announced. */
export function spawnCandidates(state: GameState): Position[] {
  const zone =
    state.spawnZone ??
    Array.from({ length: state.width * state.height }, (_, i) => ({ x: i % state.width, y: Math.floor(i / state.width) }));
  return zone.filter(
    (p) => !isSolid(state, p) && tileAt(state, p)?.terrain !== 'water' && !unitAt(state, p) && !spawnAt(state, p),
  );
}

/** Announces the reinforcements scheduled after the turn that just ended. */
export function announceSpawns(state: GameState): { state: GameState; announced: Spawn[] } {
  const turn = state.turn ?? 0;
  let s = state;
  const announced: Spawn[] = [];
  let nextId = state.nextSpawnId ?? 1;
  (state.reinforcements ?? [])
    .filter((r) => r.turn === turn)
    .forEach((r, i) => {
      const candidates = spawnCandidates(s);
      if (candidates.length === 0) return;
      const pos = candidates[hash(turn * 97 + i * 13 + nextId) % candidates.length]!;
      const spawn: Spawn = {
        id: `spawn-${nextId++}`,
        species: r.species,
        pos,
        turnsLeft: Math.max(1, r.delay),
        ...(r.alpha ? { alpha: true } : {}),
      };
      announced.push(spawn);
      s = { ...s, spawns: [...(s.spawns ?? []), spawn], nextSpawnId: nextId };
    });
  return { state: s, announced };
}

/** Starts the next player turn: bumps the turn counter. */
export function nextTurn(state: GameState): GameState {
  return { ...state, turn: (state.turn ?? 0) + 1 };
}

export type MissionOutcome = 'victory' | 'defeat' | null;

/**
 * Defeat when the squad is wiped out or trust hits 0. Victory once the last turn has been
 * survived (`turnSurvived`: checked after the enemy attacks), or earlier if no wild Pokémon
 * is left, announced, or still scheduled.
 */
export function missionOutcome(state: GameState, turnSurvived = false): MissionOutcome {
  const alive = (side: 'player' | 'wild') => state.units.some((u) => u.side === side && u.hp > 0);
  if (!alive('player')) return 'defeat';
  if (state.maxTrust !== undefined && (state.trust ?? 0) <= 0) return 'defeat';
  if (state.bossId) {
    const boss = state.units.find((u) => u.id === state.bossId);
    if (!boss || boss.hp <= 0) return 'victory';
  }
  const turn = state.turn ?? 0;
  if (turnSurvived && state.maxTurns !== undefined && turn >= state.maxTurns) return 'victory';
  const moreComing = (state.spawns?.length ?? 0) > 0 || (state.reinforcements ?? []).some((r) => r.turn >= turn);
  if (!alive('wild') && !moreComing) return 'victory';
  return null;
}

/**
 * When no wild Pokémon is left on the board but more are coming, don't make the player wait:
 * announced spawns are set to emerge now, or, if none is announced, the next scheduled group is
 * announced and set to emerge now. Run `advanceSpawns` afterwards to make them appear.
 */
export function hurryReinforcements(state: GameState): GameState {
  if (state.units.some((u) => u.side === 'wild' && u.hp > 0)) return state;
  if ((state.spawns?.length ?? 0) > 0) return { ...state, spawns: state.spawns!.map((s) => ({ ...s, turnsLeft: 1 })) };
  const turn = state.turn ?? 0;
  const future = (state.reinforcements ?? []).filter((r) => r.turn > turn);
  if (future.length === 0) return state;
  const next = Math.min(...future.map((r) => r.turn));
  const batch = future.filter((r) => r.turn === next).map((r) => ({ ...r, turn }));
  const rest = (state.reinforcements ?? []).filter((r) => r.turn !== next);
  const announced = announceSpawns({ ...state, reinforcements: batch }).state;
  return { ...announced, reinforcements: rest, spawns: (announced.spawns ?? []).map((s) => ({ ...s, turnsLeft: 1 })) };
}
