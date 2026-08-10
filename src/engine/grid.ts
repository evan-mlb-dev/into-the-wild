import type { Direction, GameState, Position, Structure, StructureKind, Terrain, Tile, Unit } from './types';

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

/** Building on a tile, standing or destroyed (rubble). */
export function structureAt(state: GameState, pos: Position): Structure | undefined {
  return state.structures?.find((s) => samePos(s.pos, pos));
}

/** Off the board, solid terrain, or a building (rubble included). */
export function isSolid(state: GameState, pos: Position): boolean {
  const tile = tileAt(state, pos);
  // Destroyed buildings leave rubble that can be walked over.
  return tile === undefined || SOLID_TERRAIN.has(tile.terrain) || (structureAt(state, pos)?.hp ?? 0) > 0;
}

export function getUnit(state: GameState, id: string): Unit {
  const unit = state.units.find((u) => u.id === id);
  if (!unit) throw new Error(`Unknown unit: ${id}`);
  return unit;
}

export function updateUnit(state: GameState, id: string, patch: Partial<Unit>): GameState {
  return { ...state, units: state.units.map((u) => (u.id === id ? { ...u, ...patch } : u)) };
}

const STRUCTURE_SYMBOLS: Record<string, { kind: StructureKind; hp: number }> = {
  H: { kind: 'house', hp: 1 },
  M: { kind: 'manor', hp: 2 },
};

/**
 * Builds a state from an ASCII map: . plain, " grass, ~ water, # rock, B building terrain,
 * H house (1 HP), M manor (2 HP). Houses and manors stand on plain ground.
 */
export function parseMap(rows: readonly string[], units: readonly Unit[] = []): GameState {
  const legend: Record<string, Terrain> = { '.': 'plain', '"': 'grass', '~': 'water', '#': 'rock', B: 'building' };
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const tiles: Tile[] = [];
  const structures: Structure[] = [];
  for (const row of rows) {
    if (row.length !== width) throw new Error('All map rows must have the same length');
    for (const ch of row) {
      const structure = STRUCTURE_SYMBOLS[ch];
      if (structure) {
        const pos = { x: tiles.length % width, y: Math.floor(tiles.length / width) };
        structures.push({ id: `s${structures.length + 1}`, kind: structure.kind, pos, hp: structure.hp, maxHp: structure.hp });
        tiles.push({ terrain: 'plain' });
        continue;
      }
      const terrain = legend[ch];
      if (!terrain) throw new Error(`Unknown map symbol: ${ch}`);
      tiles.push({ terrain });
    }
  }
  return structures.length ? { width, height, tiles, units, structures } : { width, height, tiles, units };
}
