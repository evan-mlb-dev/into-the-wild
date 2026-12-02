import { createRng } from './mapgen';
import type { MissionOptions } from './mapgen';
import type { BoxEntry } from './pc';
import { DEFAULT_REGION, regionOf, type RegionId } from './regions';
import { baseForm, RECRUITABLE_SPECIES, speciesOf } from './species';
import { objectiveDone } from './objectives';
import { learnMove, nextMove } from './levelup';
import { MOVES, type MoveId } from './moves';
import type { GameState } from './types';

/**
 * A run, Slay the Spire style: a branching route of floors. Each floor offers a few nodes
 * (battles, elite battles, events, shops, Pokémon Centers); final-stage bosses guard the route
 * and a legendary waits at the end. Difficulty grows with every floor.
 */

export type NodeKind = 'battle' | 'elite' | 'event' | 'shop' | 'rest' | 'tutor' | 'boss' | 'legendary';

export interface RunNode {
  readonly id: string;
  readonly floor: number;
  /** Column on the map, 0..MAP_COLUMNS-1. */
  readonly col: number;
  readonly kind: NodeKind;
  /** Nodes reachable from this one, on the next floor. */
  readonly next: readonly string[];
  /** Seed of this node's battle or encounter. */
  readonly seed: number;
  /** Species of the boss or legendary. */
  readonly boss?: string;
}

export interface RunMap {
  readonly floors: readonly (readonly RunNode[])[];
}

export interface RunState {
  readonly seed: number;
  /** Region of the route: wild Pokémon, bosses, legendary, and the name of its trust. */
  readonly region: RegionId;
  readonly map: RunMap;
  /** Node the player stands on; null before the first floor. */
  readonly currentId: string | null;
  readonly visited: readonly string[];
  readonly money: number;
  readonly trust: number;
  readonly maxTrust: number;
  /** Pokémon available to build a squad. */
  readonly pc: readonly BoxEntry[];
  /** The starting three have been picked: the rest of the starting box stayed behind. */
  readonly startersChosen?: boolean;
  /** Shop items already bought, per node. */
  readonly bought: Readonly<Record<string, readonly string[]>>;
  readonly status: 'active' | 'won' | 'lost';
}

export const FLOORS = 11;
export const MAX_TRUST = 7;
/** Trust regained after a victory that left every building standing. */
export const CLEAN_WIN_TRUST = 1;
export const MAP_COLUMNS = 7;
/** Floor index -> which of the region's bosses guards it. The legendary waits on the last floor. */
export const BOSS_FLOORS: Readonly<Record<number, number>> = { 4: 0, 8: 1 };
export const LEGENDARY_FLOOR = FLOORS - 1;
/** Number of paths drawn up each section of the map. */
const PATHS = 4;

export const START_PC: readonly BoxEntry[] = [
  { species: 'machop', xp: 0 },
  // A second brawler to choose from at the start.
  { species: 'charmander', xp: 0 },
  { species: 'squirtle', xp: 0 },
  { species: 'bulbasaur', xp: 0 },
  { species: 'pikachu', xp: 0 },
  // An artillery Pokémon, so every starting squad can lob over obstacles.
  { species: 'cubone', xp: 0 },
];

const isSingleNodeFloor = (floor: number) => floor in BOSS_FLOORS || floor === LEGENDARY_FLOOR;

/** Node kind weights for regular floors. Elites only from floor 2. */
function pickKind(rng: ReturnType<typeof createRng>, floor: number, parentKinds: readonly NodeKind[]): NodeKind {
  if (floor === 0) return 'battle';
  // Last stop before a boss or the legendary: prepare.
  if (isSingleNodeFloor(floor + 1) && rng.chance(0.6)) return rng.chance(0.6) ? 'rest' : rng.pick(['shop', 'tutor'] as const);
  if (floor === LEGENDARY_FLOOR - 1) return rng.pick(['rest', 'shop', 'tutor'] as const);
  const weights: [NodeKind, number][] = [
    ['battle', 45],
    ['event', 22],
    ['elite', floor >= 2 ? 13 : 0],
    ['shop', 6],
    ['rest', 10],
    ['tutor', 11],
  ];
  for (let tries = 0; tries < 10; tries++) {
    let roll = rng.next() * weights.reduce((t, [, w]) => t + w, 0);
    const kind = weights.find(([, w]) => (roll -= w) < 0)?.[0] ?? 'battle';
    // No two elites, shops or rests in a row on a path.
    if (kind !== 'battle' && kind !== 'event' && parentKinds.includes(kind)) continue;
    return kind;
  }
  return 'battle';
}

