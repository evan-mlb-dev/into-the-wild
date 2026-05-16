import Phaser from 'phaser';
import { PMD_ROW } from './iso';
import type { Direction } from '../engine';

/** Animations fetched by scripts/fetch-sprites.mjs. */
export type PmdAnim = 'Idle' | 'Walk' | 'Attack' | 'Hurt' | 'Faint';

export interface PmdAnimInfo {
  readonly file: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly columns: number;
  readonly rows: number;
  /** Per-frame durations in PMD ticks (1/60 s). */
  readonly durations: readonly number[];
  /** Ground point offset from the frame center, in px. */
  readonly groundY: number;
  /** Highest opaque pixel relative to the ground point (negative = above the feet). */
  readonly headY: number;
}

export interface PmdManifest {
  readonly dex: string;
  readonly shadowSize: number;
  readonly anims: Partial<Record<PmdAnim, PmdAnimInfo>>;
}

const LOOPING: ReadonlySet<PmdAnim> = new Set(['Idle', 'Walk']);
const TICK_MS = 1000 / 60;

const manifestKey = (species: string) => `pmd-manifest:${species}`;
const sheetKey = (species: string, anim: PmdAnim) => `pmd:${species}:${anim}`;
export const animKey = (species: string, anim: PmdAnim, dir: Direction) => `pmd:${species}:${anim}:${dir}`;

export const portraitKey = (species: string) => `pmd-portrait:${species}`;

/** Step 1 (preload): queue the manifests and the 40x40 HUD portraits. */
export function loadManifests(scene: Phaser.Scene, species: readonly string[]): void {
  for (const s of species) {
    scene.load.json(manifestKey(s), `sprites/${s}/manifest.json`);
    scene.load.image(portraitKey(s), `sprites/${s}/portrait.png`);
  }
}

export function getManifest(scene: Phaser.Scene, species: string): PmdManifest {
  return scene.cache.json.get(manifestKey(species)) as PmdManifest;
}

/** Step 2: queue every sprite sheet listed in the manifests. */
export function loadSheets(scene: Phaser.Scene, species: readonly string[]): void {
  for (const s of species) {
    for (const [anim, info] of Object.entries(getManifest(scene, s).anims) as [PmdAnim, PmdAnimInfo][]) {
      scene.load.spritesheet(sheetKey(s, anim), `sprites/${s}/${info.file}`, {
        frameWidth: info.frameWidth,
        frameHeight: info.frameHeight,
      });
    }
  }
}

/** Step 3: create one Phaser animation per species × anim × grid direction. */
export function createAnims(scene: Phaser.Scene, species: readonly string[]): void {
  for (const s of species) {
    for (const [anim, info] of Object.entries(getManifest(scene, s).anims) as [PmdAnim, PmdAnimInfo][]) {
      for (const dir of Object.keys(PMD_ROW) as Direction[]) {
        const row = info.rows === 8 ? PMD_ROW[dir] : 0;
        scene.anims.create({
          key: animKey(s, anim, dir),
          frames: info.durations.map((ticks, col) => ({
            key: sheetKey(s, anim),
            frame: row * info.columns + col,
            duration: ticks * TICK_MS,
          })),
          repeat: LOOPING.has(anim) ? -1 : 0,
        });
      }
    }
  }
}

/**
 * Plays an animation, falling back to Idle when the species lacks it. Returns the anim actually played.
 * `submerge` hides that many px above the ground point (feet under water).
 */
export function playAnim(
  sprite: Phaser.GameObjects.Sprite,
  species: string,
  anim: PmdAnim,
  dir: Direction,
  submerge = 0,
): PmdAnim {
  const chosen = sprite.scene.anims.exists(animKey(species, anim, dir)) ? anim : 'Idle';
  const info = getManifest(sprite.scene, species).anims[chosen];
  sprite.play(animKey(species, chosen, dir), true);
  if (info) {
    // Keep the PMD ground point on the tile center whatever the frame size.
    sprite.setOrigin(0.5, 0.5 + info.groundY / info.frameHeight);
    const groundRow = info.frameHeight / 2 + info.groundY;
    if (submerge > 0) sprite.setCrop(0, 0, info.frameWidth, groundRow - submerge);
    else sprite.setCrop();
  }
  return chosen;
}
