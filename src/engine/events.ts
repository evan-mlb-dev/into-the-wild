import { applyEffects, type BattleEvent, type Effect } from './attack';
import { DIRECTIONS, inBounds, isSolid, samePos, step, structureAt, tileAt, unitAt } from './grid';
import { speciesOf } from './species';
import type { Direction, EventKind, GameState, MapEvent, Position } from './types';

/**
 * Environmental events (Into the Breach's environments): rising tide, thunderstorm, rockfall,
 * wildfire, gusts and sandstorm. Each one marks the tiles it will hit; they are hit at the start
 * of the next enemy turn (before the wild Pokémon attack), then new tiles are marked.
 * They hit everyone alike, and type immunities apply.
 */

export const EVENT_INFO: Record<EventKind, { readonly name: string; readonly hint: string }> = {
  tide: { name: 'Rising tide', hint: 'The marked column floods next turn.' },
  storm: { name: 'Thunderstorm', hint: 'Lightning strikes the marked tiles: 2 damage, paralysis.' },
  rockfall: { name: 'Rockfall', hint: 'Boulders fall on the marked tiles: 2 damage, empty tiles turn to rock.' },
  wildfire: { name: 'Wildfire', hint: 'The fire spreads through tall grass: ending a turn there burns.' },
  wind: { name: 'Gusts', hint: 'Everyone is blown one tile in the arrow’s direction.' },
  sandstorm: { name: 'Sandstorm', hint: 'Everyone takes 1 damage, except Rock, Ground and Steel types.' },
};

/** How far the tide may advance from the west edge. */
const TIDE_MAX = 3;
const STORM_STRIKES = 3;
const ROCKS = 2;
const FIRE_SPREAD = 4;

/** Small seeded generator (same as the mission's), so events replay the same way. */
function rng(seed: number) {
  let t = seed >>> 0;
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  return {
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!,
    shuffle: <T>(xs: readonly T[]): T[] => {
      const out = [...xs];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}

const tiles = (s: GameState): Position[] => Array.from({ length: s.width * s.height }, (_, i) => ({ x: i % s.width, y: Math.floor(i / s.width) }));
const open = (s: GameState, p: Position) => inBounds(s, p) && !isSolid(s, p);

/** Marks the tiles the event will hit next (and picks the wind's direction). */
export function planEvent(state: GameState, event: MapEvent): MapEvent {
  const r = rng(event.seed + (state.turn ?? 0) * 7919);
  switch (event.kind) {
    case 'tide': {
      const front = event.front ?? 0;
      if (front >= TIDE_MAX) return { ...event, marked: [] };
      const col = tiles(state).filter((p) => p.x === front && open(state, p) && tileAt(state, p)?.terrain !== 'water');
      return { ...event, marked: col };
    }
    case 'storm':
      return { ...event, marked: r.shuffle(tiles(state).filter((p) => open(state, p))).slice(0, STORM_STRIKES) };
    case 'rockfall':
      return { ...event, marked: r.shuffle(tiles(state).filter((p) => open(state, p) && tileAt(state, p)?.terrain !== 'water')).slice(0, ROCKS) };
    case 'wildfire': {
      const burnt = event.burnt ?? [];
      const grass = (p: Position) => tileAt(state, p)?.terrain === 'grass' && !burnt.some((b) => samePos(b, p));
      // The fire spreads from the tiles it just burnt to the tall grass next to them.
      const front = burnt.length
        ? burnt.flatMap((b) => DIRECTIONS.map((d) => step(b, d))).filter((p, i, all) => grass(p) && all.findIndex((q) => samePos(q, p)) === i)
        : r.shuffle(tiles(state).filter(grass)).slice(0, 1);
      return { ...event, marked: r.shuffle(front).slice(0, FIRE_SPREAD) };
    }
    case 'wind':
      return { ...event, marked: [], dir: r.pick(DIRECTIONS) };
    case 'sandstorm':
      return { ...event, marked: [] };
  }
}

/** Starts an event for a freshly generated mission. */
export function startEvent(state: GameState, kind: EventKind, seed: number): MapEvent {
  return planEvent(state, { kind, seed, marked: [] });
}

/** What the event does this turn, as effects (applied by `resolveEvent`). */
export function eventEffects(state: GameState, event: MapEvent): Effect[] {
  switch (event.kind) {
    case 'tide':
      return event.marked.map((at) => ({ kind: 'terrain', at, terrain: 'water' }));
    case 'storm':
      return event.marked.flatMap((at): Effect[] => [
        { kind: 'damage', at, amount: 2, source: { type: 'electric', category: 'special' } },
        { kind: 'status', at, status: 'paralyzed', turns: 1 },
      ]);
    case 'rockfall':
      return event.marked.flatMap((at): Effect[] => [
        { kind: 'damage', at, amount: 2 },
        { kind: 'terrain', at, terrain: 'rock' },
      ]);
    case 'wildfire':
      return event.marked.map((at) => ({ kind: 'embers', at }));
    case 'wind': {
      const dir: Direction = event.dir ?? 'down';
      const d = step({ x: 0, y: 0 }, dir);
      // Front-most first, so a line of Pokémon is blown together instead of piling up.
      return state.units
        .filter((u) => u.hp > 0)
        .sort((a, b) => b.pos.x * d.x + b.pos.y * d.y - (a.pos.x * d.x + a.pos.y * d.y))
        .map((u) => ({ kind: 'push', at: u.pos, dir }));
    }
    case 'sandstorm':
      return state.units
        .filter((u) => u.hp > 0 && !speciesOf(u.species).types.some((t) => t === 'rock' || t === 'ground' || t === 'steel'))
        .map((u) => ({ kind: 'damage', at: u.pos, amount: 1 }));
  }
}

/** Resolves the event's marked tiles, then marks the next ones. */
export function resolveEvent(state: GameState): { state: GameState; events: BattleEvent[] } {
  const event = state.event;
  if (!event) return { state, events: [] };
  const result = applyEffects(state, eventEffects(state, event));
  const after: MapEvent =
    event.kind === 'tide'
      ? { ...event, front: (event.front ?? 0) + 1 }
      : event.kind === 'wildfire'
        ? { ...event, burnt: [...(event.burnt ?? []), ...event.marked] }
        : event;
  return { state: { ...result.state, event: planEvent(result.state, after) }, events: result.events };
}

/** True if the marked tile holds something the event would hurt (for the danger preview). */
export const eventThreatens = (state: GameState, p: Position) => !!unitAt(state, p) || (structureAt(state, p)?.hp ?? 0) > 0;
