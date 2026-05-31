import Phaser from 'phaser';
import { textStyle } from './text';

/** Plain HUD button: framed label, hover highlight, click callback, optional disabled state. */
export class Button extends Phaser.GameObjects.Container {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private hovered = false;
  private enabled = true;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private readonly bw: number,
    private readonly bh: number,
    label: string,
    onClick: () => void,
    fontSize = 9,
  ) {
    super(scene, x, y);
    scene.add.existing(this);
    this.g = scene.add.graphics();
    this.label = scene.add
      .text(bw / 2, bh / 2, label, textStyle(fontSize, '#e6ebf2', { fontStyle: 'bold', align: 'center' }))
      .setOrigin(0.5);
    const zone = scene.add.zone(0, 0, bw, bh).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      this.hovered = true;
      this.redraw();
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      this.hovered = false;
      this.redraw();
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.enabled && onClick());
    this.add([this.g, this.label, zone]);
    this.redraw();
  }

  setEnabled(enabled: boolean): this {
    if (enabled === this.enabled) return this;
    this.enabled = enabled;
    this.redraw();
    return this;
  }

  private redraw(): void {
    const hot = this.hovered && this.enabled;
    this.g.clear();
    this.g.fillStyle(0x0b0d12).fillRect(-1, -1, this.bw + 2, this.bh + 2);
    this.g.fillStyle(hot ? 0xdfe4ea : this.enabled ? 0x8a95a8 : 0x3a4252).fillRect(0, 0, this.bw, this.bh);
    this.g.fillStyle(hot ? 0x1d2536 : 0x141a26).fillRect(2, 2, this.bw - 4, this.bh - 4);
    this.label.setAlpha(this.enabled ? 1 : 0.35);
  }
}
