import type { Direction, GameState, Position, Terrain } from '../engine';

/** Isometric (2:1) projection helpers. Screen positions are the ground center of a tile. */

export const TILE_W = 48;
export const TILE_H = 34;
/** Thickness of the ground slab drawn under each tile. */
export const SLAB = 16;
/** How far below the ground the water surface sits, in px. */
export const WATER_DIP = 8;

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface IsoOrigin {
  /** Screen position of the top vertex of tile (0, 0). */
  readonly x: number;
  readonly y: number;
}

export function gridToScreen(origin: IsoOrigin, pos: Position): ScreenPoint {
  return {
    x: origin.x + ((pos.x - pos.y) * TILE_W) / 2,
    y: origin.y + ((pos.x + pos.y) * TILE_H) / 2 + TILE_H / 2,
  };
}

export function screenToGrid(origin: IsoOrigin, p: ScreenPoint): Position {
  const a = (p.x - origin.x) / (TILE_W / 2);
  const b = (p.y - origin.y) / (TILE_H / 2);
  return { x: Math.floor((a + b) / 2), y: Math.floor((b - a) / 2) };
}

/** Vertical offset of a tile surface relative to the ground (positive = lower). */
export function elevation(terrain: Terrain | undefined): number {
  return terrain === 'water' ? WATER_DIP : 0;
}

/** Screen center of a tile's actual surface, taking its elevation into account. */
export function surfaceAt(state: GameState, origin: IsoOrigin, pos: Position): ScreenPoint {
  const c = gridToScreen(origin, pos);
  return { x: c.x, y: c.y + elevation(state.tiles[pos.y * state.width + pos.x]?.terrain) };
}

/** Front-most tile whose (possibly lowered) surface contains the point. */
export function pickTile(state: GameState, origin: IsoOrigin, p: ScreenPoint): Position | undefined {
  let best: Position | undefined;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const c = surfaceAt(state, origin, { x, y });
      const hit = Math.abs(p.x - c.x) / (TILE_W / 2) + Math.abs(p.y - c.y) / (TILE_H / 2) <= 1;
      if (hit && (!best || x + y > best.x + best.y)) best = { x, y };
    }
  }
  return best;
}

/** Diamond corners (top, right, bottom, left) of a tile whose ground center is `c`, raised by `lift`. */
export function diamond(c: ScreenPoint, lift = 0): ScreenPoint[] {
  const y = c.y - lift;
  return [
    { x: c.x, y: y - TILE_H / 2 },
    { x: c.x + TILE_W / 2, y },
    { x: c.x, y: y + TILE_H / 2 },
    { x: c.x - TILE_W / 2, y },
  ];
}

/** Draw order: tiles further down-screen are drawn later. */
export function depthOf(pos: Position, layer = 0): number {
  return 10 + (pos.x + pos.y) * 10 + layer;
}

/**
 * PMD sprite sheets have 8 rows: Down, DownRight, Right, UpRight, Up, UpLeft, Left, DownLeft.
 * On the iso grid, each grid direction is a screen diagonal.
 */
export const PMD_ROW: Record<Direction, number> = {
  right: 1, // screen down-right
  up: 3, // screen up-right
  left: 5, // screen up-left
  down: 7, // screen down-left
};

export function directionBetween(from: Position, to: Position): Direction {
  if (to.x > from.x) return 'right';
  if (to.x < from.x) return 'left';
  if (to.y < from.y) return 'up';
  return 'down';
}
