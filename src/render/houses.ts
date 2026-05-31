import Phaser from 'phaser';
import type { Structure, StructureKind } from '../engine';
import { TILE_H, TILE_W, type ScreenPoint } from './iso';

/**
 * Procedural pixel-art houses for the isometric board: timber-framed walls, a gable roof
 * with tile rows, lit windows, a door and a chimney. Each kind/roof color/state combination
 * is drawn once and baked into a texture.
 */

export type HouseState = 'intact' | 'damaged' | 'rubble';

/** Texture size and where the tile's ground center sits inside it. */
const TEX_W = 64;
const TEX_H = 84;
const GROUND: ScreenPoint = { x: TEX_W / 2, y: 66 };

interface Roof {
  readonly light: number;
  readonly dark: number;
  readonly line: number;
}

/** Pokémon-town roof colors. */
const ROOFS: readonly Roof[] = [
  { light: 0xd0503f, dark: 0x9a3428, line: 0x7a2820 },
  { light: 0x4a7cc4, dark: 0x30578f, line: 0x24426e },
  { light: 0x58a04c, dark: 0x3b7233, line: 0x2d5727 },
  { light: 0xd98a35, dark: 0xa36222, line: 0x7d4a19 },
];

const WALL = { left: 0xeee3c8, right: 0xcdbb94, stoneL: 0x9a9283, stoneR: 0x7b7468 };
const TIMBER = 0x6e4a2e;
const GLASS = { lit: 0xffe39a, glow: 0xfff3c9, dark: 0x2c2f3a, frame: 0x3e2b1e };
const OUTLINE = 0x1a1410;

interface Shape {
  readonly wallH: number;
  readonly roofH: number;
  /** Footprint as a fraction of the tile diamond. */
  readonly scale: number;
}

const SHAPES: Record<StructureKind, Shape> = {
  house: { wallH: 14, roofH: 12, scale: 0.74 },
  manor: { wallH: 22, roofH: 13, scale: 0.84 },
};

const v = (p: ScreenPoint) => new Phaser.Math.Vector2(p.x, p.y);
const up = (p: ScreenPoint, h: number): ScreenPoint => ({ x: p.x, y: p.y - h });
const lerp = (a: ScreenPoint, b: ScreenPoint, t: number): ScreenPoint => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const away = (p: ScreenPoint, from: ScreenPoint, px: number): ScreenPoint => {
  const len = Math.hypot(p.x - from.x, p.y - from.y) || 1;
  return { x: p.x + ((p.x - from.x) / len) * px, y: p.y + ((p.y - from.y) / len) * px };
};

function poly(g: Phaser.GameObjects.Graphics, color: number, pts: ScreenPoint[], alpha = 1): void {
  g.fillStyle(color, alpha).fillPoints(pts.map(v), true);
}

/**
 * Parallelogram lying on a wall: starts at fraction `t` along the wall's bottom edge a->b,
 * `w` px wide along the wall, from height `y0` to `y0 + h` above the ground.
 */
function onWall(a: ScreenPoint, b: ScreenPoint, t: number, w: number, y0: number, h: number): ScreenPoint[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const p0 = lerp(a, b, t);
  const p1 = lerp(a, b, t + w / len);
  return [up(p0, y0 + h), up(p1, y0 + h), up(p1, y0), up(p0, y0)];
}

function windowOn(g: Phaser.GameObjects.Graphics, a: ScreenPoint, b: ScreenPoint, t: number, y0: number, lit: boolean): void {
  const frame = onWall(a, b, t, 7, y0, 7);
  const glass = onWall(a, b, t + 0.02, 5, y0 + 1, 5);
  poly(g, GLASS.frame, frame);
  poly(g, lit ? GLASS.lit : GLASS.dark, glass);
  if (lit) {
    const shine = onWall(a, b, t + 0.03, 2, y0 + 3, 3);
    poly(g, GLASS.glow, shine);
  }
  // Cross bars.
  const mid = onWall(a, b, t + 0.02, 5, y0 + 3.5, 0.8);
  poly(g, GLASS.frame, mid);
}

