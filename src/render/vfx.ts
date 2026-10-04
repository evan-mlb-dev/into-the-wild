import Phaser from 'phaser';
import type { MoveDef, PokeType } from '../engine';
import type { ScreenPoint } from './iso';

/**
 * A distinct visual effect for every attack: beams, bolts, orbs, volleys, whips, lobbed
 * objects, slashes, bites, punches, dashes and shockwave rings, each tinted per move.
 * `playMoveVfx` resolves when the hit lands, so damage animations follow right after.
 */

type Kind = 'beam' | 'bolt' | 'orb' | 'volley' | 'needle' | 'whip' | 'lob' | 'slash' | 'bite' | 'punch' | 'dash' | 'ring';
type LobShape = 'boulder' | 'bone' | 'egg' | 'blob' | 'seeds' | 'sphere';

interface Spec {
  readonly kind: Kind;
  readonly color: number;
  readonly color2?: number;
  /** For lobs: what flies through the air. For rings: particles on the ring. */
  readonly shape?: LobShape;
  readonly big?: boolean;
  /** Shake the camera on impact. */
  readonly shake?: boolean;
}

const C = {
  water: 0x4fa3ff,
  foam: 0xd8efff,
  fire: 0xff7a2f,
  flame: 0xffd24a,
  electric: 0xffe23a,
  grass: 0x6fd14a,
  leaf: 0xb8f07a,
  poison: 0xb15bff,
  ground: 0xc79a5a,
  rock: 0x9a8f80,
  fighting: 0xff6a4a,
  psychic: 0xff6fb0,
  ghost: 0x6a4a9a,
  dark: 0x5a4a5a,
  ice: 0xa8e6ff,
  steel: 0xd0d6e0,
  normal: 0xf2f2f2,
  bug: 0xb5d43a,
  flying: 0xd8e4ff,
  dragon: 0x8a6aff,
};

