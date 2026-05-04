import Phaser from 'phaser';
import { BattleScene, TILE } from './scenes/BattleScene';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: TILE * 8,
  height: TILE * 8,
  backgroundColor: '#14161c',
  pixelArt: true,
  scene: [BattleScene],
});
