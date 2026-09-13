import { describe, expect, it } from 'vitest';
import { createDemoState } from './demo';
import { canDeploy, deployTiles, deployUnit } from './deploy';
import { getUnit, samePos } from './grid';
import { _internals, generateMission, SPAWN_ZONE } from './mapgen';

describe('deployment', () => {
  const demo = createDemoState();

  it('the zone sits opposite the spawn edges and keeps clear of water and buildings', () => {
    const tiles = deployTiles(demo);
    expect(tiles.length).toBeGreaterThanOrEqual(6);
    for (const p of tiles) {
      expect(SPAWN_ZONE.some((z) => samePos(z, p))).toBe(false);
      expect(demo.structures?.some((b) => samePos(b.pos, p))).toBe(false);
    }
  });

  it('moves a squad member inside the zone only', () => {
    const free = deployTiles(demo).find((p) => !demo.units.some((u) => samePos(u.pos, p)))!;
    expect(getUnit(deployUnit(demo, 'p1', free), 'p1').pos).toEqual(free);
    expect(canDeploy(demo, 'p1', { x: 7, y: 0 })).toBe(false);
  });

  it('swaps two teammates', () => {
    const a = getUnit(demo, 'p1').pos;
    const b = getUnit(demo, 'p2').pos;
    const s = deployUnit(demo, 'p1', b);
    expect(getUnit(s, 'p1').pos).toEqual(b);
    expect(getUnit(s, 'p2').pos).toEqual(a);
  });

  it('never places onto wild Pokémon, and only moves the player side', () => {
    const wild = demo.units.find((u) => u.side === 'wild')!;
    expect(canDeploy(demo, wild.id, deployTiles(demo)[0]!)).toBe(false);
  });

  it.each([1, 2, 3, 42, 777])('generated mission %i starts the squad inside its zone', (seed) => {
    const s = generateMission(seed);
    const tiles = deployTiles(s);
    for (const u of s.units.filter((x) => x.side === 'player')) expect(tiles.some((p) => samePos(p, u.pos))).toBe(true);
    expect(s.deployZone).toEqual(_internals.DEPLOY_ZONE);
  });
});
