import type { Direction, GameState, Position, Terrain, Tile, Unit } from './types';

export const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

const OFFSETS: Record<Direction, Position> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** Terrain that no unit can stand on or be pushed into. */
const SOLID_TERRAIN: ReadonlySet<Terrain> = new Set(['rock', 'building']);

export function step(pos: Position, dir: Direction): Position {
  const o = OFFSETS[dir];
  return { x: pos.x + o.x, y: pos.y + o.y };
}

export function samePos(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y;
}

export function inBounds(state: GameState, pos: Position): boolean {
  return pos.x >= 0 && pos.y >= 0 && pos.x < state.width && pos.y < state.height;
}

export function tileAt(state: GameState, pos: Position): Tile | undefined {
  if (!inBounds(state, pos)) return undefined;
  return state.tiles[pos.y * state.width + pos.x];
}

export function unitAt(state: GameState, pos: Position): Unit | undefined {
  return state.units.find((u) => u.hp > 0 && samePos(u.pos, pos));
}

export function isSolid(state: GameState, pos: Position): boolean {
  const tile = tileAt(state, pos);
  return tile === undefined || SOLID_TERRAIN.has(tile.terrain);
}

export function getUnit(state: GameState, id: string): Unit {
  const unit = state.units.find((u) => u.id === id);
  if (!unit) throw new Error(`Unknown unit: ${id}`);
  return unit;
}

export function updateUnit(state: GameState, id: string, patch: Partial<Unit>): GameState {
  return { ...state, units: state.units.map((u) => (u.id === id ? { ...u, ...patch } : u)) };
}

/** Builds a state from an ASCII map: . plain, " grass, ~ water, # rock, B building. */
export function parseMap(rows: readonly string[], units: readonly Unit[] = []): GameState {
  const legend: Record<string, Terrain> = { '.': 'plain', '"': 'grass', '~': 'water', '#': 'rock', B: 'building' };
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const tiles: Tile[] = [];
  for (const row of rows) {
    if (row.length !== width) throw new Error('All map rows must have the same length');
    for (const ch of row) {
      const terrain = legend[ch];
      if (!terrain) throw new Error(`Unknown map symbol: ${ch}`);
      tiles.push({ terrain });
    }
  }
  return { width, height, tiles, units };
}
