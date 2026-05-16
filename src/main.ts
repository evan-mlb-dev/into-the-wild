import Phaser from 'phaser';
import { BattleScene, GAME_HEIGHT, GAME_WIDTH } from './scenes/BattleScene';
import { BootScene } from './scenes/BootScene';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#1b1f2a',
  pixelArt: true,
  // Fill the window height (or width on narrow screens), keeping the aspect ratio.
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [BootScene, BattleScene],
});
