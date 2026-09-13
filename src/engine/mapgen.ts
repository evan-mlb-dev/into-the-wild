import { DIRECTIONS, isSolid, samePos, step } from './grid';
import { ARCHETYPES } from './archetypes';
import { DEFAULT_SQUAD, memberMaxHp, memberMoveSlots, memberMovement, type BoxEntry } from './pc';
import { regionOf, type RegionId } from './regions';
import { speciesOf, WILD_EVOLUTIONS } from './species';
import type { Arena, GameState, Position, Reinforcement, Structure, Terrain, Tile, Unit } from './types';

/**
 * Seeded random mission generator. Keeps every map coherent and comparably hard:
 * - layout: one pond (sometimes a second, small one), a few tall-grass patches;
 * - the village sits in the south-west, away from the north/east edges where wild Pokémon arrive;
 * - every walkable tile stays reachable, buildings are spaced out;
 * - enemy strength follows a fixed threat budget (species threat comes from its archetype),
 *   waves mix close-range and ranged archetypes, evolved wild Pokémon show up more along the route,
 *   and every reinforcement lands before the last turn.
 */

const SIZE = 8;
const MAX_TURNS = 5;
/** Threat present at the start, and threat arriving as reinforcements over the mission. */
const START_THREAT = { min: 4, max: 6 };
const REINFORCEMENT_THREAT = { min: 8, max: 10 };
/** Artillery is hard to answer: cap it per mission. */
const MAX_ARTILLERY = 2;
/** Chance per difficulty step that a wild Pokémon comes evolved. */
const EVOLVE_PER_FLOOR = 0.08;
/** Chance from the very first battle. */
const EVOLVE_BASE = 0.2;
const threatOf = (species: string) => speciesOf(species).threat;
const rangeOf = (species: string) => ARCHETYPES[speciesOf(species).archetype].range;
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
export const SPAWN_ZONE: readonly Position[] = all().filter((p) => p.y <= 1 || (p.x === SIZE - 1 && p.y <= 3));
const inSpawnZone = (p: Position) => SPAWN_ZONE.some((z) => samePos(z, p));
/** Deployment zone: the whole southern half, opposite the north spawn edge. */
export const DEPLOY_ZONE: readonly Position[] = all().filter((p) => p.y >= SIZE - 4);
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

/** At most this many escorts arrive during a themed boss fight. */
const ARENA_REINFORCEMENTS = 4;

/**
 * Themed boss fights: their arena, the only wild species escorting the boss, and how much of
 * the usual opening budget they get (the boss alone halves it).
 */
export const BOSS_ARENAS: Readonly<
  Record<string, { readonly arena: Arena; readonly escorts: readonly string[]; readonly opening: number; readonly village?: { readonly min: number; readonly max: number } }>
> = {
  // One Geodude at most to open with, and only a small miners' hamlet in the cave: they shell buildings hard.
  golem: { arena: 'cave', escorts: ['geodude'], opening: 1, village: { min: 2, max: 3 } },
  gyarados: { arena: 'pond', escorts: ['magikarp'], opening: 1 },
};

