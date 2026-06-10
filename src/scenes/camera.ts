import Phaser from 'phaser';

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

/**
 * The canvas matches the window; the camera zooms the 640x360 layout to fill it, so text
 * (rasterized at high resolution) stays sharp. Keeps fitting on window resize.
 */
export function fitCameraToWindow(scene: Phaser.Scene): void {
  const fit = () => {
    const { width, height } = scene.scale.gameSize;
    const cam = scene.cameras.main;
    cam.setZoom(Math.min(width / GAME_WIDTH, height / GAME_HEIGHT));
    cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
  };
  fit();
  scene.scale.on(Phaser.Scale.Events.RESIZE, fit);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scale.off(Phaser.Scale.Events.RESIZE, fit));
}
