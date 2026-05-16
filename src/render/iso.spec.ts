import { describe, expect, it } from 'vitest';
import { parseMap } from '../engine';
import { gridToScreen, pickTile, screenToGrid, TILE_H, TILE_W, WATER_DIP } from './iso';

const origin = { x: 200, y: 50 };

describe('iso projection', () => {
  it('round-trips the center of every tile', () => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        expect(screenToGrid(origin, gridToScreen(origin, { x, y }))).toEqual({ x, y });
      }
    }
  });

  it('maps points near a tile edge to that tile', () => {
    const c = gridToScreen(origin, { x: 3, y: 2 });
    expect(screenToGrid(origin, { x: c.x + TILE_W / 2 - 3, y: c.y })).toEqual({ x: 3, y: 2 });
    expect(screenToGrid(origin, { x: c.x, y: c.y - TILE_H / 2 + 2 })).toEqual({ x: 3, y: 2 });
  });

  it('places +x down-right and +y down-left', () => {
    const o = gridToScreen(origin, { x: 0, y: 0 });
    const right = gridToScreen(origin, { x: 1, y: 0 });
    const down = gridToScreen(origin, { x: 0, y: 1 });
    expect(right.x).toBeGreaterThan(o.x);
    expect(right.y).toBeGreaterThan(o.y);
    expect(down.x).toBeLessThan(o.x);
    expect(down.y).toBeGreaterThan(o.y);
  });
});

describe('pickTile', () => {
  const state = parseMap(['...', '.~.', '...']);

  it('picks land tiles at their center', () => {
    expect(pickTile(state, origin, gridToScreen(origin, { x: 0, y: 0 }))).toEqual({ x: 0, y: 0 });
  });

  it('picks a lowered water tile at its visible surface', () => {
    const flat = gridToScreen(origin, { x: 1, y: 1 });
    expect(pickTile(state, origin, { x: flat.x, y: flat.y + WATER_DIP })).toEqual({ x: 1, y: 1 });
  });

  it('returns undefined outside the board', () => {
    expect(pickTile(state, origin, { x: 0, y: 0 })).toBeUndefined();
  });
});