function terrainLayout(rng: Rng, arena?: Arena): Terrain[] {
  const terrain: Terrain[] = Array.from({ length: SIZE * SIZE }, () => 'plain');
  const free = (p: Position) => terrain[idx(p)] === 'plain';
  // A cave: bare rock floor, no water nor grass (pillars come with the mountains).
  if (arena === 'cave') return terrain;
  if (arena === 'pond') {
    // A big pond fills the middle, reeds all around.
    for (const p of blob(rng, { x: rng.int(3, 4), y: rng.int(3, 4) }, rng.int(11, 15), free)) terrain[idx(p)] = 'water';
    for (let i = 0, n = rng.int(3, 4); i < n; i++) {
      for (const p of blob(rng, { x: rng.int(0, 7), y: rng.int(0, 7) }, rng.int(3, 4), free)) terrain[idx(p)] = 'grass';
    }
    return terrain;
  }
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

/** Impassable mountain ranges hugging the board's edges and corners, in small groups. */
function placeMountains(rng: Rng, terrain: Terrain[], arena?: Arena): void {
  const edge = (p: Position) => p.x === 0 || p.y === 0 || p.x === SIZE - 1 || p.y === SIZE - 1;
  const nearEdge = (p: Position) => p.x <= 1 || p.y <= 1 || p.x >= SIZE - 2 || p.y >= SIZE - 2;
  if (arena === 'cave') {
    // Rock pillars scattered across the cave floor, away from the squad's side.
    for (let i = 0, n = rng.int(2, 3); i < n; i++) {
      const p = { x: rng.int(1, 6), y: rng.int(1, 4) };
      if (terrain[idx(p)] === 'plain') terrain[idx(p)] = 'rock';
    }
  }
  for (let i = 0, n = arena === 'cave' ? rng.int(3, 4) : rng.int(2, 3); i < n; i++) {
    const seeds = all().filter((p) => edge(p) && terrain[idx(p)] === 'plain');
    if (!seeds.length) return;
    // Corners first: ranges usually sit at the extremities.
    const corners = seeds.filter((p) => (p.x === 0 || p.x === SIZE - 1) && (p.y === 0 || p.y === SIZE - 1));
    const start = corners.length && rng.chance(0.6) ? rng.pick(corners) : rng.pick(seeds);
    for (const p of blob(rng, start, rng.int(2, 4), (q) => nearEdge(q) && terrain[idx(q)] !== 'water')) terrain[idx(p)] = 'rock';
  }
}

function placeVillage(rng: Rng, terrain: Terrain[], budget: { readonly min: number; readonly max: number } = BUILDING_HP): Structure[] {
  const structures: Structure[] = [];
  const targetHp = rng.int(budget.min, budget.max);
  let hp = 0;
  const open = all().filter((p) => villageArea(p) && terrain[idx(p)] !== 'water' && terrain[idx(p)] !== 'rock');
  if (!open.length) return structures;
  // Houses gather around a village center, closest first (with a little jitter).
  const center = rng.pick(open);
  const candidates = open
    .map((p) => ({ p, d: manhattan(p, center) + rng.next() * 1.5 }))
    .sort((a, b) => a.d - b.d)
    .map((c) => c.p);
  for (const pos of candidates) {
    if (hp >= targetHp) break;
    // Side by side is fine, but never diagonal: diagonal pairs form pockets with the edge or water.
    if (structures.some((s) => Math.abs(s.pos.x - pos.x) === 1 && Math.abs(s.pos.y - pos.y) === 1)) continue;
    // Never three in a row: keeps lanes through the village.
    if (structures.filter((s) => manhattan(s.pos, pos) === 1).length >= 2) continue;
    const manor = structures.every((s) => s.kind !== 'manor') && targetHp - hp >= 2 && rng.chance(0.5);
    const maxHp = manor ? 2 : 1;
    structures.push({ id: `s${structures.length + 1}`, kind: manor ? 'manor' : 'house', pos, hp: maxHp, maxHp });
    terrain[idx(pos)] = 'plain';
    hp += maxHp;
  }
  return structures;
}

/** True if every walkable tile can be reached from every other one. */
/** No cul-de-sac: every walkable tile has at least two walkable neighbors. */
function noDeadEnds(state: GameState): boolean {
  return all()
    .filter((p) => !isSolid(state, p))
    .every((p) => DIRECTIONS.map((d) => step(p, d)).filter((q) => inside(q) && !isSolid(state, q)).length >= 2);
}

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

/** Roles a mission's wild pool is built from, in order: a close-range one, a ranged one, then a wild card. */
const CLOSE = ['brawler', 'skirmisher'];
const RANGED = ['shooter', 'artillery'];

/**
 * The few species met in one mission (3, sometimes 4), so each fight has a readable cast:
 * a close-range Pokémon, a ranged one, then species of archetypes not yet in the pool.
 * Weighted by rarity, so rare species (Voltorb) seldom make the cut.
 */
export function missionRoster(rng: Rng, roster: readonly string[]): string[] {
  const size = rng.chance(0.35) ? 4 : 3;
  const pool: string[] = [];
  const pick = (candidates: readonly string[]) => {
    const left = candidates.filter((s) => !pool.includes(s));
    if (!left.length) return;
    const total = left.reduce((t, x) => t + (speciesOf(x).rarity ?? 1), 0);
    let roll = rng.next() * total;
    pool.push(left.find((x) => (roll -= speciesOf(x).rarity ?? 1) < 0) ?? left[left.length - 1]!);
  };
  const archetype = (s: string) => speciesOf(s).archetype as string;
  pick(roster.filter((s) => CLOSE.includes(archetype(s))));
  // The guaranteed ranged one must fit in the opening wave next to a close-range Pokémon:
  // heavy ones (Geodude) can only join as an extra species.
  const ranged = roster.filter((s) => RANGED.includes(archetype(s)));
  const light = ranged.filter((s) => threatOf(s) <= START_THREAT.min - Math.min(...roster.map(threatOf)));
  pick(light.length ? light : ranged);
  while (pool.length < Math.min(size, roster.length)) {
    const fresh = roster.filter((s) => !pool.some((x) => archetype(x) === archetype(s)));
    const before = pool.length;
    pick(fresh.length ? fresh : roster);
    if (pool.length === before) break;
  }
  return pool;
}

/**
 * Picks wild species within a threat budget. The first picks guarantee a close-range and a
 * ranged archetype; artillery stays capped across the mission (`artilleryUsed` so far).
 */
function pickWild(
  rng: Rng,
  budget: number,
  artilleryUsed: number,
  roster: readonly string[],
  used: Map<string, number> = new Map(),
  maxArtillery = MAX_ARTILLERY,
  evolveChance = 0,
): string[] {
  const MIN_THREAT = Math.min(...roster.map(threatOf));
  const species: string[] = [];
  let left = budget;
  let artillery = artilleryUsed;
  while (left >= MIN_THREAT) {
    const has = (range: 'melee') => species.some((s) => rangeOf(s) === range);
    const affordable = roster.filter(
      (s) =>
        threatOf(s) <= left &&
        (speciesOf(s).archetype !== 'artillery' || artillery < maxArtillery) &&
        (used.get(s) ?? 0) < (speciesOf(s).maxPerMission ?? Infinity),
    );
    // A close-range Pokémon, then one that is not (ranged or utility).
    const needsMelee = !has('melee');
    const needsOther = !needsMelee && !species.some((s) => rangeOf(s) !== 'melee');
    // Leave room in the budget for the ranged pick (a mission pool may only have a costly one).
    const otherCost = Math.min(...affordable.filter((s) => rangeOf(s) !== 'melee').map(threatOf));
    const meleeFirst = affordable.filter((s) => rangeOf(s) === 'melee');
    const roomy = meleeFirst.filter((s) => threatOf(s) + otherCost <= left);
    const preferred = needsMelee
      ? roomy.length ? roomy : meleeFirst
      : needsOther
        ? affordable.filter((s) => rangeOf(s) !== 'melee')
        : affordable;
    const pool = preferred.length ? preferred : affordable;
    if (pool.length === 0) break;
    // Weighted by rarity: rare species (Voltorb) seldom show up.
    const total = pool.reduce((t, x) => t + (speciesOf(x).rarity ?? 1), 0);
    let roll = rng.next() * total;
    const base = pool.find((x) => (roll -= speciesOf(x).rarity ?? 1) < 0) ?? pool[pool.length - 1]!;
    used.set(base, (used.get(base) ?? 0) + 1);
    // Further along the route, some come evolved: tougher and harder-hitting, but they cost more.
    const evolved = WILD_EVOLUTIONS[base];
    const s = evolved && threatOf(evolved) <= left && rng.chance(evolveChance) ? evolved : base;
    species.push(s);
    left -= threatOf(s);
    if (speciesOf(s).archetype === 'artillery') artillery++;
  }
  return species;
}

/** How a mission is generated: route difficulty, elite fights, bosses. */
export interface MissionOptions {
  /** 0 for the first battle of a run, growing along the route. Scales the threat budgets and alphas. */
  readonly difficulty?: number;
  /** Elite fight: stronger waves and guaranteed alphas, for better rewards. */
  readonly elite?: boolean;
  /** Boss fight: this species leads the wild Pokémon; the mission is won by knocking it out. */
  readonly boss?: string;
  /** Region of the mission: its wild Pokémon, and the name of its trust. */
  readonly region?: RegionId;
  /** Region trust carried over from the run. */
  readonly trust?: number;
  readonly maxTrust?: number;
}

/** Turns over which a boss fight's reinforcements are spread. */
const BOSS_SCHEDULE_TURNS = 7;

function budgets(o: MissionOptions) {
  const d = Math.max(0, o.difficulty ?? 0);
  const elite = o.elite ? 1 : 0;
  // Pressure climbs steeply along the route.
  // Fewer Pokémon than before, but more of them evolved along the route.
  const start = { min: START_THREAT.min + Math.floor(0.6 * d) + 3 * elite, max: START_THREAT.max + Math.floor(0.6 * d) + 3 * elite };
  const reinforcements = { min: REINFORCEMENT_THREAT.min + Math.floor(1.3 * d) + 4 * elite, max: REINFORCEMENT_THREAT.max + Math.floor(1.3 * d) + 4 * elite };
  if (o.boss) {
    // The boss itself is the main threat: fewer escorts.
    start.min = Math.floor(start.min / 2);
    start.max = Math.floor(start.max / 2);
  }
  // Evolved wild Pokémon replace the alphas: none at first, more and more along the route,
  // many more in elite fights.
  const evolveChance = Math.min(0.8, EVOLVE_BASE + EVOLVE_PER_FLOOR * d + (o.elite ? 0.35 : 0));
  return { start, reinforcements, evolveChance };
}

function attempt(seed: number, tries: number, squad: readonly BoxEntry[], options: MissionOptions): GameState | null {
  const rng = createRng(seed * 7919 + tries);
  const arena = options.boss ? BOSS_ARENAS[options.boss] : undefined;
  const terrain = terrainLayout(rng, arena?.arena);
  placeMountains(rng, terrain, arena?.arena);
  const structures = placeVillage(rng, terrain, arena?.village);
  const tiles: Tile[] = terrain.map((t) => ({ terrain: t }));
  const blocked = (p: Position) =>
    terrain[idx(p)] === 'water' || terrain[idx(p)] === 'rock' || structures.some((s) => samePos(s.pos, p));
  const b = budgets(options);
  const scheduleTurns = options.boss ? BOSS_SCHEDULE_TURNS : MAX_TURNS;

  // Squad starts inside the deployment zone; the player can rearrange it before the battle.
  const units: Unit[] = [];
  const taken = (p: Position) => blocked(p) || units.some((u) => samePos(u.pos, p));
  const squadTiles = rng.shuffle(DEPLOY_ZONE.filter((p) => !blocked(p)));
  // The squad does not consume randomness: the same seed gives the same map whatever the team.
  for (const tile of squadTiles.filter((p) => !taken(p)).slice(0, squad.length)) {
    const member = squad[units.length]!;
    const hp = memberMaxHp(member);
    units.push({
      id: `p${units.length + 1}`,
      species: member.species,
      side: 'player',
      pos: tile,
      hp,
      maxHp: hp,
      movement: memberMovement(member),
      moveSlots: memberMoveSlots(member),
      xp: member.xp,
      ...(member.talents?.length ? { talents: member.talents } : {}),
    });
  }
  if (units.length < squad.length) return null;

  // Boss in the middle of the north edge.
  if (options.boss) {
    const spot = [3, 4, 2, 5, 1, 6].map((x) => ({ x, y: 0 })).find((p) => !taken(p));
    if (!spot) return null;
    const def = speciesOf(options.boss);
    units.push({ id: 'boss', species: options.boss, side: 'wild', pos: spot, hp: def.hp, maxHp: def.hp, movement: def.movement });
  }

  // Opening wild Pokémon in the spawn zone, not right next to the squad.
  // Only a handful of species per mission, with a mix of roles.
  // Themed boss fights only field their escorts (a cave full of Geodude...).
  const roster = arena ? arena.escorts : missionRoster(rng, regionOf(options.region).wild);
  const artilleryCap = arena ? Infinity : MAX_ARTILLERY;
  const minThreat = Math.min(...roster.map(threatOf));
  const used = new Map<string, number>();
  // Themed arenas open with their escorts already there (the boss halves the usual budget).
  const startWild = b.start.max * (arena?.opening ?? 1) >= minThreat ? pickWild(rng, rng.int(b.start.min * (arena?.opening ?? 1), b.start.max * (arena?.opening ?? 1)), 0, roster, used, artilleryCap, b.evolveChance) : [];
  const wildTiles = rng.shuffle(SPAWN_ZONE.filter((p) => !taken(p)));
  startWild.forEach((species, i) => {
    const pos = wildTiles.find((p) => !taken(p) && units.every((u) => u.side === 'wild' || manhattan(u.pos, p) > 2));
    if (!pos) return;
    const def = speciesOf(species);
    units.push({ id: `w${i + 1}`, species, side: 'wild', pos, hp: def.hp, maxHp: def.hp, movement: def.movement });
  });
  if (!units.some((u) => u.side === 'wild')) return null;

  // Reinforcements spread over the turns (at most 2 announced per turn); each emerges before the end.
  const reinforcementBudget = rng.int(b.reinforcements.min, b.reinforcements.max);
  const artilleryAtStart = startWild.filter((s) => speciesOf(s).archetype === 'artillery').length;
  const perTurn = new Map<number, number>();
  const reinforcements: Reinforcement[] = pickWild(rng, reinforcementBudget, artilleryAtStart, roster, used, artilleryCap, b.evolveChance)
    // Escorts of a themed arena come in small numbers.
    .slice(0, arena ? ARENA_REINFORCEMENTS : Infinity)
    .map((species) => {
      let turn = rng.int(0, scheduleTurns - 2);
      for (let i = 0; (perTurn.get(turn) ?? 0) >= 2 && i < scheduleTurns; i++) turn = (turn + 1) % (scheduleTurns - 1);
      perTurn.set(turn, (perTurn.get(turn) ?? 0) + 1);
      const delay = Math.min(rng.int(1, 2), scheduleTurns - 1 - turn);
      return { turn, species, delay: Math.max(1, delay) };
    })
    .sort((a, c) => a.turn - c.turn);

  const state: GameState = {
    width: SIZE,
    height: SIZE,
    tiles,
    units,
    structures,
    region: options.region ?? 'kanto',
    trust: options.trust ?? 5,
    maxTrust: options.maxTrust ?? 7,
    turn: 0,
    // Boss fights have no turn limit: they end when the boss is knocked out.
    ...(options.boss ? { bossId: 'boss' } : { maxTurns: MAX_TURNS }),
    spawnZone: SPAWN_ZONE,
    deployZone: DEPLOY_ZONE,
    reinforcements,
    ...(arena ? { arena: arena.arena } : {}),
  };
  return connected(state) && noDeadEnds(state) ? state : null;
}

/** A random but reproducible mission for `seed`. */
export function generateMission(seed: number, squad: readonly BoxEntry[] = DEFAULT_SQUAD, options: MissionOptions = {}): GameState {
  // Themed arenas (cave pillars...) are harder to lay out without dead ends: more tries.
  for (let tries = 0; tries < (options.boss ? 300 : 50); tries++) {
    const state = attempt(seed, tries, squad, options);
    if (state) return state;
  }
  throw new Error(`Could not generate a valid mission for seed ${seed}`);
}

export const _internals = {
  inSpawnZone,
  villageArea,
  connected,
  noDeadEnds,
  threatOf,
  rangeOf,
  START_THREAT,
  REINFORCEMENT_THREAT,
  BUILDING_HP,
  MAX_TURNS,
  MAX_ARTILLERY,
  budgets,
  DEPLOY_ZONE,
};
