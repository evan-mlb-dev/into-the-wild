import Phaser from 'phaser';
import { TILE_H, TILE_W, type ScreenPoint } from './iso';

/**
 * Pixel-art mountain blocks for 'rock' tiles: a rocky base and one or two snow-capped peaks,
 * baked once per variant into a texture and drawn depth-sorted like houses.
 */

const TEX_W = 64;
const TEX_H = 84;
const GROUND: ScreenPoint = { x: TEX_W / 2, y: 64 };
export const MOUNTAIN_ORIGIN = { x: GROUND.x / TEX_W, y: GROUND.y / TEX_H };
const VARIANTS = 3;

/** Brown rock in the style of Into the Breach's mountains: lit, mid and shaded facets. */
const ROCK = [
  { light: 0xa88a68, mid: 0x7e6550, dark: 0x5a4636, ridge: 0xd2b88f, ground: 0x4e3f33 },
  { light: 0x9c8064, mid: 0x75604c, dark: 0x544233, ridge: 0xc9ae88, ground: 0x4a3c31 },
  { light: 0xae9070, mid: 0x836a54, dark: 0x5e4939, ridge: 0xd8bf96, ground: 0x524234 },
];
const OUTLINE = 0x241a13;

const v = (p: ScreenPoint) => new Phaser.Math.Vector2(p.x, p.y);
const lerp = (a: ScreenPoint, b: ScreenPoint, t: number): ScreenPoint => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** A point inside the quad (a0,b0 at the bottom, a1,b1 at the top): t goes up, u across. */
const inQuad = (a0: ScreenPoint, b0: ScreenPoint, a1: ScreenPoint, b1: ScreenPoint, t: number, u: number) => lerp(lerp(a0, a1, t), lerp(b0, b1, t), u);

/** Rock grain on one face: speckles, short horizontal strata and a few pebbles. */
function grain(g: Phaser.GameObjects.Graphics, a0: ScreenPoint, b0: ScreenPoint, a1: ScreenPoint, b1: ScreenPoint, light: number, dark: number, area: number, rnd: Phaser.Math.RandomDataGenerator) {
  for (let i = 0; i < area; i++) {
    const p = inQuad(a0, b0, a1, b1, rnd.realInRange(0.05, 0.9), rnd.realInRange(0.1, 0.9));
    g.fillStyle(rnd.frac() < 0.6 ? dark : light, rnd.realInRange(0.5, 0.9)).fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
  }
  // Strata: short lines following the face's slope, with a lit lip under each.
  for (let i = 0; i < Math.ceil(area / 12); i++) {
    const t = rnd.realInRange(0.15, 0.75);
    const u = rnd.realInRange(0.1, 0.55);
    const p = inQuad(a0, b0, a1, b1, t, u);
    const q = inQuad(a0, b0, a1, b1, t, u + rnd.realInRange(0.2, 0.35));
    g.lineStyle(1, dark, 0.8).lineBetween(p.x, p.y, q.x, q.y);
    g.lineStyle(1, light, 0.5).lineBetween(p.x, p.y + 1, q.x, q.y + 1);
  }
  // Pebbles: 2x2 bumps with a lit top.
  for (let i = 0; i < Math.ceil(area / 20); i++) {
    const p = inQuad(a0, b0, a1, b1, rnd.realInRange(0.05, 0.5), rnd.realInRange(0.15, 0.85));
    g.fillStyle(dark).fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
    g.fillStyle(light).fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
  }
}

/**
 * One rocky mound: a truncated pyramid on an isometric diamond footprint (aligned with the board
 * axes), with a small rounded cap instead of a sharp tip, bumpy flanks and grainy faces.
 * The left faces are lit, the right face is shaded. `size` scales the footprint (1 = whole tile).
 */
