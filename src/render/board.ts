import Phaser from 'phaser';
import type { GameState, Position, Terrain } from '../engine';
import { diamond, elevation, gridToScreen, SLAB, TILE_H, TILE_W, type IsoOrigin, type ScreenPoint } from './iso';

/**
 * Flat isometric board with procedural pixel-art textures.
 * Everything is drawn once into a Graphics object, then baked into a single texture.
 */

type Rng = Phaser.Math.RandomDataGenerator;

interface TopStyle {
  /** Base colors for the checkerboard (even, odd tiles). */
  readonly base: readonly [number, number];
  readonly paint: (g: Phaser.GameObjects.Graphics, c: ScreenPoint, rnd: Rng) => void;
}

interface SideStyle {
  readonly lip: readonly [number, number];
  readonly face: readonly [number, number];
  readonly speckles: readonly number[];
}

const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;

const toPoints = (pts: ScreenPoint[]) => pts.map((p) => new Phaser.Math.Vector2(p.x, p.y));
const px = (g: Phaser.GameObjects.Graphics, x: number, y: number, color: number) =>
  g.fillStyle(color).fillRect(Math.round(x), Math.round(y), 1, 1);

/** True if (x, y) is inside the tile diamond centered on `c`, shrunk by `margin` px. */
function inside(c: ScreenPoint, x: number, y: number, margin = 0): boolean {
  return Math.abs(x + 0.5 - c.x) / (HALF_W - margin) + Math.abs(y + 0.5 - c.y) / (HALF_H - margin / 2) < 1;
}

/** Random integer point inside the diamond. */
function randomPoint(c: ScreenPoint, rnd: Rng, margin = 2): ScreenPoint {
  for (;;) {
    const x = c.x + rnd.between(-HALF_W, HALF_W);
    const y = c.y + rnd.between(-HALF_H, HALF_H);
    if (inside(c, x, y, margin)) return { x, y };
  }
}

/** Sprinkles single pixels of `colors` over roughly `density` of the tile surface. */
function speckle(g: Phaser.GameObjects.Graphics, c: ScreenPoint, rnd: Rng, density: number, colors: readonly number[]) {
  const count = Math.round(TILE_W * TILE_H * 0.5 * density);
  for (let i = 0; i < count; i++) {
    const p = randomPoint(c, rnd, 0);
    px(g, p.x, p.y, rnd.pick([...colors]));
  }
}

/** Short meadow grass: color noise, small tufts and the odd flower. */
const meadow: TopStyle = {
  base: [0x8db45c, 0x87ae57],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.08, [0x7aa04c, 0x7aa04c, 0x9fc46b]);
    for (let i = 0; i < 6; i++) {
      const p = randomPoint(c, rnd, 4);
      px(g, p.x, p.y, 0x6a9142);
      px(g, p.x - 1, p.y - 1, 0x6a9142);
      px(g, p.x + 1, p.y - 1, 0x6a9142);
      px(g, p.x, p.y - 1, 0x7aa04c);
      px(g, p.x - 1, p.y - 2, 0xa8cc72);
      px(g, p.x + 1, p.y - 2, 0xa8cc72);
    }
    if (rnd.frac() < 0.35) {
      const p = randomPoint(c, rnd, 6);
      const petal = rnd.pick([0xf4f1e0, 0xf2d65c, 0xe98fa8]);
      px(g, p.x, p.y, 0x5d8a3c);
      px(g, p.x, p.y - 1, 0xf6e27a);
      for (const [dx, dy] of [[-1, -1], [1, -1], [0, -2]] as const) px(g, p.x + dx, p.y + dy, petal);
    }
  },
};

/** Tall grass: dense blades with dark roots and light tips, drawn back to front. */
const tallGrass: TopStyle = {
  base: [0x5a9440, 0x56903d],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.1, [0x4a8236, 0x4a8236, 0x67a24a]);
    const blades = Array.from({ length: 42 }, () => randomPoint(c, rnd, 3)).sort((a, b) => a.y - b.y);
    for (const b of blades) {
      const h = rnd.between(3, 6);
      const lean = rnd.pick([-1, 0, 0, 1]);
      for (let i = 0; i < h; i++) {
        const t = i / (h - 1);
        const color = t < 0.35 ? 0x3d7530 : t < 0.8 ? 0x5ea545 : 0x94d06a;
        px(g, b.x + (t > 0.6 ? lean : 0), b.y - i, color);
      }
    }
  },
};

