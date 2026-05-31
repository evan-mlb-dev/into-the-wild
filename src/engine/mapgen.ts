import { DIRECTIONS, isSolid, samePos, step } from './grid';
import { ALPHA_THREAT, ARCHETYPES } from './archetypes';
import { speciesOf, WILD_SPECIES } from './species';
import type { GameState, Position, Reinforcement, Structure, Terrain, Tile, Unit } from './types';

/**
 * Seeded random mission generator. Keeps every map coherent and comparably hard:
 * - layout: one pond (sometimes a second, small one), a few tall-grass patches;
 * - the village sits in the south-west, away from the north/east edges where wild Pokémon arrive;
 * - every walkable tile stays reachable, buildings are spaced out;
 * - enemy strength follows a fixed threat budget (species threat comes from its archetype),
 *   waves mix close-range and ranged archetypes, at most one alpha shows up late,
 *   and every reinforcement lands before the last turn.
 */

const SIZE = 8;
const MAX_TURNS = 5;
const SQUAD = ['machop', 'squirtle', 'bulbasaur'] as const;
/** Threat present at the start, and threat arriving as reinforcements over the mission. */
const START_THREAT = { min: 5, max: 7 };
const REINFORCEMENT_THREAT = { min: 10, max: 13 };
/** Artillery is hard to answer: cap it per mission. */
const MAX_ARTILLERY = 2;
/** Earliest turn an alpha may be announced, and its chance to appear. */
const ALPHA_FROM_TURN = 2;
const ALPHA_CHANCE = 0.5;
const threatOf = (species: string) => speciesOf(species).threat;
const rangeOf = (species: string) => ARCHETYPES[speciesOf(species).archetype].range;
const MIN_THREAT = Math.min(...WILD_SPECIES.map(threatOf));
/** Total building HP: close to the trust pool, so losing most of the village loses the run. */
const BUILDING_HP = { min: 5, max: 7 };

/** mulberry32: small, fast, seedable PRNG. */
export function createRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (p: number) => next() < p,
    shuffle: <T>(items: readonly T[]): T[] => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}
type Rng = ReturnType<typeof createRng>;

const all = (): Position[] => Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) }));
const inside = (p: Position) => p.x >= 0 && p.y >= 0 && p.x < SIZE && p.y < SIZE;
const idx = (p: Position) => p.y * SIZE + p.x;
const manhattan = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** North rows and east column: where wild Pokémon come from. */
export const SPAWN_ZONE: readonly Position[] = all().filter((p) => p.y <= 1 || p.x === SIZE - 1);
const inSpawnZone = (p: Position) => SPAWN_ZONE.some((z) => samePos(z, p));
/** South-west quarter-ish, at least one tile away from the spawn zone. */
const villageArea = (p: Position) => p.y >= 3 && p.x <= SIZE - 3;

/** Grows a blob of `size` tiles from `start` over tiles accepted by `ok`. */
function blob(rng: Rng, start: Position, size: number, ok: (p: Position) => boolean): Position[] {
  const out = [start];
  while (out.length < size) {
    const frontier = out
      .flatMap((p) => DIRECTIONS.map((d) => step(p, d)))
      .filter((p) => inside(p) && ok(p) && !out.some((q) => samePos(p, q)));
    if (frontier.length === 0) break;
    out.push(rng.pick(frontier));
  }
  return out;
}

function terrainLayout(rng: Rng): Terrain[] {
  const terrain: Terrain[] = Array.from({ length: SIZE * SIZE }, () => 'plain');
  const free = (p: Position) => terrain[idx(p)] === 'plain';
  // One pond in the middle of the map, sometimes a small second one.
  const pond = blob(rng, { x: rng.int(2, 5), y: rng.int(2, 5) }, rng.int(3, 6), free);
  for (const p of pond) terrain[idx(p)] = 'water';
  if (rng.chance(0.35)) {
    for (const p of blob(rng, { x: rng.int(0, 7), y: rng.int(2, 7) }, 2, free)) terrain[idx(p)] = 'water';
  }
  // Tall grass patches.
  for (let i = 0, n = rng.int(2, 3); i < n; i++) {
    for (const p of blob(rng, { x: rng.int(0, 7), y: rng.int(0, 7) }, rng.int(3, 5), free)) terrain[idx(p)] = 'grass';
  }
  return terrain;
}

function placeVillage(rng: Rng, terrain: Terrain[]): Structure[] {
  const structures: Structure[] = [];
  const targetHp = rng.int(BUILDING_HP.min, BUILDING_HP.max);
  let hp = 0;
  const candidates = rng.shuffle(all().filter((p) => villageArea(p) && terrain[idx(p)] !== 'water'));
  for (const pos of candidates) {
    if (hp >= targetHp) break;
    // Spread houses out so the village can't be walled off or hit twice by one blow.
    if (structures.some((s) => manhattan(s.pos, pos) < 2)) continue;
    const manor = structures.every((s) => s.kind !== 'manor') && targetHp - hp >= 2 && rng.chance(0.5);
    const maxHp = manor ? 2 : 1;
    structures.push({ id: `s${structures.length + 1}`, kind: manor ? 'manor' : 'house', pos, hp: maxHp, maxHp });
    terrain[idx(pos)] = 'plain';
    hp += maxHp;
  }
  return structures;
}

/** True if every walkable tile can be reached from every other one. */
function connected(state: GameState): boolean {
  const walkable = all().filter((p) => !isSolid(state, p));
  if (walkable.length === 0) return false;
  const seen = new Set([idx(walkable[0]!)]);
  const queue = [walkable[0]!];
  while (queue.length) {
    const p = queue.shift()!;
    for (const d of DIRECTIONS) {
      const q = step(p, d);
      if (inside(q) && !isSolid(state, q) && !seen.has(idx(q))) {
        seen.add(idx(q));
        queue.push(q);
      }
    }
  }
  return seen.size === walkable.length;
}