function peak(g: Phaser.GameObjects.Graphics, base: ScreenPoint, size: number, height: number, rock: (typeof ROCK)[number], rnd: Phaser.Math.RandomDataGenerator) {
  const hw = (TILE_W / 2) * size;
  const hh = (TILE_H / 2) * size;
  const L = { x: base.x - hw, y: base.y };
  const B = { x: base.x, y: base.y + hh };
  const R = { x: base.x + hw, y: base.y };
  // Top cap: a small diamond, a third of the footprint, nudged a bit.
  const top = { x: base.x + rnd.between(-1, 1), y: base.y - height };
  const k = 0.32;
  const TL = { x: top.x - hw * k, y: top.y };
  const TB = { x: top.x, y: top.y + hh * k };
  const TR = { x: top.x + hw * k, y: top.y };
  const TT = { x: top.x, y: top.y - hh * k };
  // Bumpy silhouette: a bulge halfway up each outer flank.
  const ML = { x: lerp(L, TL, 0.5).x - rnd.between(1, 2), y: lerp(L, TL, 0.5).y };
  const MR = { x: lerp(R, TR, 0.5).x + rnd.between(1, 2), y: lerp(R, TR, 0.5).y };
  const F = lerp(L, B, 0.5);
  const SF = lerp(TL, TB, 0.5);
  const MF = lerp(F, SF, 0.5);
  // Lit face (split by a soft fold), shaded face, then the cap.
  g.fillStyle(rock.light).fillPoints([L, F, MF, SF, TL, ML].map(v), true);
  g.fillStyle(rock.mid).fillPoints([F, B, TB, SF, MF].map(v), true);
  g.fillStyle(rock.dark).fillPoints([B, R, MR, TR, TB].map(v), true);
  g.fillStyle(rock.ridge).fillPoints([TL, TB, TR, TT].map(v), true);
  g.fillStyle(rock.light).fillPoints([TB, TR, lerp(TR, TT, 0.5), lerp(TB, TT, 0.5)].map(v), true);
  // Texture: more grain on bigger faces.
  const area = Math.round(14 * size * (height / 20));
  grain(g, L, F, TL, SF, rock.ridge, rock.mid, area, rnd);
  grain(g, F, B, SF, TB, rock.light, rock.dark, area, rnd);
  grain(g, B, R, TB, TR, rock.mid, OUTLINE, area, rnd);
  // Front edge and fold catch the light; outline last.
  g.lineStyle(1, rock.ridge, 0.7).lineBetween(TB.x, TB.y, B.x, B.y);
  g.lineStyle(1, OUTLINE, 0.75).strokePoints([L, ML, TL, TT, TR, MR, R].map(v), false);
  g.lineStyle(1, OUTLINE, 0.5).strokePoints([L, B, R].map(v), false);
}

function drawMountain(g: Phaser.GameObjects.Graphics, variant: number) {
  const rock = ROCK[variant % ROCK.length]!;
  const rnd = new Phaser.Math.RandomDataGenerator([`mountain-${variant}`]);
  const c = GROUND;
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;
  // Rocky ground under the peaks.
  g.fillStyle(rock.ground).fillPoints([{ x: c.x, y: c.y - hh }, { x: c.x + hw, y: c.y }, { x: c.x, y: c.y + hh }, { x: c.x - hw, y: c.y }].map(v), true);
  for (let i = 0; i < 14; i++) g.fillStyle(rnd.pick([rock.dark, rock.mid])).fillRect(c.x + rnd.between(-16, 16), c.y + rnd.between(-7, 9), 2, 1);
  // Peaks placed along the iso axes, back to front so the tallest front one overlaps the others.
  // Each footprint stays inside the tile diamond.
  peak(g, { x: c.x + hw * 0.35, y: c.y - hh * 0.3 }, 0.35, 13 + variant * 2, rock, rnd);
  peak(g, { x: c.x - hw * 0.4, y: c.y - hh * 0.15 }, 0.4, 11 + (variant % 2) * 3, rock, rnd);
  peak(g, { x: c.x, y: c.y + hh * 0.2 }, 0.75, 22 + variant * 2, rock, rnd);
}

export const mountainTextureKey = (variant: number) => `mountain:${variant % VARIANTS}`;

export function bakeMountainTextures(scene: Phaser.Scene): void {
  for (let i = 0; i < VARIANTS; i++) {
    const key = mountainTextureKey(i);
    if (scene.textures.exists(key)) continue;
    const g = scene.make.graphics({}, false);
    drawMountain(g, i);
    g.generateTexture(key, TEX_W, TEX_H);
    g.destroy();
  }
}