/** One spec per move: what makes each attack look like itself. */
const SPECS: Record<string, Spec> = {
  // Line shots.
  'water-gun': { kind: 'beam', color: C.water, color2: C.foam },
  'hydro-pump': { kind: 'beam', color: C.water, color2: C.foam, big: true, shake: true },
  'ice-beam': { kind: 'beam', color: C.ice, color2: 0xffffff },
  psystrike: { kind: 'beam', color: C.psychic, color2: 0xffd6ea, big: true },
  'thunder-shock': { kind: 'bolt', color: C.electric, color2: 0xffffff },
  thunderbolt: { kind: 'bolt', color: C.electric, color2: 0xffffff, big: true, shake: true },
  'electro-ball': { kind: 'orb', color: C.electric, color2: 0xffffff },
  'water-pulse': { kind: 'orb', color: C.water, color2: C.foam },
  'aura-sphere': { kind: 'orb', color: 0x5fa8ff, color2: 0xffffff },
  'focus-blast': { kind: 'orb', color: C.fighting, color2: 0xffe0b0, big: true },
  'mud-shot': { kind: 'orb', color: C.ground, color2: 0x8a6a3a },
  'bubble-beam': { kind: 'volley', color: C.water, color2: C.foam },
  'grass-knot': { kind: 'volley', color: C.grass, color2: C.leaf },
  'poison-sting': { kind: 'needle', color: C.poison, color2: 0xe3c2ff },
  // Pulls.
  'vine-whip': { kind: 'whip', color: C.grass, color2: C.leaf },
  'power-whip': { kind: 'whip', color: 0x3f9a2a, color2: C.leaf, big: true },
  wrap: { kind: 'whip', color: 0x9b6fd0, color2: 0xe0d0ff },
  confusion: { kind: 'whip', color: C.psychic, color2: 0xffd6ea },
  // Lobs.
  barrage: { kind: 'lob', color: 0xf4ecd6, shape: 'egg' },
  'bullet-seed': { kind: 'lob', color: 0xa07a3a, shape: 'seeds' },
  bubble: { kind: 'lob', color: C.water, shape: 'sphere' },
  'rock-throw': { kind: 'lob', color: C.rock, shape: 'boulder', shake: true },
  'rock-slide': { kind: 'lob', color: C.rock, shape: 'boulder', big: true, shake: true },
  bonemerang: { kind: 'lob', color: 0xf4ecd6, shape: 'bone' },
  'mud-slap': { kind: 'lob', color: C.ground, shape: 'blob' },
  acid: { kind: 'lob', color: C.poison, shape: 'blob' },
  psychic: { kind: 'lob', color: C.psychic, shape: 'sphere', big: true },
  // Close-range strikes.
  scratch: { kind: 'slash', color: 0xffffff },
  'metal-claw': { kind: 'slash', color: C.steel, color2: 0xffffff },
  'fury-cutter': { kind: 'slash', color: C.bug },
  'cross-chop': { kind: 'slash', color: C.fighting, big: true, shake: true },
  bite: { kind: 'bite', color: 0xffffff, color2: C.dark },
  crunch: { kind: 'bite', color: 0xffffff, color2: C.dark, big: true },
  'fire-fang': { kind: 'bite', color: C.flame, color2: C.fire },
  'thunder-fang': { kind: 'bite', color: C.electric, color2: 0xffffff },
  'hyper-fang': { kind: 'bite', color: 0xffffff, color2: 0xd0d0d0, big: true },
  'leech-life': { kind: 'bite', color: C.bug, color2: 0xff5a5a },
  absorb: { kind: 'bite', color: C.grass, color2: C.leaf },
  'karate-chop': { kind: 'punch', color: C.fighting, color2: 0xffffff },
  'knock-off': { kind: 'punch', color: C.dark, color2: 0xc8b0ff },
  'low-kick': { kind: 'punch', color: C.fighting, color2: 0xffd0a0 },
  'heavy-slam': { kind: 'punch', color: C.steel, color2: 0xffffff, big: true, shake: true },
  dig: { kind: 'punch', color: C.ground, color2: 0x8a6a3a, shake: true },
  tackle: { kind: 'dash', color: 0xffffff },
  'quick-attack': { kind: 'dash', color: 0xffffff, color2: 0xd8e8ff },
  'take-down': { kind: 'dash', color: 0xf2e0c0, big: true },
  peck: { kind: 'dash', color: C.flying, color2: 0xffffff },
  'wing-attack': { kind: 'dash', color: C.flying, color2: 0xffffff },
  'fury-attack': { kind: 'dash', color: 0xffe0a0 },
  'flame-wheel': { kind: 'dash', color: C.fire, color2: C.flame },
  'flare-blitz': { kind: 'dash', color: C.fire, color2: C.flame, big: true, shake: true },
  'aqua-tail': { kind: 'dash', color: C.water, color2: C.foam },
  // Around the user.
  magnitude: { kind: 'ring', color: C.ground, color2: 0x8a6a3a, shake: true },
  earthquake: { kind: 'ring', color: C.ground, color2: 0x8a6a3a, big: true, shake: true },
  surf: { kind: 'ring', color: C.water, color2: C.foam, big: true },
  'low-sweep': { kind: 'ring', color: 0xffffff, color2: C.fighting },
  'flame-burst': { kind: 'ring', color: C.fire, color2: C.flame },
  'lava-plume': { kind: 'ring', color: 0xff4a1a, color2: C.flame, big: true },
  'petal-blizzard': { kind: 'ring', color: 0xff9ac8, color2: 0xffffff, shape: 'seeds' },
  twister: { kind: 'ring', color: C.dragon, color2: 0xd0c0ff },
  ember: { kind: 'bite', color: C.fire, color2: C.flame },
  flamethrower: { kind: 'beam', color: C.fire, color2: C.flame },
  'heat-wave': { kind: 'ring', color: C.fire, color2: C.flame, big: true },
  'seismic-toss': { kind: 'punch', color: C.fighting, color2: 0xffe0b0 },
  'dynamic-punch': { kind: 'punch', color: C.fighting, color2: 0xffe0b0, big: true, shake: true },
  whirlpool: { kind: 'orb', color: C.water, color2: C.foam, big: true },
  'hydro-cannon': { kind: 'beam', color: C.water, color2: C.foam, big: true, shake: true },
  'sleep-powder': { kind: 'ring', color: 0x8a7fd8, color2: 0xe0d8ff },
  discharge: { kind: 'bolt', color: C.electric, color2: 0xffffff },
  'rock-drop': { kind: 'lob', color: C.rock, shape: 'boulder', shake: true },
  'flame-charge': { kind: 'dash', color: C.fire, color2: C.flame },
  'extreme-speed': { kind: 'dash', color: 0xffffff, color2: 0xd8e8ff, big: true, shake: true },
  roar: { kind: 'ring', color: 0xe6ebf2, color2: 0xffffff },
  'aqua-ring': { kind: 'orb', color: 0x7fd0ff, color2: 0xffffff },
  'confuse-ray': { kind: 'orb', color: 0xff9ad5, color2: 0xffd6ea },
  teleport: { kind: 'whip', color: C.psychic, color2: 0xffd6ea },
  'psychic-pull': { kind: 'whip', color: C.psychic, color2: 0xffd6ea, big: true },
  'acid-armor': { kind: 'ring', color: 0xb15bff, color2: 0xe3c2ff },
  'volt-bolt': { kind: 'bolt', color: C.electric, color2: 0xffffff, big: true },
  'pin-missile': { kind: 'ring', color: 0xb8d86b, color2: 0xffffff },
  'dragon-wrap': { kind: 'whip', color: 0x9b6fd0, color2: 0xe0d0ff },
  'dragon-dance': { kind: 'ring', color: C.dragon, color2: 0xd0c0ff },
  fly: { kind: 'ring', color: 0xcfe8ff, color2: 0xffffff, big: true },
  hurricane: { kind: 'ring', color: 0xcfe8ff, color2: 0xffffff, big: true },
  'dragon-rage': { kind: 'orb', color: C.dragon, color2: 0xd0c0ff },
  'dragon-pulse': { kind: 'beam', color: C.dragon, color2: 0xd0c0ff },
  'dragon-tail': { kind: 'dash', color: C.dragon, color2: 0xd0c0ff },
  outrage: { kind: 'dash', color: C.dragon, color2: 0xff9a7a, big: true, shake: true },
  'poison-powder': { kind: 'ring', color: C.poison, color2: 0xe3c2ff, shape: 'seeds' },
};