/**
 * Picks wild species within a threat budget. The first picks guarantee a close-range and a
 * ranged archetype; artillery stays capped across the mission (`artilleryUsed` so far).
 */
function pickWild(rng: Rng, budget: number, artilleryUsed: number): string[] {
  const species: string[] = [];
  let left = budget;
  let artillery = artilleryUsed;
  while (left >= MIN_THREAT) {
    const has = (range: 'melee' | 'ranged') => species.some((s) => rangeOf(s) === range);
    const affordable = WILD_SPECIES.filter(
      (s) => threatOf(s) <= left && (speciesOf(s).archetype !== 'artillery' || artillery < MAX_ARTILLERY),
    );
    const needed = !has('melee') ? 'melee' : !has('ranged') ? 'ranged' : null;
    const preferred = needed ? affordable.filter((s) => rangeOf(s) === needed) : affordable;
    const pool = preferred.length ? preferred : affordable;
    if (pool.length === 0) break;
    const s = rng.pick(pool);
    species.push(s);
    left -= threatOf(s);
    if (speciesOf(s).archetype === 'artillery') artillery++;
  }
  return species;
}

function attempt(seed: number, tries: number): GameState | null {
  const rng = createRng(seed * 7919 + tries);
  const terrain = terrainLayout(rng);
  const structures = placeVillage(rng, terrain);
  const tiles: Tile[] = terrain.map((t) => ({ terrain: t }));
  const blocked = (p: Position) =>
    terrain[idx(p)] === 'water' || structures.some((s) => samePos(s.pos, p));

  // Squad starts around the village, out of the spawn zone.
  const units: Unit[] = [];
  const taken = (p: Position) => blocked(p) || units.some((u) => samePos(u.pos, p));
  const squadTiles = rng.shuffle(all().filter((p) => p.y >= 3 && p.y <= 6 && p.x >= 1 && p.x <= 6));
  for (const species of SQUAD) {
    const pos = squadTiles.find((p) => !taken(p));
    if (!pos) return null;
    const def = speciesOf(species);
    units.push({ id: `p${units.length + 1}`, species, side: 'player', pos, hp: def.hp, maxHp: def.hp, movement: def.movement, xp: 0 });
  }

  // Opening wild Pokémon in the spawn zone, not right next to the squad.
  const startWild = pickWild(rng, rng.int(START_THREAT.min, START_THREAT.max), 0);
  const wildTiles = rng.shuffle(SPAWN_ZONE.filter((p) => !taken(p)));
  startWild.forEach((species, i) => {
    const pos = wildTiles.find((p) => !taken(p) && units.every((u) => u.side === 'wild' || manhattan(u.pos, p) > 2));
    if (!pos) return;
    const def = speciesOf(species);
    units.push({ id: `w${i + 1}`, species, side: 'wild', pos, hp: def.hp, maxHp: def.hp, movement: def.movement });
  });
  if (!units.some((u) => u.side === 'wild')) return null;

  // Reinforcements spread over the turns (at most 2 announced per turn); each emerges before the end.
  // A late alpha may take part of the budget.
  let reinforcementBudget = rng.int(REINFORCEMENT_THREAT.min, REINFORCEMENT_THREAT.max);
  const withAlpha = rng.chance(ALPHA_CHANCE);
  if (withAlpha) reinforcementBudget -= ALPHA_THREAT;
  const artilleryAtStart = startWild.filter((s) => speciesOf(s).archetype === 'artillery').length;
  const perTurn = new Map<number, number>();
  const reinforcements: Reinforcement[] = pickWild(rng, reinforcementBudget, artilleryAtStart)
    .map((species) => {
      let turn = rng.int(0, MAX_TURNS - 2);
      for (let i = 0; (perTurn.get(turn) ?? 0) >= 2 && i < MAX_TURNS; i++) turn = (turn + 1) % (MAX_TURNS - 1);
      perTurn.set(turn, (perTurn.get(turn) ?? 0) + 1);
      const delay = Math.min(rng.int(1, 2), MAX_TURNS - 1 - turn);
      return { turn, species, delay: Math.max(1, delay) };
    })
    .sort((a, b) => a.turn - b.turn);
  if (withAlpha) {
    const late = reinforcements.filter((r) => r.turn >= ALPHA_FROM_TURN);
    const chosen = late.length ? rng.pick(late) : undefined;
    if (chosen) reinforcements[reinforcements.indexOf(chosen)] = { ...chosen, alpha: true };
  }

  const state: GameState = {
    width: SIZE,
    height: SIZE,
    tiles,
    units,
    structures,
    trust: 5,
    maxTrust: 7,
    turn: 0,
    maxTurns: MAX_TURNS,
    spawnZone: SPAWN_ZONE,
    reinforcements,
  };
  return connected(state) ? state : null;
}

/** A random but reproducible mission for `seed`. */
export function generateMission(seed: number): GameState {
  for (let tries = 0; tries < 50; tries++) {
    const state = attempt(seed, tries);
    if (state) return state;
  }
  throw new Error(`Could not generate a valid mission for seed ${seed}`);
}

export const _internals = {
  inSpawnZone,
  villageArea,
  connected,
  threatOf,
  rangeOf,
  START_THREAT,
  REINFORCEMENT_THREAT,
  BUILDING_HP,
  MAX_TURNS,
  MAX_ARTILLERY,
  ALPHA_FROM_TURN,
};
