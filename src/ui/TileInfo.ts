import Phaser from 'phaser';
import { spawnAt, speciesOf, structureAt, tileAt, trustLabel, type GameState, type Position, type Terrain } from '../engine';
import { textStyle } from './text';

/**
 * Bottom-right box describing the hovered tile and its special effect, like Into the Breach's
 * "Ground Tile — No special effect".
 */

const W = 170;
const H = 40;

interface TileText {
  readonly title: string;
  readonly effect: string;
  /** Icon colors: top face and side. */
  readonly top: number;
  readonly side: number;
}

const TERRAIN: Record<Terrain, TileText> = {
  plain: { title: 'Meadow', effect: 'No special effect.', top: 0x8db45c, side: 0x7a5a3b },
  grass: { title: 'Tall Grass', effect: 'No special effect.', top: 0x5a9440, side: 0x7a5a3b },
  water: { title: 'Water', effect: 'Costs 2 movement and -1 damage on attacks from it (not for Water and Flying types).', top: 0x3f7fb9, side: 0x2f6292 },
  rock: { title: 'Mountain', effect: 'Impassable. Pushing a Pokémon into it deals 1 damage.', top: 0x9a948c, side: 0x6d6862 },
  building: { title: 'Building', effect: 'Blocks movement.', top: 0xa9a27f, side: 0x7d775c },
};

export function describeTile(state: GameState, pos: Position): TileText | null {
  const tile = tileAt(state, pos);
  if (!tile) return null;
  const building = structureAt(state, pos);
  if (building) {
    const name = building.kind === 'manor' ? 'Manor' : 'House';
    if (building.hp <= 0) {
      return { title: `Ruined ${name}`, effect: 'Rubble: blocks movement. Nothing left to protect.', top: 0x4a4038, side: 0x3a3229 };
    }
    return {
      title: `${name} (${building.hp}/${building.maxHp} HP)`,
      effect: `Protect it! Each damage costs 1 ${trustLabel(state.region)}. Pushing a Pokémon into it hurts both.`,
      top: 0xd0503f,
      side: 0xcdbb94,
    };
  }
  const spawn = spawnAt(state, pos);
  if (spawn) {
    const when = spawn.turnsLeft === 1 ? 'next enemy turn' : `in ${spawn.turnsLeft} turns`;
    return {
      title: `Emerging ${spawn.alpha ? 'Alpha ' : ''}${speciesOf(spawn.species).name}`,
      effect: `Appears ${when}. Standing here blocks it, for 1 damage.`,
      top: 0x5b2d7a,
      side: 0x3a1d4a,
    };
  }
  return TERRAIN[tile.terrain];
}

export class TileInfo extends Phaser.GameObjects.Container {
  private readonly icon: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly effect: Phaser.GameObjects.Text;
  private shown = '';

  constructor(scene: Phaser.Scene, right: number, bottom: number) {
    super(scene, right - W, bottom - H);
    scene.add.existing(this);
    const bg = scene.add.graphics();
    bg.fillStyle(0x0b0d12).fillRect(-1, -1, W + 2, H + 2);
    bg.fillStyle(0x46546e).fillRect(0, 0, W, H);
    bg.fillStyle(0x141a26).fillRect(1, 1, W - 2, H - 2);
    this.icon = scene.add.graphics();
    this.title = scene.add.text(40, 5, '', textStyle(9, '#e6ebf2', { fontStyle: 'bold' }));
    this.effect = scene.add.text(40, 17, '', textStyle(7, '#aab4c6', { wordWrap: { width: W - 46 } }));
    this.add([bg, this.icon, this.title, this.effect]);
    this.setVisible(false);
  }

  show(state: GameState, pos: Position | null): void {
    const info = pos ? describeTile(state, pos) : null;
    const key = info ? `${info.title}|${info.effect}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.setVisible(info !== null);
    if (!info) return;
    this.title.setText(info.title);
    this.effect.setText(info.effect);
    // Little isometric block, like the tile icon in Into the Breach.
    const g = this.icon;
    const cx = 20;
    const cy = 15;
    const hw = 13;
    const hh = 8;
    const d = 9;
    const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
    g.clear();
    g.fillStyle(info.side).fillPoints([v(cx - hw, cy), v(cx, cy + hh), v(cx, cy + hh + d), v(cx - hw, cy + d)], true);
    g.fillStyle(info.side, 1).fillPoints([v(cx, cy + hh), v(cx + hw, cy), v(cx + hw, cy + d), v(cx, cy + hh + d)], true);
    g.fillStyle(0x000000, 0.3).fillPoints([v(cx, cy + hh), v(cx + hw, cy), v(cx + hw, cy + d), v(cx, cy + hh + d)], true);
    g.fillStyle(info.top).fillPoints([v(cx, cy - hh), v(cx + hw, cy), v(cx, cy + hh), v(cx - hw, cy)], true);
    g.lineStyle(1, 0x0b0d12, 0.8).strokePoints([v(cx, cy - hh), v(cx + hw, cy), v(cx + hw, cy + d), v(cx, cy + hh + d), v(cx - hw, cy + d), v(cx - hw, cy)], true);
  }
}
