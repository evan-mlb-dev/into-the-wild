import type Phaser from 'phaser';

/** Clean sans-serif for the HUD: small pixel sizes stay legible once rendered at high resolution. */
export const UI_FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

/**
 * Text is rasterized at this multiple of its logical size, so it stays sharp when the camera
 * zooms the 640x360 scene up to the window size.
 */
export const TEXT_RESOLUTION = Math.min(
  8,
  Math.ceil((window.devicePixelRatio || 1) * Math.max(1, window.screen.height / 360)),
);

export function textStyle(
  size: number,
  color: string,
  extra: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.Types.GameObjects.Text.TextStyle {
  return { fontFamily: UI_FONT, fontSize: `${size}px`, color, resolution: TEXT_RESOLUTION, ...extra };
}
