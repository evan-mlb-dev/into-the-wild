import Phaser from 'phaser';
import { textStyle } from './text';

/** Into the Breach's "Victory in N turns" box. */
export class TurnBox extends Phaser.GameObjects.Container {
  private readonly before: Phaser.GameObjects.Text;
  private readonly countText: Phaser.GameObjects.Text;
  private readonly after: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, x: number, y: number, private readonly bw: number, bh: number) {
    super(scene, x, y);
    scene.add.existing(this);
    const g = scene.add.graphics();
    g.fillStyle(0x0b0d12).fillRect(-1, -1, bw + 2, bh + 2);
    g.fillStyle(0x46546e).fillRect(0, 0, bw, bh);
    g.fillStyle(0x141a26).fillRect(1, 1, bw - 2, bh - 2);
    this.before = scene.add.text(0, bh / 2, 'Victory in', textStyle(8, '#c8cdd8')).setOrigin(0, 0.5);
    this.countText = scene.add.text(0, bh / 2, '', textStyle(18, '#ffffff', { fontStyle: 'bold' })).setOrigin(0, 0.5);
    this.after = scene.add.text(0, bh / 2, '', textStyle(8, '#c8cdd8')).setOrigin(0, 0.5);
    this.add([g, this.before, this.countText, this.after]);
  }

  /** Shows a goal instead of a turn count (boss fights), e.g. "Defeat Golem". */
  setGoal(goal: string): void {
    this.setVisible(true);
    this.before.setText(goal).setX((this.bw - this.before.width) / 2);
    this.countText.setText('');
    this.after.setText('');
  }

  /** Turns left including the current one; null hides the box (no turn limit). */
  setTurns(left: number | null): void {
    this.setVisible(left !== null);
    if (left === null) return;
    this.before.setText('Victory in');
    this.countText.setText(`${Math.max(1, left)}`).setColor(left <= 1 ? '#ffe066' : '#ffffff');
    this.after.setText(left <= 1 ? 'turn' : 'turns');
    const gap = 5;
    const total = this.before.width + gap + this.countText.width + gap + this.after.width;
    let x = (this.bw - total) / 2;
    this.before.setX(x);
    x += this.before.width + gap;
    this.countText.setX(x);
    x += this.countText.width + gap;
    this.after.setX(x);
  }
}
