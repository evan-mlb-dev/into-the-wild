import Phaser from 'phaser';
import type { GameState } from '../engine';
import { TILE_H, TILE_W, type IsoOrigin, type ScreenPoint } from './iso';

/**
 * Light ambient life on the board: glints on water, swaying grass, butterflies and drifting
 * pollen. Purely decorative and cheap (a few dozen tweened shapes).
 */

/** Above the units, below the HUD. */
const AIR_DEPTH = 800;

const project = (o: IsoOrigin, gx: number, gy: number): ScreenPoint => ({ x: o.x + ((gx - gy) * TILE_W) / 2, y: o.y + ((gx + gy) * TILE_H) / 2 });

export function addAmbientLife(scene: Phaser.Scene, state: GameState, origin: IsoOrigin, depth: number, waterDip: number): void {
  const rnd = new Phaser.Math.RandomDataGenerator([`ambient-${state.width}-${state.tiles.length}`]);
  const tiles = state.tiles.map((t, i) => ({ t, x: i % state.width, y: Math.floor(i / state.width) }));

  // Water glints.
  for (const { x, y } of tiles.filter((c) => c.t.terrain === 'water')) {
    for (let k = 0; k < 2; k++) {
      const p = project(origin, x + rnd.realInRange(0.25, 0.75), y + rnd.realInRange(0.25, 0.75));
      const glint = scene.add.rectangle(p.x, p.y + waterDip, rnd.between(2, 4), 1, 0xe6f4ff).setAlpha(0).setDepth(depth);
      scene.tweens.add({ targets: glint, alpha: 0.9, duration: rnd.between(500, 900), yoyo: true, repeat: -1, delay: rnd.between(0, 3000), repeatDelay: rnd.between(800, 2600) });
    }
  }

  // Swaying tall grass blades.
  for (const { x, y } of tiles.filter((c) => c.t.terrain === 'grass')) {
    for (let k = 0; k < 3; k++) {
      const p = project(origin, x + rnd.realInRange(0.2, 0.8), y + rnd.realInRange(0.2, 0.8));
      const blade = scene.add.rectangle(p.x, p.y, 1, rnd.between(4, 6), rnd.pick([0x7cc456, 0x94d06a, 0x5ea545])).setOrigin(0.5, 1).setDepth(depth);
      scene.tweens.add({ targets: blade, angle: { from: -10, to: 10 }, duration: rnd.between(1100, 1800), yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: rnd.between(0, 1200) });
    }
  }

  // Johto in autumn: leaves drift down instead of butterflies and pollen.
  if (state.region === 'johto' && !state.arena) {
    for (let k = 0; k < 9; k++) {
      const leaf = scene.add.rectangle(0, 0, 2, 1, rnd.pick([0xd9622b, 0xe8a33a, 0xb8432a, 0xf0c14a])).setDepth(AIR_DEPTH);
      const fall = () => {
        const p = project(origin, rnd.realInRange(0, state.width), rnd.realInRange(0, state.height));
        leaf.setPosition(p.x - rnd.between(10, 30), p.y - rnd.between(40, 70)).setAlpha(0.9).setAngle(0);
        scene.tweens.add({ targets: leaf, x: p.x, y: p.y, angle: rnd.between(-180, 180), alpha: { from: 0.9, to: 0 }, duration: rnd.between(5000, 8000), ease: 'Sine.easeIn', onComplete: fall });
      };
      scene.time.delayedCall(rnd.between(0, 6000), fall);
    }
    return;
  }

  // A cave has no butterflies nor pollen: just dust motes drifting down. Snow falls on Mt. Silver.
  if (state.arena === 'cave' || state.arena === 'peak') {
    const snowing = state.arena === 'peak';
    for (let k = 0; k < (snowing ? 18 : 10); k++) {
      const dot = scene.add.circle(0, 0, snowing ? 0.9 : 0.6, snowing ? 0xffffff : 0xcfc4b8, snowing ? 0.85 : 0.5).setDepth(AIR_DEPTH);
      const fall = () => {
        const p = project(origin, rnd.realInRange(0, state.width), rnd.realInRange(0, state.height));
        dot.setPosition(p.x, p.y - rnd.between(30, 60)).setAlpha(0);
        scene.tweens.add({ targets: dot, y: p.y, alpha: { from: 0.6, to: 0 }, duration: rnd.between(4000, 7000), onComplete: fall });
      };
      scene.time.delayedCall(rnd.between(0, 5000), fall);
    }
    return;
  }

  // Butterflies wandering over the board.
  const land = tiles.filter((c) => c.t.terrain === 'plain' || c.t.terrain === 'grass');
  for (let b = 0; b < 1 && land.length; b++) {
    const color = rnd.pick([0xfff2a8, 0xffffff, 0xffb3d1]);
    const fly = scene.add.container(0, 0).setDepth(AIR_DEPTH);
    const left = scene.add.rectangle(-1, 0, 2, 2, color).setOrigin(1, 0.5);
    const right = scene.add.rectangle(1, 0, 2, 2, color).setOrigin(0, 0.5);
    fly.add([left, right, scene.add.rectangle(0, 0, 1, 2, 0x3a2f2a)]);
    scene.tweens.add({ targets: [left, right], scaleX: 0.2, duration: 140, yoyo: true, repeat: -1 });
    const hop = () => {
      const c = rnd.pick(land);
      const p = project(origin, c.x + rnd.realInRange(0.2, 0.8), c.y + rnd.realInRange(0.2, 0.8));
      scene.tweens.add({ targets: fly, x: p.x, y: p.y - rnd.between(10, 22), duration: rnd.between(2200, 3800), ease: 'Sine.easeInOut', onComplete: hop });
    };
    const start = rnd.pick(land);
    const p0 = project(origin, start.x + 0.5, start.y + 0.5);
    fly.setPosition(p0.x, p0.y - 14);
    hop();
  }

  // Pollen drifting across.
  for (let k = 0; k < 8; k++) {
    const dot = scene.add.circle(0, 0, 0.7, 0xfffbe0, 0.7).setDepth(AIR_DEPTH);
    const drift = () => {
      const gy = rnd.realInRange(-1, state.height);
      const a = project(origin, -0.5, gy);
      const b = project(origin, state.width + 0.5, gy + rnd.realInRange(-2, 2));
      dot.setPosition(a.x, a.y - rnd.between(4, 30)).setAlpha(0);
      scene.tweens.add({ targets: dot, x: b.x, y: b.y - rnd.between(4, 30), duration: rnd.between(9000, 15000), onComplete: drift });
      scene.tweens.add({ targets: dot, alpha: 0.7, duration: 1500, yoyo: true, hold: 5000 });
    };
    scene.time.delayedCall(rnd.between(0, 8000), drift);
  }
}
