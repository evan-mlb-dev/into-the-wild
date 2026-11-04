import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { BootScene } from './scenes/BootScene';
import { ChoiceScene } from './scenes/ChoiceScene';
import { DebugScene } from './scenes/DebugScene';
import { RunMapScene } from './scenes/RunMapScene';
import { SoundScene } from './scenes/SoundScene';
import { TeamSelectScene } from './scenes/TeamSelectScene';

// ...nor anywhere else on the page.
window.addEventListener('contextmenu', (e) => e.preventDefault());

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: '#1b1f2a',
  pixelArt: true,
  // Right-click is a game input: never open the browser's context menu on the canvas.
  disableContextMenu: true,
  // Canvas follows the window size; BattleScene zooms its camera to fit the 640x360 layout.
  scale: { mode: Phaser.Scale.RESIZE },
  scene: [BootScene, RunMapScene, TeamSelectScene, BattleScene, ChoiceScene, SoundScene, DebugScene],
});