/** Builds the branching map: paths wander up each section, bosses gather them. */
export function generateRunMap(seed: number, regionId: RegionId = DEFAULT_REGION): RunMap {
  const region = regionOf(regionId);
  const rng = createRng(seed * 31 + 17);
  const cells = new Map<string, { floor: number; col: number; next: Set<string> }>();
  const key = (floor: number, col: number) => `${floor}:${col}`;
  const cell = (floor: number, col: number) => {
    const k = key(floor, col);
    if (!cells.has(k)) cells.set(k, { floor, col, next: new Set() });
    return cells.get(k)!;
  };
  const center = Math.floor(MAP_COLUMNS / 2);

  // Regular floors come in sections separated by single-node floors (bosses, legendary).
  const singles = Array.from({ length: FLOORS }, (_, f) => f).filter(isSingleNodeFloor);
  let from = 0;
  for (const single of singles) {
    // Paths wander up the section, drifting at most one column per floor.
    const starts = rng.shuffle(Array.from({ length: MAP_COLUMNS }, (_, c) => c)).slice(0, 3);
    for (let p = 0; p < PATHS; p++) {
      let col = starts[p % starts.length]!;
      for (let f = from; f < single; f++) {
        const here = cell(f, col);
        if (f + 1 < single) {
          const nextCol = Math.max(0, Math.min(MAP_COLUMNS - 1, col + rng.int(-1, 1)));
          here.next.add(key(f + 1, nextCol));
          col = nextCol;
        }
      }
    }
    const gate = cell(single, center);
    // The previous single node fans out into this section; its last floor gathers into this one.
    if (from > 0) for (const c of [...cells.values()].filter((x) => x.floor === from)) cell(from - 1, center).next.add(key(c.floor, c.col));
    for (const c of [...cells.values()].filter((x) => x.floor === single - 1)) c.next.add(key(gate.floor, gate.col));
    from = single + 1;
  }

  // Assign kinds floor by floor (parents first), with stable ids and seeds.
  const floors: RunNode[][] = [];
  const kindOf = new Map<string, NodeKind>();
  for (let f = 0; f < FLOORS; f++) {
    const row = [...cells.values()].filter((c) => c.floor === f).sort((a, b) => a.col - b.col);
    floors.push(
      row.map((c) => {
        const k = key(c.floor, c.col);
        const parents = [...cells.values()].filter((p) => p.next.has(k)).map((p) => kindOf.get(key(p.floor, p.col))!);
        const kind: NodeKind =
          f === LEGENDARY_FLOOR ? 'legendary' : f in BOSS_FLOORS ? 'boss' : pickKind(rng, f, parents);
        kindOf.set(k, kind);
        const boss = kind === 'legendary' ? region.legendary : kind === 'boss' ? region.bosses[BOSS_FLOORS[f]!] : undefined;
        return {
          id: `n${f}-${c.col}`,
          floor: f,
          col: c.col,
          kind,
          next: [...c.next].map((n) => `n${n.replace(':', '-')}`).sort(),
          seed: (seed * 1009 + f * 101 + c.col * 7) % 1_000_000,
          ...(boss ? { boss } : {}),
        };
      }),
    );
  }
  return { floors };
}

export function createRun(seed: number, region: RegionId = DEFAULT_REGION): RunState {
  return {
    seed,
    region,
    map: generateRunMap(seed, region),
    currentId: null,
    visited: [],
    money: 100,
    // The region starts trusting you fully.
    trust: MAX_TRUST,
    maxTrust: MAX_TRUST,
    // Starting directly in a later region: the starters come with some experience.
    pc: START_PC.map((p) => ({ ...p, xp: regionOf(region).startXp })),
    bought: {},
    status: 'active',
  };
}

export function findNode(run: RunState, id: string): RunNode {
  for (const floor of run.map.floors) {
    const n = floor.find((x) => x.id === id);
    if (n) return n;
  }
  throw new Error(`Unknown node ${id}`);
}