const water: TopStyle = {
  base: [0x3f7fb9, 0x3b7ab3],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.05, [0x3672aa, 0x4a8cc4]);
    for (let i = 0; i < 4; i++) {
      const p = randomPoint(c, rnd, 6);
      const len = rnd.between(3, 6);
      g.fillStyle(0x7fb4e0, 0.85).fillRect(p.x, p.y, len, 1);
      g.fillStyle(0x5f9bd0).fillRect(p.x + 1, p.y + 1, len - 2, 1);
    }
    if (rnd.frac() < 0.5) {
      const p = randomPoint(c, rnd, 6);
      px(g, p.x, p.y, 0xd6ecfa);
    }
  },
};

/** Flat placeholder for terrain whose relief is not drawn for now. */
const stone: TopStyle = {
  base: [0x9a948c, 0x948e86],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.12, [0x857f78, 0xaaa49b]);
  },
};

/** Cave floor: dark packed earth with pebbles and the odd crystal glint. */
const caveFloor: TopStyle = {
  base: [0x5b5450, 0x57504b],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.12, [0x4b4541, 0x6a625c, 0x4f4844]);
    for (let i = 0; i < 4; i++) {
      const p = randomPoint(c, rnd, 4);
      g.fillStyle(0x3e3935).fillRect(p.x, p.y, 2, 1);
      px(g, p.x, p.y - 1, 0x7a716a);
    }
    if (rnd.frac() < 0.2) {
      const p = randomPoint(c, rnd, 6);
      px(g, p.x, p.y, 0x9fd8ff);
      px(g, p.x, p.y - 1, 0xd8f0ff);
    }
  },
};

/** Pond water: the usual ripples, plus lily pads. */
const pondWater: TopStyle = {
  base: [0x3a78a8, 0x3673a2],
  paint(g, c, rnd) {
    water.paint(g, c, rnd);
    if (rnd.frac() < 0.45) {
      const p = randomPoint(c, rnd, 8);
      g.fillStyle(0x4f9a3a).fillEllipse(p.x, p.y, 7, 4);
      g.fillStyle(0x6fbf4f).fillEllipse(p.x - 1, p.y - 1, 4, 2);
      g.lineStyle(1, 0x3a78a8).lineBetween(p.x, p.y, p.x + 3, p.y - 1);
      if (rnd.frac() < 0.4) px(g, p.x + 1, p.y - 2, 0xf2a6c4);
    }
  },
};

/** Johto in autumn: ochre grass with fallen red and orange leaves. */
const autumnMeadow: TopStyle = {
  base: [0xb89a52, 0xb1934d],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.08, [0xa08440, 0xc9ac63, 0x9c7f3c]);
    for (let i = 0; i < 5; i++) {
      const p = randomPoint(c, rnd, 4);
      const leaf = rnd.pick([0xd9622b, 0xe8a33a, 0xb8432a, 0xf0c14a]);
      px(g, p.x, p.y, leaf);
      px(g, p.x + 1, p.y, leaf);
      px(g, p.x, p.y - 1, 0x6e4a2a);
    }
  },
};

/** Johto's tall grass: rust and amber blades. */
const autumnGrass: TopStyle = {
  base: [0xa8742f, 0xa26f2c],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.1, [0x8f5f24, 0xb98535]);
    const blades = Array.from({ length: 40 }, () => randomPoint(c, rnd, 3)).sort((a, b) => a.y - b.y);
    for (const b of blades) {
      const h = rnd.between(3, 6);
      for (let i = 0; i < h; i++) {
        const t = i / (h - 1);
        px(g, b.x, b.y - i, t < 0.35 ? 0x6e4219 : t < 0.8 ? 0xc97a2e : 0xf0b04a);
      }
    }
  },
};

/** Olivine's coast: pale sand with shells. */
const sand: TopStyle = {
  base: [0xe2cf98, 0xdcc891],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.1, [0xcdb97f, 0xeedcaa, 0xc7b278]);
    if (rnd.frac() < 0.3) {
      const p = randomPoint(c, rnd, 6);
      px(g, p.x, p.y, 0xf6e9d0);
      px(g, p.x + 1, p.y, 0xe7b8a8);
    }
  },
};

