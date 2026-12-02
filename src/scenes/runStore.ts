import type Phaser from 'phaser';
import { createRun, type BoxEntry, type RegionId, type RunNode, type RunState } from '../engine';

/** The current run lives in the game registry, shared by every scene. */
export const getRun = (scene: Phaser.Scene): RunState | undefined => scene.registry.get('run') as RunState | undefined;

export const setRun = (scene: Phaser.Scene, run: RunState): RunState => {
  scene.registry.set('run', run);
  return run;
};

export const newRun = (scene: Phaser.Scene, seed = Math.floor(Math.random() * 1_000_000), region?: RegionId): RunState => {
  scene.registry.set('lastTeam', undefined);
  return setRun(scene, createRun(seed, region));
};

/** Last squad picked, preselected on the next team screen. */
export const getLastTeam = (scene: Phaser.Scene): readonly BoxEntry[] | undefined =>
  scene.registry.get('lastTeam') as readonly BoxEntry[] | undefined;
export const setLastTeam = (scene: Phaser.Scene, team: readonly BoxEntry[]) => scene.registry.set('lastTeam', team);

/** What the battle-related scenes receive: a run node (on the map, or made up by the debug menu). */
export interface NodeSetup {
  readonly node: RunNode;
}

export const NODE_LABEL: Record<RunNode['kind'], string> = {
  battle: 'Wild battle',
  elite: 'Elite battle',
  event: 'Event',
  shop: 'Poké Mart',
  rest: 'Pokémon Center',
  tutor: 'Move Tutor',
  boss: 'Boss',
  legendary: 'Legendary',
};

export const NODE_HINT: Record<RunNode['kind'], string> = {
  battle: 'Defend the village from wild Pokémon.',
  elite: 'Tougher wild Pokémon and alphas. Bigger rewards and recruits.',
  event: 'Something unexpected on the road.',
  shop: 'Buy recruits, village repairs or Rare Candy.',
  rest: "Restore the region's trust or train your Pokémon.",
  tutor: 'Buy new moves for the Pokémon of your choice.',
  boss: 'A final-stage Pokémon guards the route. Knock it out!',
  legendary: 'The legendary Pokémon at the end of the route.',
};
