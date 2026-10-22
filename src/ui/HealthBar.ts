import Phaser from 'phaser';
import { STATUS_IDS, type StatusId } from '../engine';
import { STATUS_STYLE } from './statusStyle';

/**
 * Segmented health bar in the style of Into the Breach: black outline, light frame,
 * one chunky segment per HP. Lost segments blink white before going dark.
 * The bar's origin is its bottom center.
 */

const OUTLINE = 0x0b0d12;
const FRAME = 0xdfe4ea;
const INNER = 0x14171d;
const FULL = { main: 0x4fc23a, light: 0x9cf07a, dark: 0x2f8a25 };
/** Buildings use yellow segments. */
const FULL_YELLOW = { main: 0xf2c94c, light: 0xffe58a, dark: 0xb8902a };
const EMPTY = { main: 0x4a1d1d, light: 0x5e2828, dark: 0x3a1616 };
const FLASH = 0xffffff;

const SEG_H = 4;
const GAP = 1;
/** Outline + frame + inner padding, on each side. */
const BORDER = 3;
const BLINKS = 3;
const BLINK_MS = 90;

export class HealthBar extends Phaser.GameObjects.Graphics {
  private hp: number;
  private maxHp: number;
  private flashing: { from: number; to: number; on: boolean } | null = null;
  private blinkTimer: Phaser.Time.TimerEvent | null = null;
  private preview: { hp: number; on: boolean } | null = null;
  private previewTimer: Phaser.Time.TimerEvent | null = null;
  private statuses: Partial<Record<StatusId, number>> = {};
  /** Horizontal shake offset, tweened on damage. */
  shake = 0;

  constructor(
    scene: Phaser.Scene,
    hp: number,
    maxHp: number,
    /** Armor (-1 physical) and barrier (-1 special) icons drawn right of the bar. */
    private readonly defenses: { armor?: boolean; barrier?: boolean } = {},
    /** Owner on the board: your Pokémon get a Poké Ball and a blue frame, wild ones a red frame. */
    private readonly side?: 'player' | 'wild',
    private readonly yellow = false,
  ) {
    super(scene);
    this.hp = hp;
    this.maxHp = maxHp;
    scene.add.existing(this);
    this.redraw();
  }

  /** Updates the bar. When HP goes down, the lost segments blink and the bar shakes. */
  setHp(hp: number, animate = true): this {
    const previous = this.hp;
    this.hp = Phaser.Math.Clamp(hp, 0, this.maxHp);
    this.blinkTimer?.remove();
    this.flashing = null;
    this.setPreview(null);

    if (animate && this.hp < previous) {
      this.flashing = { from: this.hp, to: previous, on: true };
      this.blinkTimer = this.scene.time.addEvent({
        delay: BLINK_MS,
        repeat: BLINKS * 2 - 1,
        callback: () => {
          if (!this.flashing) return;
          this.flashing.on = !this.flashing.on;
          if (this.blinkTimer?.getRepeatCount() === 0) this.flashing = null;
          this.redraw();
        },
      });
      this.scene.tweens.add({ targets: this, shake: 1, duration: 40, yoyo: true, repeat: 2 });
    }
    this.redraw();
    return this;
  }

  /** Shows the HP the unit would have after a planned move: segments that would be lost blink. */
  setPreview(hp: number | null): this {
    const next = hp === null || hp >= this.hp ? null : Math.max(0, hp);
    if (next === (this.preview?.hp ?? null)) return this;
    this.previewTimer?.remove();
    this.previewTimer = null;
    this.preview = next === null ? null : { hp: next, on: true };
    if (this.preview) {
      this.previewTimer = this.scene.time.addEvent({
        delay: 220,
        loop: true,
        callback: () => {
          if (this.preview) this.preview.on = !this.preview.on;
          this.redraw();
        },
      });
    }
    this.redraw();
    return this;
  }

  /** Status icons right of the bar: one colored gem per active status, with a pip per charge. */
  setStatuses(statuses: Partial<Record<StatusId, number>> | undefined): this {
    const next = { ...statuses };
    if (JSON.stringify(next) === JSON.stringify(this.statuses)) return this;
    this.statuses = next;
    this.redraw();
    return this;
  }

  /** Places the bar's bottom center at (x, y), on whole pixels. */
  follow(x: number, y: number): void {
    this.setPosition(Math.round(x + this.shake), Math.round(y));
  }