/** Mt. Silver: packed snow over rock. */
const snow: TopStyle = {
  base: [0xe8eef4, 0xe1e8ef],
  paint(g, c, rnd) {
    speckle(g, c, rnd, 0.1, [0xd2dbe5, 0xf7fbff, 0xc5cfda]);
    for (let i = 0; i < 3; i++) {
      const p = randomPoint(c, rnd, 5);
      g.fillStyle(0x9aa4ae).fillRect(p.x, p.y, 2, 1);
    }
  },
};

const TOP: Record<Terrain, TopStyle> = {
  plain: meadow,
  grass: tallGrass,
  water,
  rock: stone,
  building: stone,
};

const EARTH: SideStyle = {
  lip: [0x5f8a3c, 0x4e7531],
  face: [0x7a5a3b, 0x634831],
  speckles: [0x5b4129, 0x8a6c4c, 0x947f68],
};

const AUTUMN_EARTH: SideStyle = {
  lip: [0x9c7a3c, 0x846532],
  face: [0x7a5a3b, 0x634831],
  speckles: [0x5b4129, 0x8a6c4c, 0x947f68],
};

/** Surface style of a tile, by arena first, then by region. */
function topStyle(state: GameState, terrain: Terrain): TopStyle {
  if (terrain === 'plain') {
    if (state.arena === 'cave') return caveFloor;
    if (state.arena === 'peak') return snow;
    if (state.arena === 'coast') return sand;
    if (state.region === 'johto') return autumnMeadow;
  }
  if (terrain === 'grass' && state.region === 'johto') return autumnGrass;
  if (terrain === 'water' && state.arena === 'pond') return pondWater;
  return TOP[terrain];
}

const CAVE_SIDE: SideStyle = {
  lip: [0x6a625c, 0x5a534e],
  face: [0x4a4440, 0x3b3633],
  speckles: [0x2f2b28, 0x5a534e, 0x645b54],
};

const WATER_SIDE: SideStyle = {
  lip: [0x6fa6d6, 0x5f94c4],
  face: [0x2f6292, 0x27547e],
  speckles: [0x3a71a5, 0x234a70],
};

/**
 * Draws the left and right faces of the tile slab: a lip on top, then speckled earth.
 * `c` is the tile surface center; the slab always ends at the same depth below the ground.
 */
