import Phaser from 'phaser';
import { SPECIES } from '../engine';
import { newRun } from './runStore';
import { createAnims, loadManifests, loadSheets } from '../render/pmdSprites';

/** Loads PMD manifests, then their sprite sheets, then builds the animations. */
export class BootScene extends Phaser.Scene {
  /** Every species a mission can use (demo and random battles). */
  private readonly species = Object.keys(SPECIES);

  constructor() {
    super('boot');
  }

  preload(): void {
    loadManifests(this, this.species);
  }

  create(): void {
    loadSheets(this, this.species);
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      createAnims(this, this.species);
      // A new run starts on the route map; the debug menu (F2) runs on top of everything.
      newRun(this);
      this.scene.start('map');
      this.scene.launch('sound');
      this.scene.launch('debug');
    });
    this.load.start();
  }
}