  /** Full width of the bar in px, outline included. */
  get barWidth(): number {
    return this.maxHp * this.segmentWidth() + (this.maxHp - 1) * GAP + BORDER * 2;
  }

  private segmentWidth(): number {
    return this.maxHp <= 4 ? 5 : this.maxHp <= 8 ? 3 : 2;
  }

  private redraw(): void {
    const segW = this.segmentWidth();
    const w = this.barWidth;
    const h = SEG_H + BORDER * 2;
    const x0 = -Math.floor(w / 2);
    const y0 = -h;

    this.clear();
    this.fillStyle(OUTLINE).fillRect(x0, y0, w, h);
    this.fillStyle(this.side === 'player' ? 0x9fd0ff : this.side === 'wild' ? 0xff9a8a : FRAME).fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
    if (this.side === 'player') this.drawPokeBall(x0 - 9, y0 + 1);
    this.fillStyle(INNER).fillRect(x0 + 2, y0 + 2, w - 4, h - 4);

    for (let i = 0; i < this.maxHp; i++) {
      const sx = x0 + BORDER + i * (segW + GAP);
      const sy = y0 + BORDER;
      const previewed = this.preview && i >= this.preview.hp && i < this.hp;
      if (previewed && this.preview?.on) {
        this.fillStyle(FLASH).fillRect(sx, sy, segW, SEG_H);
        continue;
      }
      const blinking = this.flashing && i >= this.flashing.from && i < this.flashing.to;
      if (blinking && this.flashing?.on) {
        this.fillStyle(FLASH).fillRect(sx, sy, segW, SEG_H);
        continue;
      }
      const c = i < this.hp || blinking ? (this.yellow ? FULL_YELLOW : FULL) : EMPTY;
      this.fillStyle(c.main).fillRect(sx, sy, segW, SEG_H);
      this.fillStyle(c.light).fillRect(sx, sy, segW, 1);
      this.fillStyle(c.dark).fillRect(sx, sy + SEG_H - 1, segW, 1);
    }

    let ix = x0 + w + 1;
    if (this.defenses.armor) ix = this.drawShield(ix, y0, 0xb7bcc6, 0x6c7280);
    if (this.defenses.barrier) ix = this.drawShield(ix, y0, 0xb9a3ff, 0x6a52c9);
    for (const id of STATUS_IDS) {
      const charges = this.statuses[id] ?? 0;
      if (charges <= 0) continue;
      // Gem in the status color, with one white pip per remaining charge underneath.
      this.fillStyle(OUTLINE).fillRect(ix, y0, 7, 7);
      this.fillStyle(STATUS_STYLE[id].color).fillRect(ix + 1, y0 + 1, 5, 5);
      this.fillStyle(0xffffff, 0.6).fillRect(ix + 1, y0 + 1, 2, 1);
      for (let i = 0; i < Math.min(3, charges); i++) this.fillStyle(0xffffff).fillRect(ix + 1 + i * 2, y0 + 8, 1, 1);
      ix += 8;
    }
  }

  /** 8x8 pixel Poké Ball marking the player's own Pokémon. */
  private drawPokeBall(x: number, y: number): void {
    const rows = ['00111100', '01222210', '12222221', '11133111', '13344331', '13333331', '01333310', '00111100'];
    const colors = [0, OUTLINE, 0xe8463a, 0xffffff, 0x3a3f4a];
    rows.forEach((row, ry) =>
      [...row].forEach((ch, rx) => {
        const c = colors[Number(ch)];
        if (c) this.fillStyle(c).fillRect(x + rx, y + ry, 1, 1);
      }),
    );
  }

  /** 7x9 pixel shield icon with outline; returns the x after it. */
  private drawShield(x: number, y: number, light: number, dark: number): number {
    const rows = ['0111110', '1222221', '1233321', '1233321', '1233321', '1223221', '0122210', '0012100', '0001000'];
    const colors = [0, OUTLINE, light, dark];
    rows.forEach((row, ry) =>
      [...row].forEach((ch, rx) => {
        const c = colors[Number(ch)];
        if (c) this.fillStyle(c).fillRect(x + rx, y + ry, 1, 1);
      }),
    );
    return x + 8;
  }

  override destroy(fromScene?: boolean): void {
    this.blinkTimer?.remove();
    this.previewTimer?.remove();
    super.destroy(fromScene);
  }
}