const TYPE_TINT: Partial<Record<PokeType, number>> = C;

/** Fallback for moves without a spec: shape from the targeting pattern, color from the type. */
function specFor(move: MoveDef): Spec {
  const known = SPECS[move.id];
  if (known) return known;
  const color = TYPE_TINT[move.type] ?? 0xffffff;
  const kind: Kind = move.pattern === 'projectile' ? 'orb' : move.pattern === 'pull' ? 'whip' : move.pattern === 'artillery' ? 'lob' : move.pattern === 'around' ? 'ring' : 'punch';
  return { kind, color, shape: 'sphere' };
}

export interface VfxContext {
  readonly scene: Phaser.Scene;
  readonly depth: number;
  /** Ground points of the user, of the tile that gets hit, and of the aimed tile. */
  readonly from: ScreenPoint;
  readonly hit: ScreenPoint;
  readonly target: ScreenPoint;
  /** Ground points of the user's neighbors (for around moves). */
  readonly around: readonly ScreenPoint[];
  /** Height at which shots travel above the ground. */
  readonly shotHeight: number;
}

const tween = (scene: Phaser.Scene, config: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((resolve) => scene.tweens.add({ ...config, onComplete: () => resolve() }));
const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((resolve) => scene.time.delayedCall(ms, resolve));

/** Short-lived colored sparks flying out of a point. */
function sparks(ctx: VfxContext, at: ScreenPoint, color: number, count: number, spread = 12): void {
  const { scene } = ctx;
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const s = scene.add.rectangle(at.x, at.y, 2, 2, color).setDepth(ctx.depth);
    void tween(scene, {
      targets: s,
      x: at.x + Math.cos(a) * spread * (0.6 + Math.random() * 0.6),
      y: at.y + Math.sin(a) * spread * 0.6 * (0.6 + Math.random() * 0.6),
      alpha: 0,
      duration: 260 + Math.random() * 160,
      ease: 'Quad.easeOut',
    }).then(() => s.destroy());
  }
}

