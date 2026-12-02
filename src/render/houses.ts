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

/** What a structure looks like: its kind, or the Pokémon Center when it is the landmark to protect. */
export type HouseLook = StructureKind | 'center';

const SHAPES: Record<HouseLook, Shape> = {
  house: { wallH: 14, roofH: 12, scale: 0.74 },
  manor: { wallH: 22, roofH: 13, scale: 0.84 },
  center: { wallH: 17, roofH: 8, scale: 0.92 },
};

/** Pokémon Center colors: white walls, red roof and trim, blue glass. */
const CENTER = {
  wallL: 0xf6f3ec,
  wallR: 0xd6d1c6,
  trimL: 0xd8463c,
  trimR: 0xa8322b,
  roof: { light: 0xe0483d, dark: 0xb23229, line: 0x7e2019 },
  glass: 0x9fdcf5,
  glassShine: 0xe2f6ff,
  glassDark: 0x3d5561,
  frame: 0x8c96a3,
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

/**
 * The Pokémon Center, as in the games: white walls on a red base, a red hip roof, wide
 * sliding glass doors and the big Poké Ball sign above them.
 */
function drawCenter(g: Phaser.GameObjects.Graphics, damaged: boolean): void {
  const { wallH, roofH, scale } = SHAPES.center;
  const c = GROUND;
  const hw = (TILE_W / 2) * scale;
  const hh = (TILE_H / 2) * scale;
  const T = { x: c.x, y: c.y - hh };
  const R = { x: c.x + hw, y: c.y };
  const B = { x: c.x, y: c.y + hh };
  const L = { x: c.x - hw, y: c.y };
  const rnd = new Phaser.Math.RandomDataGenerator(['center']);

  poly(g, 0x000000, [up(away(T, c, 2), -1), away(R, c, 4), away(B, c, 3), away(L, c, 2)], 0.22);

  // White walls on a red base.
  poly(g, CENTER.wallL, [L, B, up(B, wallH), up(L, wallH)]);
  poly(g, CENTER.wallR, [B, R, up(R, wallH), up(B, wallH)]);
  poly(g, CENTER.trimL, [L, B, up(B, 3), up(L, 3)]);
  poly(g, CENTER.trimR, [B, R, up(R, 3), up(B, 3)]);
  // Corner edge and a red band under the roof.
  g.fillStyle(0xbfb9ad).fillRect(Math.round(B.x), Math.round(B.y - wallH), 1, wallH - 3);
  poly(g, CENTER.trimL, [up(L, wallH), up(B, wallH), up(B, wallH - 2), up(L, wallH - 2)]);
  poly(g, CENTER.trimR, [up(B, wallH), up(R, wallH), up(R, wallH - 2), up(B, wallH - 2)]);

  // Sliding glass doors on the lit wall.
  const glass = damaged ? CENTER.glassDark : CENTER.glass;
  poly(g, CENTER.frame, onWall(L, B, 0.3, 11, 0, 11));
  poly(g, glass, onWall(L, B, 0.32, 4.6, 0, 10));
  poly(g, glass, onWall(L, B, 0.5, 4.6, 0, 10));
  if (!damaged) {
    poly(g, CENTER.glassShine, onWall(L, B, 0.34, 1.2, 4, 5));
    poly(g, CENTER.glassShine, onWall(L, B, 0.52, 1.2, 4, 5));
  }
  // Doormat.
  const mat = lerp(L, B, 0.48);
  poly(g, 0x6d7480, [{ x: mat.x - 5, y: mat.y + 1 }, { x: mat.x + 1, y: mat.y + 4 }, { x: mat.x + 4, y: mat.y + 2 }, { x: mat.x - 2, y: mat.y - 1 }], 0.8);
  // Window band on the shaded wall.
  poly(g, CENTER.frame, onWall(B, R, 0.12, 20, 6, 6));
  poly(g, glass, onWall(B, R, 0.14, 8.5, 6.8, 4.4));
  poly(g, glass, onWall(B, R, 0.48, 8.5, 6.8, 4.4));

  // Hip roof: a short ridge between two sloped ends, overhanging the walls.
  const tl = up(T, wallH);
  const tr = up(R, wallH);
  const bl = up(L, wallH);
  const br = up(B, wallH);
  const eave = (p: ScreenPoint) => away(p, up(c, wallH), 2.5);
  const mid = up(c, wallH + roofH);
  const ridgeBack = lerp(up(lerp(tl, bl, 0.5), roofH), mid, 0.45);
  const ridgeFront = lerp(up(lerp(br, tr, 0.5), roofH), mid, 0.45);
  const [eTL, eTR, eBL, eBR] = [eave(tl), eave(tr), eave(bl), eave(br)];
  poly(g, CENTER.roof.dark, [eTL, eTR, ridgeFront, ridgeBack]);
  poly(g, CENTER.roof.dark, [eTL, ridgeBack, eBL]);
  const front = [ridgeBack, ridgeFront, eBR, eBL];
  poly(g, CENTER.roof.light, front);
  poly(g, CENTER.roof.dark, [eBR, eTR, ridgeFront]);
  // Roof seams and outline.
  g.lineStyle(1, CENTER.roof.line, 0.8);
  g.lineBetween(ridgeBack.x, ridgeBack.y, ridgeFront.x, ridgeFront.y);
  g.lineBetween(ridgeFront.x, ridgeFront.y, eBR.x, eBR.y);
  g.lineBetween(ridgeBack.x, ridgeBack.y, eBL.x, eBL.y);
  for (const k of [0.35, 0.7]) {
    const a = lerp(ridgeBack, eBL, k);
    const b = lerp(ridgeFront, eBR, k);
    g.lineStyle(1, CENTER.roof.dark, 0.7).lineBetween(a.x, a.y, b.x, b.y);
  }
  g.lineStyle(1, 0xffffff, 0.3).lineBetween(ridgeBack.x, ridgeBack.y + 1, ridgeFront.x, ridgeFront.y + 1);
  g.lineStyle(1, OUTLINE, 0.6).lineBetween(eBL.x, eBL.y, eBR.x, eBR.y);
  g.lineBetween(eBR.x, eBR.y, eTR.x, eTR.y);

  if (damaged) {
    const hole = [lerp(front[0]!, front[3]!, 0.3), lerp(lerp(front[0]!, front[1]!, 0.6), front[2]!, 0.25), lerp(lerp(front[1]!, front[2]!, 0.5), front[3]!, 0.2), lerp(front[3]!, front[2]!, 0.3)];
    poly(g, 0x2a1e18, hole);
    g.lineStyle(1, 0x5d5346, 0.9);
    const crack = (a: ScreenPoint, b: ScreenPoint, t: number) => {
      let p = up(lerp(a, b, t), wallH - 3);
      for (let i = 0; i < 4; i++) {
        const q = { x: p.x + rnd.between(-2, 2), y: p.y + 2.5 };
        g.lineBetween(p.x, p.y, q.x, q.y);
        p = q;
      }
    };
    crack(L, B, 0.15);
    crack(B, R, 0.85);
    g.fillStyle(0x2a2a2a, 0.3).fillCircle(lerp(L, B, 0.8).x, lerp(L, B, 0.8).y - 10, 4);
  }

  // The Poké Ball sign over the doors, sitting on the roof's edge.
  const sign = up(lerp(L, B, 0.47), wallH + 3);
  const r = 5.5;
  const tilt = damaged ? 0.35 : 0;
  g.fillStyle(OUTLINE).fillCircle(sign.x, sign.y, r + 1);
  g.fillStyle(damaged ? 0x9a3a32 : 0xe8453c).slice(sign.x, sign.y, r, Math.PI + tilt, tilt, false).fillPath();
  g.fillStyle(damaged ? 0xb9b4aa : 0xf7f7f7).slice(sign.x, sign.y, r, tilt, Math.PI + tilt, false).fillPath();
  const dx = Math.cos(tilt) * r;
  const dy = Math.sin(tilt) * r;
  g.lineStyle(1.5, OUTLINE).lineBetween(sign.x - dx, sign.y - dy, sign.x + dx, sign.y + dy);
  g.fillStyle(OUTLINE).fillCircle(sign.x, sign.y, 2);
  g.fillStyle(0xf7f7f7).fillCircle(sign.x, sign.y, 1.1);
  if (!damaged) g.fillStyle(0xffffff, 0.7).fillRect(Math.round(sign.x - 3), Math.round(sign.y - 4), 2, 1);
}

function drawRubble(g: Phaser.GameObjects.Graphics, kind: HouseLook, roof: Roof, seed: number): void {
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

export const houseTextureKey = (s: Pick<Structure, 'id' | 'kind'>, state: HouseState, look: HouseLook = s.kind) =>
  look === 'center' ? `house:center:${state}` : `house:${s.kind}:${houseRoofIndex(s.id)}:${state}`;

/** Bakes every texture needed for these structures (skips ones already baked). */
export function bakeHouseTextures(scene: Phaser.Scene, structures: readonly Structure[], lookOf: (s: Structure) => HouseLook = (s) => s.kind): void {
  for (const s of structures) {
    const look = lookOf(s);
    const roof = look === 'center' ? CENTER.roof : ROOFS[houseRoofIndex(s.id)]!;
    for (const state of ['intact', 'damaged', 'rubble'] as const) {
      const key = houseTextureKey(s, state, look);
      if (scene.textures.exists(key)) continue;
      const g = scene.make.graphics({}, false);
      if (state === 'rubble') drawRubble(g, look, roof, houseRoofIndex(s.id));
      else if (look === 'center') drawCenter(g, state === 'damaged');
      else drawHouse(g, s.kind, roof, state === 'damaged', houseRoofIndex(s.id));
      g.generateTexture(key, TEX_W, TEX_H);
      g.destroy();
    }
  }
}

/** Origin that puts the tile's ground center on the image position. */
export const HOUSE_ORIGIN = { x: GROUND.x / TEX_W, y: GROUND.y / TEX_H };

/** Height of the roof top above the ground, for placing the HP bar. */
export function houseTop(kind: HouseLook): number {
  const { wallH, roofH, scale } = SHAPES[kind];
  return wallH + roofH + (TILE_H / 2) * scale * 0.5;
}

/** State shown for a structure's current HP. */
export function houseState(s: Structure): HouseState {
  return s.hp <= 0 ? 'rubble' : s.hp < s.maxHp ? 'damaged' : 'intact';
}
