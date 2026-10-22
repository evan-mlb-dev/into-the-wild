import Phaser from 'phaser';
import { audio } from '../audio/audio';
import type { MoveDef, MoveId } from '../engine';
import { displayName, hex, moveSummary, TYPE_COLORS } from './format';
import { textStyle } from './text';

/**
 * Bottom-left panel listing the selected Pokémon's moves. Click a move (or press 1-3)
 * to aim it; the hovered or armed move's description shows below the buttons.
 */

const W = 140;
const BTN_H = 24;
const GAP = 3;
const HEADER_H = 14;

const TITLE = textStyle(8, '#8a95a8', { fontStyle: 'bold' });
const NAME = textStyle(8, '#e6ebf2', { fontStyle: 'bold' });
const SUB = textStyle(7, '#9aa5b8');
const DESC = textStyle(7, '#c8cdd8', { wordWrap: { width: W - 8 } });

interface Button {
  readonly move: MoveDef;
  readonly g: Phaser.GameObjects.Graphics;
  readonly zone: Phaser.GameObjects.Zone;
  readonly y: number;
  hovered: boolean;
}

export class MovesPanel extends Phaser.GameObjects.Container {
  private readonly title: Phaser.GameObjects.Text;
  private readonly desc: Phaser.GameObjects.Text;
  private buttons: Button[] = [];
  private extras: Phaser.GameObjects.GameObject[] = [];
  private armed: MoveId | null = null;
  private enabled = true;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private readonly onPick: (id: MoveId) => void,
  ) {
    super(scene, x, y);
    scene.add.existing(this);
    this.title = scene.add.text(0, 0, '', TITLE);
    this.desc = scene.add.text(4, 0, '', DESC);
    this.add([this.title, this.desc]);
    this.setVisible(false);
  }

  /** Shows the moves of a unit, or hides the panel. `enabled` is false once the unit has acted. */
  show(species: string | null, moves: readonly MoveDef[], enabled: boolean): void {
    for (const o of [...this.buttons.flatMap((b) => [b.g, b.zone]), ...this.extras]) o.destroy();
    this.buttons = [];
    this.extras = [];
    this.armed = null;
    this.enabled = enabled;
    this.setVisible(species !== null);
    if (!species) return;

    this.title.setText(`${displayName(species).toUpperCase()} · MOVES${enabled ? '' : ' (DONE)'}`);
    moves.forEach((move, i) => {
      const y = HEADER_H + i * (BTN_H + GAP);
      const g = this.scene.add.graphics();
      const key = this.scene.add.text(6, y + 4, `${i + 1}`, SUB);
      const name = this.scene.add.text(18, y + 3, move.name, NAME);
      const sub = this.scene.add.text(18, y + 13, moveSummary(move), SUB);
      const type = this.scene.add
        .text(W - 4, y + 3, move.type.toUpperCase(), { ...SUB, color: hex(TYPE_COLORS[move.type]) })
        .setOrigin(1, 0);
      const zone = this.scene.add.zone(0, y, W, BTN_H).setOrigin(0).setInteractive({ useHandCursor: enabled });
      const button: Button = { move, g, zone, y, hovered: false };
      this.buttons.push(button);
      this.extras.push(key, name, sub, type);
      this.add([g, key, name, sub, type, zone]);
      if (!enabled) for (const t of [key, name, sub, type]) t.setAlpha(0.45);

      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
        button.hovered = true;
        this.refresh();
      });
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
        button.hovered = false;
        this.refresh();
      });
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
        audio.play(enabled ? 'select' : 'deny');
        this.pick(i);
      });
    });
    this.desc.setY(HEADER_H + moves.length * (BTN_H + GAP) + 2);
    this.refresh();
  }

  /** Arms the i-th move (0-based), as if its button was clicked. */
  pick(index: number): void {
    const b = this.buttons[index];
    if (b && this.enabled) this.onPick(b.move.id as MoveId);
  }

  setArmed(id: MoveId | null): void {
    this.armed = id;
    this.refresh();
  }

  private refresh(): void {
    for (const b of this.buttons) {
      const armed = b.move.id === this.armed;
      const border = armed ? 0xffe066 : b.hovered && this.enabled ? 0x8fb4ff : 0x46546e;
      b.g.clear();
      b.g.fillStyle(0x0b0d12).fillRect(-1, b.y - 1, W + 2, BTN_H + 2);
      b.g.fillStyle(border).fillRect(0, b.y, W, BTN_H);
      b.g.fillStyle(armed ? 0x2a2614 : b.hovered && this.enabled ? 0x1d2536 : 0x141a26).fillRect(1, b.y + 1, W - 2, BTN_H - 2);
      b.g.fillStyle(TYPE_COLORS[b.move.type], this.enabled ? 1 : 0.4).fillRect(1, b.y + 1, 3, BTN_H - 2);
    }
    const shown = this.buttons.find((b) => b.hovered) ?? this.buttons.find((b) => b.move.id === this.armed);
    this.desc.setText(shown?.move.description ?? '');
  }
}