function drawSides(g: Phaser.GameObjects.Graphics, c: ScreenPoint, depth: number, style: SideStyle, rnd: Rng) {
  const [, right, bottom, left] = diamond(c) as [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
  const faces: [ScreenPoint, ScreenPoint][] = [
    [left, bottom],
    [bottom, right],
  ];
  const down = (p: ScreenPoint, dy: number) => ({ x: p.x, y: p.y + dy });
  faces.forEach(([a, b], i) => {
    g.fillStyle(style.face[i]!).fillPoints(toPoints([a, b, down(b, depth), down(a, depth)]), true);
    for (let k = 0; k < 26; k++) {
      const t = rnd.frac();
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t + rnd.between(4, depth - 1);
      px(g, x, y, rnd.pick([...style.speckles]));
    }
    // Shadow gradient: the slab darkens toward its base, like the blocks of Into the Breach.
    const bands = 8;
    for (let k = 0; k < bands; k++) {
      const y0 = 3 + ((depth - 3) * k) / bands;
      const y1 = 3 + ((depth - 3) * (k + 1)) / bands;
      g.fillStyle(0x000000, 0.04 + 0.5 * ((k + 1) / bands) ** 1.6);
      g.fillPoints(toPoints([down(a, y0), down(b, y0), down(b, y1), down(a, y1)]), true);
    }
    g.fillStyle(style.lip[i]!).fillPoints(toPoints([a, b, down(b, 3), down(a, 3)]), true);
    // Light edge under the lip and dark seams between blocks.
    g.lineStyle(1, 0xffffff, 0.12).lineBetween(a.x, a.y + 3.5, b.x, b.y + 3.5);
    g.lineStyle(1, 0x000000, 0.35);
    g.lineBetween(a.x, a.y, a.x, a.y + depth);
    g.lineBetween(b.x, b.y, b.x, b.y + depth);
  });
}

/** Darkens the far edges of a lowered tile where a higher bank casts a shadow on it. */
function drawBankShadow(g: Phaser.GameObjects.Graphics, state: GameState, pos: Position, c: ScreenPoint) {
  const [top, right, , left] = diamond(c) as [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
  const higher = (p: Position) => {
    const t = p.x >= 0 && p.y >= 0 && p.x < state.width && p.y < state.height ? state.tiles[p.y * state.width + p.x] : undefined;
    return t !== undefined && elevation(t.terrain) < elevation(state.tiles[pos.y * state.width + pos.x]?.terrain);
  };
  // Edge left->top borders (x-1, y); edge top->right borders (x, y-1).
  const edges: [Position, ScreenPoint, ScreenPoint][] = [
    [{ x: pos.x - 1, y: pos.y }, left, top],
    [{ x: pos.x, y: pos.y - 1 }, top, right],
  ];
  for (const [neighbor, a, b] of edges) {
    if (!higher(neighbor)) continue;
    // Band from the edge toward the center, about 4 px thick.
    const inward = (p: ScreenPoint) => ({ x: p.x + (c.x - p.x) * (4 / HALF_H), y: p.y + (c.y - p.y) * (4 / HALF_H) });
    g.fillStyle(0x1f4f7d, 0.55).fillPoints(toPoints([a, b, inward(b), inward(a)]), true);
  }
}

/** Soft drop shadow under the whole board so it floats above the background. */
function drawBoardShadow(g: Phaser.GameObjects.Graphics, state: GameState, origin: IsoOrigin) {
  const top = gridToScreen(origin, { x: 0, y: 0 });
  const right = gridToScreen(origin, { x: state.width - 1, y: 0 });
  const bottom = gridToScreen(origin, { x: state.width - 1, y: state.height - 1 });
  const left = gridToScreen(origin, { x: 0, y: state.height - 1 });
  const outline = [
    { x: top.x, y: top.y - TILE_H / 2 },
    { x: right.x + TILE_W / 2, y: right.y },
    { x: bottom.x, y: bottom.y + TILE_H / 2 },
    { x: left.x - TILE_W / 2, y: left.y },
  ];
  const cx = (outline[1]!.x + outline[3]!.x) / 2;
  const cy = (outline[0]!.y + outline[2]!.y) / 2;
  for (const [grow, alpha] of [[1.06, 0.1], [1.03, 0.14], [1.0, 0.2]] as const) {
    const pts = outline.map((p) => ({ x: cx + (p.x - cx) * grow, y: cy + (p.y - cy) * grow + SLAB + 10 }));
    g.fillStyle(0x000000, alpha).fillPoints(toPoints(pts), true);
  }
}

const BOARD_TEXTURE = 'board';

/** Draws the static board and bakes it into a single image at depth 0. */
export function drawBoard(scene: Phaser.Scene, state: GameState, origin: IsoOrigin, width: number, height: number): Phaser.GameObjects.Image {
  const g = scene.make.graphics({}, false);
  drawBoardShadow(g, state, origin);
  const order: Position[] = [];
  for (let y = 0; y < state.height; y++) for (let x = 0; x < state.width; x++) order.push({ x, y });
  order.sort((a, b) => a.x + a.y - (b.x + b.y));

  for (const pos of order) {
    const tile = state.tiles[pos.y * state.width + pos.x];
    if (!tile) continue;
    const ground = gridToScreen(origin, pos);
    const dip = elevation(tile.terrain);
    const c = { x: ground.x, y: ground.y + dip };
    // Seeded per tile so the board looks the same on every load.
    const rnd = new Phaser.Math.RandomDataGenerator([`tile-${pos.y * state.width + pos.x}`]);
    // Themed arenas: a cave floor, or a pond with lily pads.
    const style = topStyle(state, tile.terrain);

    // Land sides are drawn full height: next to lowered water, their top part stays visible as a bank.
    drawSides(g, c, SLAB - dip, tile.terrain === 'water' ? WATER_SIDE : state.arena === 'cave' || state.arena === 'peak' ? CAVE_SIDE : state.region === 'johto' ? AUTUMN_EARTH : EARTH, rnd);
    g.fillStyle(style.base[(pos.x + pos.y) % 2]!).fillPoints(toPoints(diamond(c)), true);
    style.paint(g, c, rnd);
    if (dip > 0) drawBankShadow(g, state, pos, c);
    g.lineStyle(1, 0x000000, 0.18).strokePoints(toPoints(diamond(c)), true);
  }

  if (scene.textures.exists(BOARD_TEXTURE)) scene.textures.remove(BOARD_TEXTURE);
  g.generateTexture(BOARD_TEXTURE, width, height);
  g.destroy();
  return scene.add.image(0, 0, BOARD_TEXTURE).setOrigin(0).setDepth(0);
}
