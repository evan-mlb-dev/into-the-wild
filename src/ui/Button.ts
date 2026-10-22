import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { textStyle } from './text';

/** Plain HUD button: framed label, hover highlight, click callback, optional disabled state. */
export class Button extends Phaser.GameObjects.Container {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private hovered = false;
  private enabled = true;
  private highlighted = false;
  private readonly glow: Phaser.GameObjects.Rectangle;
  private glowTween: Phaser.Tweens.Tween | null = null;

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
    this.glow = scene.add.rectangle(bw / 2, bh / 2, bw + 6, bh + 6, 0xffe066, 0).setStrokeStyle(2, 0xffe066, 1).setVisible(false);
    this.g = scene.add.graphics();
    this.label = scene.add
      .text(bw / 2, bh / 2, label, textStyle(fontSize, '#e6ebf2', { fontStyle: 'bold', align: 'center' }))
      .setOrigin(0.5);
    const zone = scene.add.zone(0, 0, bw, bh).setOrigin(0).setInteractive({ useHandCursor: true });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      if (this.enabled) audio.play('hover');
      this.hovered = true;
      this.redraw();
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      this.hovered = false;
      this.redraw();
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      audio.play(this.enabled ? 'click' : 'deny');
      if (this.enabled) onClick();
    });
    this.add([this.glow, this.g, this.label, zone]);
    this.redraw();
  }

  /** Pulsing gold frame calling for a click (e.g. End Turn when nothing is left to do). */
  setHighlight(on: boolean): this {
    if (on === this.highlighted) return this;
    this.highlighted = on;
    this.glow.setVisible(on);
    this.glowTween?.stop();
    this.glowTween = null;
    if (on) {
      this.glow.setAlpha(1).setScale(1);
      this.glowTween = this.scene.tweens.add({ targets: this.glow, alpha: 0.25, scale: 1.06, duration: 550, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    this.redraw();
    return this;
  }

  setLabel(text: string): this {
    this.label.setText(text);
    return this;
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
    this.g.fillStyle(this.highlighted ? 0xffe066 : hot ? 0xdfe4ea : this.enabled ? 0x8a95a8 : 0x3a4252).fillRect(0, 0, this.bw, this.bh);
    this.g.fillStyle(hot ? 0x1d2536 : 0x141a26).fillRect(2, 2, this.bw - 4, this.bh - 4);
    this.label.setAlpha(this.enabled ? 1 : 0.35);
  }
}