function drawHouse(g: Phaser.GameObjects.Graphics, kind: StructureKind, roof: Roof, damaged: boolean, seed: number): void {
  const { wallH, roofH, scale } = SHAPES[kind];
  const c = GROUND;
  const hw = (TILE_W / 2) * scale;
  const hh = (TILE_H / 2) * scale;
  const T = { x: c.x, y: c.y - hh };
  const R = { x: c.x + hw, y: c.y };
  const B = { x: c.x, y: c.y + hh };
  const L = { x: c.x - hw, y: c.y };
  const rnd = new Phaser.Math.RandomDataGenerator([`house-${kind}-${seed}`]);

  // Contact shadow on the ground.
  poly(g, 0x000000, [up(away(T, c, 2), -1), away(R, c, 4), away(B, c, 3), away(L, c, 2)], 0.22);

  // Walls: left face (L-B) is lit, right face (B-R) in shade.
  poly(g, WALL.left, [L, B, up(B, wallH), up(L, wallH)]);
  poly(g, WALL.right, [B, R, up(R, wallH), up(B, wallH)]);
  // Stone foundation.
  poly(g, WALL.stoneL, [L, B, up(B, 3), up(L, 3)]);
  poly(g, WALL.stoneR, [B, R, up(R, 3), up(B, 3)]);
  g.fillStyle(0x6d675c);
  for (let i = 0; i < 6; i++) {
    const p = lerp(L, B, rnd.frac());
    g.fillRect(Math.round(p.x), Math.round(p.y - rnd.between(1, 2)), 2, 1);
  }

  // Timber frame: corner posts and a top beam.
  for (const [p, w] of [[L, 1], [B, 2], [R, 1]] as const) {
    g.fillStyle(TIMBER).fillRect(Math.round(p.x - w / 2), Math.round(p.y - wallH), w, wallH - 3);
  }
  poly(g, TIMBER, [up(L, wallH), up(B, wallH), up(B, wallH - 2), up(L, wallH - 2)]);
  poly(g, 0x5a3c25, [up(B, wallH), up(R, wallH), up(R, wallH - 2), up(B, wallH - 2)]);
  if (kind === 'manor') {
    // Floor beam between the two storeys.
    poly(g, TIMBER, [up(L, 12), up(B, 12), up(B, 11), up(L, 11)]);
    poly(g, 0x5a3c25, [up(B, 12), up(R, 12), up(R, 11), up(B, 11)]);
  }

  // Door on the lit wall, windows on both walls.
  const door = onWall(L, B, 0.2, 6, 0, 10);
  poly(g, OUTLINE, door);
  poly(g, 0x8a5530, onWall(L, B, 0.22, 4.5, 0, 9));
  poly(g, 0x6b3f22, onWall(L, B, 0.22, 4.5, 4.5, 0.8));
  const knob = lerp(L, B, 0.33);
  g.fillStyle(0xf2c94c).fillRect(Math.round(knob.x), Math.round(knob.y - 5), 1, 1);
  windowOn(g, L, B, 0.58, 4, !damaged);
  windowOn(g, B, R, 0.35, 4, !damaged);
  if (kind === 'manor') {
    windowOn(g, L, B, 0.2, 14, !damaged);
    windowOn(g, L, B, 0.58, 14, !damaged);
    windowOn(g, B, R, 0.35, 14, !damaged);
  }

  // Gable roof: ridge from the back-left gable to the front-right gable (on the shaded wall).
  const tl = up(T, wallH);
  const tr = up(R, wallH);
  const bl = up(L, wallH);
  const br = up(B, wallH);
  const ridgeBack = up(lerp(tl, bl, 0.5), roofH);
  const ridgeFront = up(lerp(br, tr, 0.5), roofH);
  // Gable end above the shaded wall.
  poly(g, WALL.right, [br, tr, ridgeFront]);
  poly(g, 0x5a3c25, [br, tr, up(tr, -1), up(br, -1)]);
  const attic = lerp(lerp(br, tr, 0.5), ridgeFront, 0.45);
  g.fillStyle(GLASS.frame).fillRect(Math.round(attic.x - 2), Math.round(attic.y - 2), 4, 4);
  g.fillStyle(damaged ? GLASS.dark : GLASS.lit).fillRect(Math.round(attic.x - 1), Math.round(attic.y - 1), 2, 2);

  // Eaves overhang the walls by a couple of pixels.
  const eave = (p: ScreenPoint, from: ScreenPoint) => away(p, from, 2.5);
  const backPlane = [ridgeBack, ridgeFront, eave(tr, br), eave(tl, bl)];
  const frontPlane = [ridgeBack, ridgeFront, eave(br, tr), eave(bl, tl)];
  const ridgeOverBack = away(ridgeBack, ridgeFront, 2);
  const ridgeOverFront = away(ridgeFront, ridgeBack, 2);
  backPlane[0] = ridgeOverBack;
  backPlane[1] = ridgeOverFront;
  frontPlane[0] = ridgeOverBack;
  frontPlane[1] = ridgeOverFront;

  // Chimney behind the ridge.
  const chimneyBase = lerp(lerp(ridgeBack, ridgeFront, 0.3), lerp(tl, tr, 0.3), 0.45);
  g.fillStyle(0x7d3a2c).fillRect(Math.round(chimneyBase.x - 2), Math.round(chimneyBase.y - 7), 3, 9);
  g.fillStyle(0x5c2a20).fillRect(Math.round(chimneyBase.x + 1), Math.round(chimneyBase.y - 7), 2, 9);
  g.fillStyle(0x3a3a3a).fillRect(Math.round(chimneyBase.x - 2), Math.round(chimneyBase.y - 8), 5, 1);

  poly(g, roof.dark, backPlane);
  poly(g, roof.light, frontPlane);
  // Tile rows, parallel to the eaves.
  for (const [plane, color] of [[backPlane, roof.line], [frontPlane, roof.dark]] as const) {
    const [r0, r1, e1, e0] = plane as [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
    for (const k of [0.28, 0.52, 0.76]) {
      const a = lerp(r0, e0, k);
      const b = lerp(r1, e1, k);
      g.lineStyle(1, color, 0.9).lineBetween(a.x, a.y, b.x, b.y);
      // Staggered tile joints.
      for (let j = 1; j < 6; j++) {
        const p = lerp(a, b, (j + (k === 0.52 ? 0.5 : 0)) / 6);
        const q = lerp(p, lerp(r0, r1, (j + 0.5) / 6), 0.12);
        g.lineBetween(p.x, p.y, q.x, q.y);
      }
    }
  }
  // Ridge cap and eave outline.
  g.lineStyle(2, roof.line).lineBetween(ridgeOverBack.x, ridgeOverBack.y, ridgeOverFront.x, ridgeOverFront.y);
  g.lineStyle(1, 0xffffff, 0.25).lineBetween(ridgeOverBack.x, ridgeOverBack.y + 1, ridgeOverFront.x, ridgeOverFront.y + 1);
  g.lineStyle(1, OUTLINE, 0.6).strokePoints([frontPlane[3]!, frontPlane[2]!].map(v), false);

  if (damaged) {
    // Hole in the roof with exposed rafters.
    const hole = [lerp(frontPlane[0]!, frontPlane[3]!, 0.35), lerp(lerp(frontPlane[0]!, frontPlane[1]!, 0.55), frontPlane[2]!, 0.3), lerp(lerp(frontPlane[1]!, frontPlane[2]!, 0.4), frontPlane[3]!, 0.25), lerp(frontPlane[3]!, frontPlane[2]!, 0.35)];
    poly(g, 0x2a1e18, hole);
    const h0 = hole[0]!;
    const h2 = hole[2]!;
    g.lineStyle(1, TIMBER).lineBetween(h0.x + 2, h0.y, h2.x - 1, h2.y + 1);
    // Cracks on both walls.
    g.lineStyle(1, 0x5d5346, 0.9);
    const crack = (a: ScreenPoint, b: ScreenPoint, t: number) => {
      let p = up(lerp(a, b, t), wallH - 2);
      for (let i = 0; i < 4; i++) {
        const q = { x: p.x + rnd.between(-2, 2), y: p.y + 2.5 };
        g.lineBetween(p.x, p.y, q.x, q.y);
        p = q;
      }
    };
    crack(L, B, 0.42);
    crack(B, R, 0.7);
    // Soot around the windows.
    g.fillStyle(0x2a2a2a, 0.35).fillCircle(lerp(L, B, 0.66).x, lerp(L, B, 0.66).y - 9, 4);
  }
}

function drawRubble(g: Phaser.GameObjects.Graphics, kind: StructureKind, roof: Roof, seed: number): void {
  const c = GROUND;
  const scale = SHAPES[kind].scale;
  const hw = (TILE_W / 2) * scale;
  const hh = (TILE_H / 2) * scale;
  const rnd = new Phaser.Math.RandomDataGenerator([`rubble-${kind}-${seed}`]);
  // Scorched footprint.
  poly(g, 0x2b2620, [{ x: c.x, y: c.y - hh }, { x: c.x + hw, y: c.y }, { x: c.x, y: c.y + hh }, { x: c.x - hw, y: c.y }], 0.75);
  // Stumps of the walls.
  poly(g, WALL.stoneL, [{ x: c.x - hw, y: c.y }, { x: c.x, y: c.y + hh }, { x: c.x, y: c.y + hh - 4 }, { x: c.x - hw, y: c.y - 3 }]);
  poly(g, WALL.stoneR, [{ x: c.x, y: c.y + hh }, { x: c.x + hw, y: c.y }, { x: c.x + hw, y: c.y - 2 }, { x: c.x, y: c.y + hh - 4 }]);
  // Heap of stones, roof tiles and beams, back to front.
  const pieces = Array.from({ length: 16 }, () => ({
    x: c.x + rnd.between(-hw + 5, hw - 5),
    y: c.y + rnd.between(-hh + 3, hh - 3),
    s: rnd.between(2, 4),
    color: rnd.pick([WALL.left, WALL.right, WALL.stoneL, roof.light, roof.dark, roof.dark]),
  })).sort((a, b) => a.y - b.y);
  for (const p of pieces) {
    const top = p.y - 3 - (hh - Math.abs(p.y - c.y)) * 0.5;
    g.fillStyle(OUTLINE, 0.6).fillRect(p.x - 1, top - 1, p.s + 2, p.s + 2);
    g.fillStyle(p.color).fillRect(p.x, top, p.s, p.s);
  }
  g.lineStyle(2, TIMBER);
  g.lineBetween(c.x - 8, c.y - 4, c.x + 4, c.y - 10);
  g.lineBetween(c.x + 2, c.y + 2, c.x + 11, c.y - 6);
}

export function houseRoofIndex(structureId: string): number {
  let h = 0;
  for (const ch of structureId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % ROOFS.length;
}

export const houseTextureKey = (s: Pick<Structure, 'id' | 'kind'>, state: HouseState) =>
  `house:${s.kind}:${houseRoofIndex(s.id)}:${state}`;

/** Bakes every texture needed for these structures (skips ones already baked). */
export function bakeHouseTextures(scene: Phaser.Scene, structures: readonly Structure[]): void {
  for (const s of structures) {
    const roof = ROOFS[houseRoofIndex(s.id)]!;
    for (const state of ['intact', 'damaged', 'rubble'] as const) {
      const key = houseTextureKey(s, state);
      if (scene.textures.exists(key)) continue;
      const g = scene.make.graphics({}, false);
      if (state === 'rubble') drawRubble(g, s.kind, roof, houseRoofIndex(s.id));
      else drawHouse(g, s.kind, roof, state === 'damaged', houseRoofIndex(s.id));
      g.generateTexture(key, TEX_W, TEX_H);
      g.destroy();
    }
  }
}

/** Origin that puts the tile's ground center on the image position. */
export const HOUSE_ORIGIN = { x: GROUND.x / TEX_W, y: GROUND.y / TEX_H };

/** Height of the roof top above the ground, for placing the HP bar. */
export function houseTop(kind: StructureKind): number {
  const { wallH, roofH, scale } = SHAPES[kind];
  return wallH + roofH + (TILE_H / 2) * scale * 0.5;
}

/** State shown for a structure's current HP. */
export function houseState(s: Structure): HouseState {
  return s.hp <= 0 ? 'rubble' : s.hp < s.maxHp ? 'damaged' : 'intact';
}
