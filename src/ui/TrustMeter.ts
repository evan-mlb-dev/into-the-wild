import Phaser from 'phaser';
import { textStyle } from './text';

/**
 * Region trust gauge ("Kanto Trust") (Into the Breach's grid power): one segment per point.
 * Damaged buildings drain it; at 0 the run is lost. Planned losses blink.
 */

const PANEL_H = 18;
const PAD_X = 6;
const SEG_W = 7;
const SEG_H = 8;
const GAP = 2;
const COLORS = { full: 0xffd25a, light: 0xfff0a8, dark: 0xc79a2a, empty: 0x2a2f3c, flash: 0xffffff, frame: 0x46546e };

export class TrustMeter extends Phaser.GameObjects.Container {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly countText: Phaser.GameObjects.Text;
  private value: number;
  private preview: number | null = null;
  private blinkOn = true;
  private readonly segX: number;

  /** `width` sets the framed panel's width (content is left-aligned inside). */
  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    value: number,
    private readonly maxValue: number,
    width = 152,
    /** e.g. "Kanto Trust". */
    label = 'Trust',
  ) {
    super(scene, x, y);
    scene.add.existing(this);
    this.value = value;
    // Framed panel, same style as the other HUD boxes.
    const frame = scene.add.graphics();
    frame.fillStyle(0x0b0d12).fillRect(-1, -1, width + 2, PANEL_H + 2);
    frame.fillStyle(0x46546e).fillRect(0, 0, width, PANEL_H);
    frame.fillStyle(0x141a26).fillRect(1, 1, width - 2, PANEL_H - 2);
    const title = scene.add.text(PAD_X, PANEL_H / 2, label.toUpperCase(), textStyle(7, '#c8cdd8', { fontStyle: 'bold' })).setOrigin(0, 0.5);
    this.segX = PAD_X + title.width + 7;
    this.g = scene.add.graphics();
    this.g.setY((PANEL_H - SEG_H) / 2);
    this.countText = scene.add
      .text(this.segX + maxValue * (SEG_W + GAP) + 3, PANEL_H / 2, '', textStyle(8, '#ffd25a', { fontStyle: 'bold' }))
      .setOrigin(0, 0.5);
    this.add([frame, title, this.g, this.countText]);
    scene.time.addEvent({
      delay: 220,
      loop: true,
      callback: () => {
        if (this.preview === null) return;
        this.blinkOn = !this.blinkOn;
        this.redraw();
      },
    });
    this.redraw();
  }

  /** Total width, to center the meter. */
  get meterWidth(): number {
    return this.countText.x + this.countText.width;
  }

  setValue(value: number): void {
    const lost = value < this.value;
    this.value = value;
    this.preview = null;
    this.redraw();
    if (lost) this.scene.tweens.add({ targets: this, scale: 1.08, duration: 90, yoyo: true, repeat: 1 });
  }

  /** Shows the trust left after a planned action; lost segments blink. Null clears it. */
  setPreview(value: number | null): void {
    const next = value === null || value >= this.value ? null : value;
    if (next === this.preview) return;
    this.preview = next;
    this.blinkOn = true;
    this.redraw();
  }

  private redraw(): void {
    const g = this.g;
    g.clear();
    const w = this.maxValue * (SEG_W + GAP) - GAP + 4;
    g.fillStyle(0x0b0d12).fillRect(this.segX - 3, -2, w + 2, SEG_H + 4);
    g.fillStyle(COLORS.frame).fillRect(this.segX - 2, -1, w, SEG_H + 2);
    for (let i = 0; i < this.maxValue; i++) {
      const x = this.segX + i * (SEG_W + GAP);
      const losing = this.preview !== null && i >= this.preview && i < this.value;
      if (losing && this.blinkOn) {
        g.fillStyle(COLORS.flash).fillRect(x, 0, SEG_W, SEG_H);
      } else if (i < this.value) {
        g.fillStyle(COLORS.full).fillRect(x, 0, SEG_W, SEG_H);
        g.fillStyle(COLORS.light).fillRect(x, 0, SEG_W, 1);
        g.fillStyle(COLORS.dark).fillRect(x, SEG_H - 1, SEG_W, 1);
      } else {
        g.fillStyle(COLORS.empty).fillRect(x, 0, SEG_W, SEG_H);
      }
    }
    this.countText.setText(`${this.value}/${this.maxValue}`);
    this.countText.setColor(this.value <= 2 ? '#ff6a5c' : '#ffd25a');
  }
}
