/** Move definitions. Each move follows a targeting pattern borrowed from tactics games. */

import type { PokeType } from './types-chart';

/** Physical moves make contact and are softened by armor; special moves by barriers. */
export type Category = 'physical' | 'special';

/**
 * - melee: an adjacent tile; damages and pushes away.
 * - projectile: fires in a line and hits the first unit or obstacle; damages and pushes away.
 * - pull: like projectile, but pulls the target toward the user.
 * - artillery: lobs over obstacles to a tile at least 2 away in a line; damages it and pushes its neighbors outward.
 * - around: hits all 4 adjacent tiles, pushing outward.
 */
export type Pattern = 'melee' | 'projectile' | 'pull' | 'artillery' | 'around';

export interface MoveDef {
  readonly id: string;
  readonly name: string;
  readonly type: PokeType;
  readonly category: Category;
  readonly pattern: Pattern;
  readonly damage: number;
  /** Whether the move pushes (melee, projectile, around: the target; artillery: the neighbors). */
  readonly push: boolean;
  readonly description: string;
}

const move = (m: MoveDef): MoveDef => m;

export const MOVES = {
  scratch: move({ id: 'scratch', name: 'Scratch', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Rake an adjacent tile hard and push the target back.' }),
  'karate-chop': move({ id: 'karate-chop', name: 'Karate Chop', type: 'fighting', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Chop an adjacent tile hard and push the target back.' }),
  'knock-off': move({ id: 'knock-off', name: 'Knock Off', type: 'dark', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Swat an adjacent tile and push the target back.' }),
  'thunder-shock': move({ id: 'thunder-shock', name: 'Thunder Shock', type: 'electric', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Zap in a line. Hits the first target and pushes it.' }),
  'water-pulse': move({ id: 'water-pulse', name: 'Water Pulse', type: 'water', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'Fire a pulsing water orb in a line. Hits the first target hard, no push.' }),
  'electro-ball': move({ id: 'electro-ball', name: 'Electro Ball', type: 'electric', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'Hurl a charged orb in a line. Hits the first target hard, no push.' }),
  'poison-powder': move({ id: 'poison-powder', name: 'Poison Powder', type: 'poison', category: 'special', pattern: 'around', damage: 0, push: true, description: 'Burst of powder: pushes every adjacent unit away. No damage.' }),
  barrage: move({ id: 'barrage', name: 'Barrage', type: 'normal', category: 'physical', pattern: 'artillery', damage: 1, push: true, description: 'Lob an egg over obstacles. Damages the tile and pushes adjacent units away.' }),
  'bullet-seed': move({ id: 'bullet-seed', name: 'Bullet Seed', type: 'grass', category: 'physical', pattern: 'artillery', damage: 1, push: true, description: 'Lob a volley of seeds over obstacles. Damages the tile and pushes adjacent units away.' }),
  'hyper-fang': move({ id: 'hyper-fang', name: 'Hyper Fang', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: false, description: 'A crushing bite on an adjacent tile. No push.' }),
  bite: move({ id: 'bite', name: 'Bite', type: 'dark', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Bite an adjacent tile and push the target back.' }),
  'poison-sting': move({ id: 'poison-sting', name: 'Poison Sting', type: 'poison', category: 'physical', pattern: 'projectile', damage: 1, push: true, description: 'Spit a stinger in a line. Hits the first target and pushes it.' }),
  tackle: move({ id: 'tackle', name: 'Tackle', type: 'normal', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Slam into an adjacent tile and push the target back.' }),
  peck: move({ id: 'peck', name: 'Peck', type: 'flying', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Jab an adjacent tile and push the target back.' }),
  'fury-attack': move({ id: 'fury-attack', name: 'Fury Attack', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: false, description: 'Flurry of blows on an adjacent tile. No push.' }),
  ember: move({ id: 'ember', name: 'Ember', type: 'fire', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Shoot a flame in a line. Hits the first target and pushes it.' }),
  'water-gun': move({ id: 'water-gun', name: 'Water Gun', type: 'water', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Blast water in a line. Hits the first target and pushes it.' }),
  'vine-whip': move({ id: 'vine-whip', name: 'Vine Whip', type: 'grass', category: 'physical', pattern: 'pull', damage: 1, push: true, description: 'Lash the first target in a line and pull it toward you.' }),
  bubble: move({ id: 'bubble', name: 'Bubble', type: 'water', category: 'special', pattern: 'artillery', damage: 1, push: true, description: 'Lob bubbles over obstacles. Damages the tile and pushes adjacent units away.' }),
  'rock-throw': move({ id: 'rock-throw', name: 'Rock Throw', type: 'rock', category: 'physical', pattern: 'artillery', damage: 2, push: true, description: 'Hurl a boulder over obstacles. Damages the tile and pushes adjacent units away.' }),
  magnitude: move({ id: 'magnitude', name: 'Magnitude', type: 'ground', category: 'physical', pattern: 'around', damage: 1, push: true, description: 'Shake the ground. Damages and pushes every adjacent unit.' }),
} satisfies Record<string, MoveDef>;

export type MoveId = keyof typeof MOVES;

/** The first move of each species is its signature move and must match its archetype. */
export const SPECIES_MOVES: Record<string, readonly MoveId[]> = {
  machop: ['karate-chop', 'knock-off'],
  pikachu: ['thunder-shock', 'electro-ball'],
  exeggcute: ['barrage', 'bullet-seed'],
  charmander: ['scratch', 'ember'],
  squirtle: ['water-gun', 'water-pulse'],
  bulbasaur: ['vine-whip', 'poison-powder'],
  rattata: ['tackle', 'hyper-fang'],
  spearow: ['peck', 'fury-attack'],
  ekans: ['poison-sting', 'bite'],
  geodude: ['rock-throw', 'tackle', 'magnitude'],
};

export function movesOf(species: string): readonly MoveDef[] {
  return (SPECIES_MOVES[species] ?? []).map((id) => MOVES[id]);
}