/** Impact flash: a bright disc and a ring, sized by `big`. */
function impact(ctx: VfxContext, at: ScreenPoint, spec: Spec): void {
  const { scene } = ctx;
  const r = spec.big ? 9 : 6;
  const flash = scene.add.circle(at.x, at.y, r, spec.color2 ?? 0xffffff, 0.9).setDepth(ctx.depth);
  const ring = scene.add.circle(at.x, at.y, r).setStrokeStyle(2, spec.color, 1).setDepth(ctx.depth);
  void tween(scene, { targets: flash, scale: 1.8, alpha: 0, duration: 220 }).then(() => flash.destroy());
  void tween(scene, { targets: ring, scale: spec.big ? 3 : 2.2, alpha: 0, duration: 320 }).then(() => ring.destroy());
  sparks(ctx, at, spec.color, spec.big ? 12 : 8, spec.big ? 18 : 12);
  if (spec.shake) scene.cameras.main.shake(spec.big ? 180 : 110, spec.big ? 0.006 : 0.004);
}

const raised = (p: ScreenPoint, h: number): ScreenPoint => ({ x: p.x, y: p.y - h });

async function beam(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const a = raised(ctx.from, ctx.shotHeight);
  const b = raised(ctx.hit, ctx.shotHeight / 2);
  const g = scene.add.graphics().setDepth(ctx.depth);
  const t = { v: 0 };
  const width = spec.big ? 5 : 3;
  await tween(scene, {
    targets: t,
    v: 1,
    duration: spec.big ? 240 : 170,
    onUpdate: () => {
      const x = a.x + (b.x - a.x) * t.v;
      const y = a.y + (b.y - a.y) * t.v;
      g.clear();
      g.lineStyle(width + 2, spec.color, 0.5).lineBetween(a.x, a.y, x, y);
      g.lineStyle(width, spec.color, 1).lineBetween(a.x, a.y, x, y);
      g.lineStyle(1, spec.color2 ?? 0xffffff, 1).lineBetween(a.x, a.y, x, y);
    },
  });
  impact(ctx, b, spec);
  void tween(scene, { targets: g, alpha: 0, duration: 180 }).then(() => g.destroy());
}

async function bolt(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const a = raised(ctx.from, ctx.shotHeight);
  const b = raised(ctx.hit, ctx.shotHeight / 2);
  const g = scene.add.graphics().setDepth(ctx.depth);
  for (let flicker = 0; flicker < (spec.big ? 3 : 2); flicker++) {
    g.clear();
    const pts: ScreenPoint[] = [a];
    const n = 7;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      pts.push({ x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * 10, y: a.y + (b.y - a.y) * t + (Math.random() - 0.5) * 10 });
    }
    pts.push(b);
    for (const [w, c] of [[spec.big ? 5 : 3, spec.color], [1, spec.color2 ?? 0xffffff]] as const) {
      g.lineStyle(w, c, 1);
      for (let i = 0; i < pts.length - 1; i++) g.lineBetween(pts[i]!.x, pts[i]!.y, pts[i + 1]!.x, pts[i + 1]!.y);
    }
    await wait(scene, 60);
  }
  impact(ctx, b, spec);
  void tween(scene, { targets: g, alpha: 0, duration: 140 }).then(() => g.destroy());
}

