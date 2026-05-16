import Phaser from 'phaser';
import { createDemoState } from '../engine';
import { createAnims, loadManifests, loadSheets } from '../render/pmdSprites';

/** Loads PMD manifests, then their sprite sheets, then builds the animations. */
export class BootScene extends Phaser.Scene {
  private readonly species = [...new Set(createDemoState().units.map((u) => u.species))];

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
      this.scene.start('battle');
    });
    this.load.start();
  }
}
