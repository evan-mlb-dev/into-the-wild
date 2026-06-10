import type Phaser from 'phaser';

/** Standard HUD frame: black outline, slate border, dark fill. */
export function drawPanel(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  border = 0x46546e,
  fill = 0x141a26,
): void {
  g.fillStyle(0x0b0d12).fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle(border).fillRect(x, y, w, h);
  g.fillStyle(fill).fillRect(x + 1, y + 1, w - 2, h - 2);
}