async function travel(ctx: VfxContext, make: () => Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform, duration: number, delay = 0, spin = 0): Promise<void> {
  const { scene } = ctx;
  const a = raised(ctx.from, ctx.shotHeight);
  const b = raised(ctx.hit, ctx.shotHeight / 2);
  if (delay) await wait(scene, delay);
  const o = make();
  o.setPosition(a.x, a.y);
  (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(ctx.depth);
  await tween(scene, { targets: o, x: b.x, y: b.y, angle: spin, duration, ease: 'Quad.easeIn' });
  o.destroy();
}

async function orb(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const r = spec.big ? 6 : 4;
  await travel(ctx, () => {
    const c = scene.add.container(0, 0);
    c.add([scene.add.circle(0, 0, r + 2, spec.color, 0.35), scene.add.circle(0, 0, r, spec.color), scene.add.circle(-1, -1, r / 2, spec.color2 ?? 0xffffff)]);
    scene.tweens.add({ targets: c, scale: 1.2, duration: 80, yoyo: true, repeat: -1 });
    return c;
  }, 260);
  impact(ctx, raised(ctx.hit, ctx.shotHeight / 2), spec);
}

async function volley(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const shots = [0, 70, 140].map((d) =>
    travel(ctx, () => scene.add.circle(0, 0, 2.5, d === 70 ? (spec.color2 ?? spec.color) : spec.color).setStrokeStyle(1, 0xffffff, 0.6), 220, d),
  );
  await Promise.all(shots);
  impact(ctx, raised(ctx.hit, ctx.shotHeight / 2), spec);
}

async function needle(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const a = raised(ctx.from, ctx.shotHeight);
  const b = raised(ctx.hit, ctx.shotHeight / 2);
  const angle = Phaser.Math.RadToDeg(Math.atan2(b.y - a.y, b.x - a.x));
  await travel(ctx, () => scene.add.rectangle(0, 0, 9, 2, spec.color).setAngle(angle), 140);
  impact(ctx, b, spec);
}

async function whip(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const a = raised(ctx.from, ctx.shotHeight * 0.7);
  const b = raised(ctx.hit, ctx.shotHeight * 0.4);
  const g = scene.add.graphics().setDepth(ctx.depth);
  const t = { v: 0 };
  const draw = () => {
    g.clear();
    const x = a.x + (b.x - a.x) * t.v;
    const y = a.y + (b.y - a.y) * t.v;
    // Slightly wavy lash.
    const mx = (a.x + x) / 2 + Math.sin(t.v * Math.PI * 3) * 4;
    const my = (a.y + y) / 2 - 6;
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(a.x, a.y), new Phaser.Math.Vector2(mx, my), new Phaser.Math.Vector2(x, y));
    g.lineStyle(spec.big ? 4 : 3, spec.color, 1);
    curve.draw(g, 16);
    g.lineStyle(1, spec.color2 ?? 0xffffff, 0.9);
    curve.draw(g, 16);
  };
  await tween(scene, { targets: t, v: 1, duration: 180, ease: 'Quad.easeOut', onUpdate: draw });
  impact(ctx, b, spec);
  await tween(scene, { targets: t, v: 0, duration: 160, ease: 'Quad.easeIn', onUpdate: draw });
  g.destroy();
}

function lobObject(scene: Phaser.Scene, spec: Spec): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0);
  const big = spec.big ? 1.4 : 1;
  switch (spec.shape) {
    case 'boulder':
      c.add([scene.add.circle(0, 0, 5 * big, 0x5a5249), scene.add.circle(-1, -1, 4 * big, spec.color), scene.add.rectangle(-2, -2, 2, 1, 0xd0c8bc)]);
      break;
    case 'bone':
      c.add([scene.add.rectangle(0, 0, 10, 2, spec.color), scene.add.circle(-5, -1, 1.6, spec.color), scene.add.circle(-5, 1, 1.6, spec.color), scene.add.circle(5, -1, 1.6, spec.color), scene.add.circle(5, 1, 1.6, spec.color)]);
      break;
    case 'egg':
      c.add([scene.add.ellipse(0, 0, 6, 8, spec.color).setStrokeStyle(1, 0x8a7a5a), scene.add.rectangle(1, -1, 2, 2, 0xffffff)]);
      break;
    case 'seeds':
      for (let i = 0; i < 4; i++) c.add(scene.add.circle((i - 1.5) * 3, (i % 2) * 2, 1.6, spec.color));
      break;
    case 'blob':
      c.add([scene.add.circle(0, 0, 4 * big, spec.color), scene.add.circle(3, 2, 2, spec.color), scene.add.circle(-1, -2, 1, 0xffffff, 0.6)]);
      break;
    default:
      c.add([scene.add.circle(0, 0, 4 * big, spec.color, 0.85), scene.add.circle(-1, -1, 1.5, 0xffffff)]);
  }
  return c;
}