export function currentNode(run: RunState): RunNode | null {
  return run.currentId ? findNode(run, run.currentId) : null;
}

/** Nodes the player may travel to next. */
export function availableNodes(run: RunState): RunNode[] {
  if (run.status !== 'active') return [];
  const here = currentNode(run);
  if (!here) return [...(run.map.floors[0] ?? [])];
  return here.next.map((id) => findNode(run, id));
}

export function enterNode(run: RunState, id: string): RunState {
  if (!availableNodes(run).some((n) => n.id === id)) throw new Error(`Node ${id} is not reachable`);
  return { ...run, currentId: id, visited: [...run.visited, id] };
}

/** Difficulty of a node's battle: grows with the floor; elites count as harder. */
export function nodeDifficulty(node: RunNode): number {
  return node.floor + (node.kind === 'elite' ? 2 : 0);
}

export const isBattleNode = (node: RunNode) =>
  node.kind === 'battle' || node.kind === 'elite' || node.kind === 'boss' || node.kind === 'legendary';

export function missionOptions(run: RunState, node: RunNode): MissionOptions {
  return {
    difficulty: nodeDifficulty(node) + regionOf(run.region).difficulty,
    elite: node.kind === 'elite',
    ...(node.boss ? { boss: node.boss } : {}),
    region: run.region,
    trust: run.trust,
    maxTrust: run.maxTrust,
    recruitable: recruitPool(run),
  };
}

/** Money earned for winning a node's battle. */
export function battleMoney(node: RunNode): number {
  const base = 40 + 8 * node.floor;
  const mult = node.kind === 'elite' ? 2 : node.kind === 'boss' ? 3 : node.kind === 'legendary' ? 5 : 1;
  return base * mult;
}

/** Species offered to join the PC after a battle (none for most normal battles). */
export function recruitOffers(run: RunState, node: RunNode): string[] {
  const rng = createRng(node.seed + 4242);
  // Recruits are rare: one after a boss, sometimes after an elite, almost never otherwise.
  const count = node.kind === 'boss' ? 1 : node.kind === 'elite' ? (rng.chance(0.35) ? 1 : 0) : rng.chance(0.05) ? 1 : 0;
  return rng.shuffle(recruitPool(run)).slice(0, count);
}

export interface BattleResult {
  readonly run: RunState;
  readonly money: number;
  readonly offers: readonly string[];
  /** Squad members knocked out in the battle: they are gone for good. */
  readonly fainted: readonly string[];
  /** Bonus rewards earned (secondary objective, Poké Ball), as short lines for the reward screen. */
  readonly bonus: readonly string[];
}

/**
 * Applies a finished battle to the run: region trust carries over, the squad keeps the XP it
 * earned, money is paid on victory. A defeat ends the run; beating the legendary wins it.
 */
export function applyBattle(run: RunState, node: RunNode, final: GameState, won: boolean): BattleResult {
  const squad = final.units.filter((u) => u.side === 'player');
  const xpBySpecies = new Map(squad.map((u) => [u.species, u.xp ?? 0]));
  // Permadeath: a Pokémon knocked out in battle leaves the PC for good.
  const fainted = squad.filter((u) => u.hp <= 0).map((u) => u.species);
  const pc = run.pc
    .filter((p) => !fainted.includes(p.species))
    .map((p) => (xpBySpecies.has(p.species) ? { ...p, xp: xpBySpecies.get(p.species)! } : p));
  const left = Math.max(0, final.trust ?? run.trust);
  if (!won || left <= 0 || pc.length === 0) return { run: { ...run, pc, trust: left, status: 'lost' }, money: 0, offers: [], fainted, bonus: [] };
  // A clean victory (no building destroyed) reassures the villagers.
  const clean = (final.structures ?? []).every((b) => b.hp > 0);
  const trust = clean ? Math.min(run.maxTrust, left + CLEAN_WIN_TRUST) : left;
  const money = battleMoney(node);
  const status = node.kind === 'legendary' ? 'won' : 'active';
  const base = { ...run, pc, trust, money: run.money + money, status } as RunState;
  const { run: next, bonus } = bonusRewards(base, final);
  return { run: next, money, offers: status === 'won' ? [] : recruitOffers(next, node), fainted, bonus };
}

/** Rare Candy reward: XP for the least experienced squad member. */
const CANDY_XP = 10;

