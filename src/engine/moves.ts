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
  'fire-fang': move({ id: 'fire-fang', name: 'Fire Fang', type: 'fire', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Bite an adjacent tile with fiery fangs and push the target back.' }),
  'flame-wheel': move({ id: 'flame-wheel', name: 'Flame Wheel', type: 'fire', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Roll into an adjacent tile wreathed in fire and push the target back.' }),
  'bubble-beam': move({ id: 'bubble-beam', name: 'Bubble Beam', type: 'water', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Spray bubbles in a line. Hits the first target and pushes it.' }),
  'mud-shot': move({ id: 'mud-shot', name: 'Mud Shot', type: 'ground', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'Hurl mud in a line. Hits the first target hard, no push.' }),
  bonemerang: move({ id: 'bonemerang', name: 'Bonemerang', type: 'ground', category: 'physical', pattern: 'artillery', damage: 2, push: false, description: 'Throw a bone over obstacles. Heavy hit on the tile, no push.' }),
  'mud-slap': move({ id: 'mud-slap', name: 'Mud-Slap', type: 'ground', category: 'special', pattern: 'artillery', damage: 1, push: true, description: 'Fling mud over obstacles. Damages the tile and pushes adjacent units away.' }),
  confusion: move({ id: 'confusion', name: 'Confusion', type: 'psychic', category: 'special', pattern: 'pull', damage: 1, push: true, description: 'Grab the first target in a line with telekinesis and pull it toward you.' }),
  'confuse-ray': move({ id: 'confuse-ray', name: 'Confuse Ray', type: 'ghost', category: 'special', pattern: 'around', damage: 0, push: true, description: 'Eerie lights: every adjacent unit staggers away. No damage.' }),
  'quick-attack': move({ id: 'quick-attack', name: 'Quick Attack', type: 'normal', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Dart into an adjacent tile and push the target back.' }),
  'take-down': move({ id: 'take-down', name: 'Take Down', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: false, description: 'Reckless tackle on an adjacent tile. No push.' }),
  // Boss moves.
  'rock-slide': move({ id: 'rock-slide', name: 'Rock Slide', type: 'rock', category: 'physical', pattern: 'artillery', damage: 2, push: true, description: 'Bring down boulders over obstacles. Damages the tile and pushes adjacent units away.' }),
  earthquake: move({ id: 'earthquake', name: 'Earthquake', type: 'ground', category: 'physical', pattern: 'around', damage: 2, push: true, description: 'Quake the ground: damages and pushes every adjacent unit.' }),
  'heavy-slam': move({ id: 'heavy-slam', name: 'Heavy Slam', type: 'steel', category: 'physical', pattern: 'melee', damage: 3, push: true, description: 'Crush an adjacent tile with full weight and push the target back.' }),
  'hydro-pump': move({ id: 'hydro-pump', name: 'Hydro Pump', type: 'water', category: 'special', pattern: 'projectile', damage: 3, push: true, description: 'Blast a torrent in a line. Hits the first target hard and pushes it.' }),
  crunch: move({ id: 'crunch', name: 'Crunch', type: 'dark', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Crunch an adjacent tile and push the target back.' }),
  twister: move({ id: 'twister', name: 'Twister', type: 'dragon', category: 'special', pattern: 'around', damage: 1, push: true, description: 'Whip up a twister: damages and pushes every adjacent unit.' }),
  psystrike: move({ id: 'psystrike', name: 'Psystrike', type: 'psychic', category: 'special', pattern: 'projectile', damage: 3, push: true, description: 'A psychic wave in a line. Hits the first target hard and pushes it.' }),
  psychic: move({ id: 'psychic', name: 'Psychic', type: 'psychic', category: 'special', pattern: 'artillery', damage: 2, push: true, description: 'Telekinetic blast over obstacles. Damages the tile and pushes adjacent units away.' }),
  'aura-sphere': move({ id: 'aura-sphere', name: 'Aura Sphere', type: 'fighting', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'An orb of aura in a line. Hits the first target, no push.' }),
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
  charmander: ['scratch', 'fire-fang'],
  growlithe: ['flame-wheel', 'bite'],
  poliwag: ['bubble-beam', 'mud-shot'],
  cubone: ['bonemerang', 'mud-slap'],
  psyduck: ['confusion', 'confuse-ray'],
  eevee: ['quick-attack', 'take-down'],
  squirtle: ['water-gun', 'water-pulse'],
  bulbasaur: ['vine-whip', 'poison-powder'],
  rattata: ['tackle', 'hyper-fang'],
  spearow: ['peck', 'fury-attack'],
  ekans: ['poison-sting', 'bite'],
  geodude: ['rock-throw', 'tackle', 'magnitude'],
  golem: ['rock-slide', 'earthquake', 'heavy-slam'],
  gyarados: ['hydro-pump', 'crunch', 'twister'],
  mewtwo: ['psystrike', 'psychic', 'aura-sphere'],
};

export function movesOf(species: string): readonly MoveDef[] {
  return (SPECIES_MOVES[species] ?? []).map((id) => MOVES[id]);
}