async function lob(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const a = raised(ctx.from, ctx.shotHeight);
  const b = ctx.target;
  const o = lobObject(scene, spec).setDepth(ctx.depth);
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const h = 24 + dist * 0.35;
  const t = { v: 0 };
  await tween(scene, {
    targets: t,
    v: 1,
    duration: 380,
    ease: 'Sine.easeInOut',
    onUpdate: () => {
      o.setPosition(a.x + (b.x - a.x) * t.v, a.y + (b.y - a.y) * t.v - Math.sin(t.v * Math.PI) * h);
      if (spec.shape === 'bone' || spec.shape === 'boulder') o.setAngle(t.v * 540);
    },
  });
  o.destroy();
  impact(ctx, b, spec);
  // Dust ring on landing.
  const dust = scene.add.ellipse(b.x, b.y, 14, 6).setStrokeStyle(1, 0xd8c8a8, 0.9).setDepth(ctx.depth);
  void tween(scene, { targets: dust, scaleX: 2.2, scaleY: 2.2, alpha: 0, duration: 300 }).then(() => dust.destroy());
}

async function slash(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const at = raised(ctx.hit, 10);
  const g = scene.add.graphics().setDepth(ctx.depth);
  const lines = spec.big ? [[-7, -7, 7, 7], [7, -7, -7, 7]] : [[-7, -6, 5, 6], [-4, -8, 8, 4], [-9, -3, 2, 8]];
  for (const [x1, y1, x2, y2] of lines) {
    g.lineStyle(3, spec.color, 1).lineBetween(at.x + x1!, at.y + y1!, at.x + x2!, at.y + y2!);
    g.lineStyle(1, spec.color2 ?? 0xffffff, 1).lineBetween(at.x + x1!, at.y + y1!, at.x + x2!, at.y + y2!);
    await wait(scene, 45);
  }
  impact(ctx, at, spec);
  void tween(scene, { targets: g, alpha: 0, duration: 200 }).then(() => g.destroy());
}

async function bite(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const at = raised(ctx.hit, 10);
  const size = spec.big ? 9 : 7;
  const jaw = (up: boolean) => {
    const g = scene.add.graphics().setDepth(ctx.depth);
    g.fillStyle(spec.color2 ?? 0x333333).fillRect(-size, 0, size * 2, 2);
    g.fillStyle(spec.color);
    for (let i = -size + 1; i < size; i += 3) g.fillTriangle(i, 0, i + 2, 0, i + 1, up ? 4 : -4);
    g.setPosition(at.x, at.y + (up ? -10 : 10));
    return g;
  };
  const top = jaw(true);
  const bottom = jaw(false);
  await Promise.all([
    tween(scene, { targets: top, y: at.y - 2, duration: 140, ease: 'Back.easeIn' }),
    tween(scene, { targets: bottom, y: at.y + 2, duration: 140, ease: 'Back.easeIn' }),
  ]);
  impact(ctx, at, spec);
  void tween(scene, { targets: [top, bottom], alpha: 0, duration: 200 }).then(() => {
    top.destroy();
    bottom.destroy();
  });
}