/** Pays the secondary objective (if completed) and the Poké Ball (if picked up). */
function bonusRewards(run: RunState, final: GameState): { run: RunState; bonus: string[] } {
  let r = run;
  const bonus: string[] = [];
  const squad = final.units.filter((u) => u.side === 'player' && u.hp > 0).map((u) => u.species);
  const o = final.objective;
  if (o && objectiveDone(final)) {
    const reward = o.reward;
    r = { ...r, money: r.money + reward.money };
    bonus.push(`Bonus objective: +₽${reward.money}`);
    if (reward.trust) {
      r = { ...r, trust: Math.min(r.maxTrust, r.trust + reward.trust) };
      bonus.push(`+${reward.trust} ${regionOf(r.region).name} Trust`);
    }
    if (reward.candy) {
      const lowest = [...r.pc].filter((p) => squad.includes(p.species)).sort((a, b) => a.xp - b.xp)[0];
      if (lowest) {
        r = { ...r, pc: r.pc.map((p) => (p.species === lowest.species ? { ...p, xp: p.xp + CANDY_XP } : p)) };
        bonus.push(`Rare Candy: +${CANDY_XP} XP to ${speciesOf(lowest.species).name}`);
      }
    }
    if (reward.recruit && o.species && !ownsFamily(r, o.species)) {
      r = recruit(r, o.species);
      bonus.push(`${speciesOf(o.species).name} was freed and joins your PC!`);
    }
  }
  const ball = final.pokeball;
  if (ball?.picked) {
    if (ball.reward === 'pokemon' && ball.species && !ownsFamily(r, ball.species)) {
      r = recruit(r, ball.species);
      bonus.push(`Poké Ball: ${speciesOf(ball.species).name} joins your PC!`);
    } else {
      // A free move for the squad member that still has the most to learn.
      const student = r.pc.find((p) => squad.includes(p.species) && nextMove(p)) ?? r.pc.find((p) => nextMove(p));
      if (student) {
        bonus.push(`Poké Ball: ${speciesOf(student.species).name} learns ${MOVES[nextMove(student) as MoveId].name}`);
        r = learnMove(r, student.species);
      } else {
        r = { ...r, money: r.money + 100 };
        bonus.push('Poké Ball: +₽100');
      }
    }
  }
  return { run: r, bonus };
}

/** True if the PC already holds this species or another stage of its line (Squirtle, Wartortle...). */
export const ownsFamily = (run: Pick<RunState, 'pc'>, species: string) => run.pc.some((p) => baseForm(p.species) === baseForm(species));

/** Recruitable species whose line is not in the PC yet. */
export const recruitPool = (run: Pick<RunState, 'pc'>) => RECRUITABLE_SPECIES.filter((s) => !ownsFamily(run, s));

/**
 * The first squad of a run is the whole team: the other starters stay behind
 * (they may still be met and recruited later on the route).
 */
export function chooseStarters(run: RunState, species: readonly string[]): RunState {
  if (run.startersChosen) return run;
  return { ...run, pc: run.pc.filter((p) => species.includes(p.species)), startersChosen: true };
}

export function recruit(run: RunState, species: string): RunState {
  if (ownsFamily(run, species)) return run;
  return { ...run, pc: [...run.pc, { species, xp: 0 }] };
}

/**
 * After beating a region's legendary, the run carries on into the next region: same team,
 * money and recruits, a fresh route, the new region's trust at full, harder battles.
 */
export function continueToRegion(run: RunState, region: RegionId, seed = run.seed + 1): RunState {
  return {
    ...run,
    region,
    map: generateRunMap(seed, region),
    currentId: null,
    visited: [],
    trust: run.maxTrust,
    bought: {},
    status: 'active',
    startersChosen: true,
  };
}

/** Debug helper: stand just before `floor` so its nodes become available. */
export function jumpToFloor(run: RunState, floor: number): RunState {
  const f = Math.max(0, Math.min(FLOORS - 1, floor));
  if (f === 0) return { ...run, currentId: null, status: 'active' };
  const before = run.map.floors[f - 1]!;
  const from = before.find((n) => n.next.some((id) => findNode(run, id).floor === f)) ?? before[0]!;
  return { ...run, currentId: from.id, status: 'active' };
}
