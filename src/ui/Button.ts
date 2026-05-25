import Phaser from 'phaser';
import { textStyle } from './text';

/** Plain HUD button: framed label, hover highlight, click callback. */
export class Button extends Phaser.GameObjects.Container {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private readonly bw: number,
    private readonly bh: number,
    label: string,
    onClick: () => void,
  ) {
    super(scene, x, y);
    scene.add.existing(this);
    this.g = scene.add.graphics();
    const text = scene.add
      .text(bw / 2, bh / 2, label, textStyle(9, '#e6ebf2', { fontStyle: 'bold' }))
      .setOrigin(0.5);
    const zone = scene.add.zone(0, 0, bw, bh).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => this.redraw(true));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.redraw(false));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, onClick);
    this.add([this.g, text, zone]);
    this.redraw(false);
  }

  private redraw(hovered: boolean): void {
    this.g.clear();
    this.g.fillStyle(0x0b0d12).fillRect(-1, -1, this.bw + 2, this.bh + 2);
    this.g.fillStyle(hovered ? 0xdfe4ea : 0x8a95a8).fillRect(0, 0, this.bw, this.bh);
    this.g.fillStyle(hovered ? 0x1d2536 : 0x141a26).fillRect(2, 2, this.bw - 4, this.bh - 4);
  }
}