async function punch(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const at = raised(ctx.hit, 8);
  const r = spec.big ? 10 : 7;
  const pts = Array.from({ length: 16 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 16;
    const rad = i % 2 ? r * 0.45 : r;
    return new Phaser.Math.Vector2(at.x + Math.cos(a) * rad, at.y + Math.sin(a) * rad * 0.8);
  });
  const g = scene.add.graphics().setDepth(ctx.depth);
  g.fillStyle(spec.color).fillPoints(pts, true);
  g.fillStyle(spec.color2 ?? 0xffffff).fillCircle(at.x, at.y, r * 0.35);
  g.setScale(0.3);
  g.setPosition(at.x * 0.7, at.y * 0.7);
  await tween(scene, { targets: g, scale: 1, x: 0, y: 0, duration: 110, ease: 'Back.easeOut' });
  impact(ctx, at, spec);
  void tween(scene, { targets: g, alpha: 0, duration: 220 }).then(() => g.destroy());
}

async function dash(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const a = raised(ctx.from, 8);
  const b = raised(ctx.hit, 8);
  const g = scene.add.graphics().setDepth(ctx.depth);
  const t = { v: 0 };
  await tween(scene, {
    targets: t,
    v: 1,
    duration: 150,
    ease: 'Quad.easeIn',
    onUpdate: () => {
      g.clear();
      const x = a.x + (b.x - a.x) * t.v;
      const y = a.y + (b.y - a.y) * t.v;
      // Speed streaks behind the charge.
      for (const off of [-3, 0, 3]) {
        g.lineStyle(off === 0 ? 3 : 1, off === 0 ? spec.color : (spec.color2 ?? spec.color), 0.8).lineBetween(a.x, a.y + off, x, y + off);
      }
      if (spec.color === C.fire) g.fillStyle(C.flame, 0.9).fillCircle(x, y, spec.big ? 6 : 4);
    },
  });
  impact(ctx, b, spec);
  void tween(scene, { targets: g, alpha: 0, duration: 160 }).then(() => g.destroy());
}

async function ring(ctx: VfxContext, spec: Spec): Promise<void> {
  const { scene } = ctx;
  const c = ctx.from;
  const wave = scene.add.ellipse(c.x, c.y, 16, 8).setStrokeStyle(spec.big ? 4 : 3, spec.color, 1).setDepth(ctx.depth);
  const inner = scene.add.ellipse(c.x, c.y, 12, 6, spec.color2 ?? spec.color, 0.35).setDepth(ctx.depth);
  if (spec.shake) scene.cameras.main.shake(spec.big ? 260 : 160, spec.big ? 0.008 : 0.005);
  // Particles thrown at the neighbors.
  for (const n of ctx.around) {
    for (let i = 0; i < (spec.shape === 'seeds' ? 5 : 3); i++) {
      const p = scene.add.circle(c.x, c.y - 4, spec.shape === 'seeds' ? 1.5 : 2, i % 2 ? spec.color : (spec.color2 ?? spec.color)).setDepth(ctx.depth);
      void tween(scene, {
        targets: p,
        x: n.x + (Math.random() - 0.5) * 10,
        y: n.y - 4 + (Math.random() - 0.5) * 6,
        alpha: 0.2,
        duration: 260 + i * 40,
        ease: 'Quad.easeOut',
      }).then(() => p.destroy());
    }
  }
  await Promise.all([
    tween(scene, { targets: wave, scaleX: 4.5, scaleY: 4.5, alpha: 0, duration: 340, ease: 'Quad.easeOut' }),
    tween(scene, { targets: inner, scaleX: 4, scaleY: 4, alpha: 0, duration: 300 }),
  ]);
  wave.destroy();
  inner.destroy();
  for (const n of ctx.around) sparks(ctx, raised(n, 4), spec.color, 4, 8);
}

const PLAYERS: Record<Kind, (ctx: VfxContext, spec: Spec) => Promise<void>> = {
  beam,
  bolt,
  orb,
  volley,
  needle,
  whip,
  lob,
  slash,
  bite,
  punch,
  dash,
  ring,
};

export function playMoveVfx(ctx: VfxContext, move: MoveDef): Promise<void> {
  const spec = specFor(move);
  return PLAYERS[spec.kind](ctx, spec);
}

/** Moves with a hand-made effect (others fall back on pattern + type). */
export const HANDMADE_VFX = Object.keys(SPECS);
