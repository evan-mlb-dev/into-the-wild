import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { BootScene } from './scenes/BootScene';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: '#1b1f2a',
  pixelArt: true,
  // Canvas follows the window size; BattleScene zooms its camera to fit the 640x360 layout.
  scale: { mode: Phaser.Scale.RESIZE },
  scene: [BootScene, BattleScene],
});
