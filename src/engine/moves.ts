/** Move definitions. Each move follows a targeting pattern borrowed from tactics games. */

import type { StatusId } from './statuses';
import type { PokeType } from './types-chart';

/** Physical moves make contact and are softened by armor; special moves by barriers. */
export type Category = 'physical' | 'special';

/**
 * - melee: an adjacent tile; damages and pushes away.
 * - projectile: fires in a line and hits the first unit or obstacle; damages and pushes away.
 * - pull: like projectile, but pulls the target toward the user.
 * - artillery: lobs over obstacles to a tile at least 2 away in a line; damages it and pushes its neighbors outward.
 * - around: hits all 4 adjacent tiles, pushing outward.
 * - dash: charges in a line up to the first unit (within range), stops next to it and hits it.
 * - leap: flies onto a free tile within range (over anything), then hits around the landing tile.
 * - self: the user itself (buffs).
 * - cross: fires in all 4 lines at once, hitting the first unit of each.
 */
export type Pattern = 'melee' | 'projectile' | 'pull' | 'artillery' | 'around' | 'dash' | 'leap' | 'self' | 'cross';

export interface MoveDef {
  readonly id: string;
  readonly name: string;
  readonly type: PokeType;
  readonly category: Category;
  readonly pattern: Pattern;
  readonly damage: number;
  /** Whether the move pushes (melee, projectile, around: the target; artillery: the neighbors). */
  readonly push: boolean;
  /** Max reach in tiles for line moves (projectile, pull, artillery). Unlimited if absent. */
  readonly range?: number;
  /** Status inflicted on the units hit (type immunities apply). */
  readonly inflict?: { readonly status: StatusId; readonly turns: number };
  /** Damage the user takes after attacking (Flare Blitz...). */
  readonly recoil?: number;
  /** Wild Pokémon only: lands immediately when chosen instead of being telegraphed. */
  readonly instant?: boolean;
  /** The status it inflicts is a bind held by the user: it breaks when they are no longer adjacent. */
  readonly binds?: boolean;
  /** Throws the target over the user, onto the tile behind it (Seismic Toss). */
  readonly toss?: boolean;
  /** A second status inflicted along with `inflict` (Fire Fang: burn and flinch). */
  readonly also?: { readonly status: StatusId; readonly turns: number };
  /** Melee: also hits the tile behind the target (Flamethrower). */
  readonly reach2?: boolean;
  /** Melee: also hits the two tiles beside the target, in a fan (Heat Wave). */
  readonly fan?: boolean;
  /** Melee: the target slides away until it hits something (Roar). */
  readonly slide?: boolean;
  /** Projectile: the hit chains through every unit touching the target (Discharge). */
  readonly chain?: boolean;
  /** Projectile: also hits the second unit in the line for this damage (Hydro Cannon). */
  readonly pierce?: number;
  /** Projectile: shields an ally or a building from the next hit (Aqua Ring). */
  readonly shield?: boolean;
  /** Projectile: the user swaps places with the first unit hit (Teleport). */
  readonly swap?: boolean;
  /** Projectile: turns the first enemy's telegraphed attack around (Confuse Ray). */
  readonly flip?: boolean;
  /** The hit tile becomes this terrain (Whirlpool: water; Rock Slide: a boulder if empty). */
  readonly terrain?: 'water' | 'rock';
  /** Knocking the target out lets the user attack again (Outrage). */
  readonly rampage?: boolean;
  /** Leaves glowing embers on the hit tile: whoever ends its turn there burns (Slugma). */
  readonly embers?: boolean;
  /** Self moves: the buff gained. */
  readonly buff?: 'invulnerable' | 'dance';
  readonly description: string;
}

const move = (m: MoveDef): MoveDef => m;

export const MOVES = {
  'stone-edge': move({ id: 'stone-edge', name: 'Stone Edge', type: 'rock', category: 'physical', pattern: 'artillery', damage: 3, push: true, description: 'Hurl sharp stones over obstacles: a crushing hit, adjacent units are pushed away.' }),
  'string-shot': move({ id: 'string-shot', name: 'String Shot', type: 'bug', category: 'special', pattern: 'projectile', damage: 0, push: false, range: 3, inflict: { status: 'rooted', turns: 1 }, description: 'Spit sticky silk at the first target within 3: it cannot move on its next turn.' }),
  hypnosis: move({ id: 'hypnosis', name: 'Hypnosis', type: 'psychic', category: 'special', pattern: 'melee', damage: 0, push: false, inflict: { status: 'asleep', turns: 1 }, description: 'Stare down an adjacent target: it falls asleep (1).' }),
  swift: move({ id: 'swift', name: 'Swift', type: 'normal', category: 'special', pattern: 'projectile', damage: 1, push: false, pierce: 1, description: 'Star-shaped rays in a line: hits the first two targets.' }),
  'ember-lob': move({ id: 'ember-lob', name: 'Lava Spit', type: 'fire', category: 'special', pattern: 'artillery', damage: 1, push: false, embers: true, description: 'Spit lava over obstacles: 1 damage, and the tile glows with embers that burn whoever ends a turn there.' }),
  'sacred-fire': move({ id: 'sacred-fire', name: 'Sacred Fire', type: 'fire', category: 'special', pattern: 'projectile', damage: 3, push: true, inflict: { status: 'burn', turns: 2 }, description: 'Mystical flames in a line: burns (2) and pushes the first target.' }),
  'brave-bird': move({ id: 'brave-bird', name: 'Brave Bird', type: 'flying', category: 'physical', pattern: 'melee', damage: 3, push: true, description: 'Dive into an adjacent tile with all its might and push the target back.' }),
  splash: move({ id: 'splash', name: 'Splash', type: 'normal', category: 'physical', pattern: 'self', damage: 0, push: false, description: 'Flops around. Nothing happens.' }),
  fly: move({ id: 'fly', name: 'Fly', type: 'flying', category: 'physical', pattern: 'leap', damage: 1, push: true, range: 4, description: 'Fly over anything to a free tile within 4, then strike and push every adjacent unit.' }),
  'dragon-dance': move({ id: 'dragon-dance', name: 'Dragon Dance', type: 'dragon', category: 'special', pattern: 'self', damage: 0, push: false, buff: 'dance', description: 'A mystic dance: its next attack deals +1 damage, and +1 movement on its next turn.' }),
  'dragon-wrap': move({ id: 'dragon-wrap', name: 'Wrap', type: 'normal', category: 'physical', pattern: 'melee', damage: 1, push: false, binds: true, inflict: { status: 'rooted', turns: 1 }, description: 'Coil around an adjacent enemy: 1 damage, it cannot move on its next turn.' }),
  'heat-wave': move({ id: 'heat-wave', name: 'Heat Wave', type: 'fire', category: 'special', pattern: 'melee', damage: 2, push: false, fan: true, inflict: { status: 'burn', turns: 1 }, description: 'Scorching breath over 3 tiles in a fan in front: 2 damage and burn (1) each.' }),
  'pin-missile': move({ id: 'pin-missile', name: 'Pin Missile', type: 'bug', category: 'physical', pattern: 'cross', damage: 1, push: true, description: 'Fire needles in all 4 lines at once: hits and pushes the first Pokémon of each.' }),
  'volt-bolt': move({ id: 'volt-bolt', name: 'Thunderbolt', type: 'electric', category: 'special', pattern: 'projectile', damage: 3, push: false, inflict: { status: 'paralyzed', turns: 1 }, description: 'A powerful bolt in a line: hits the first target very hard and paralyzes it (1).' }),
  'acid-armor': move({ id: 'acid-armor', name: 'Acid Armor', type: 'poison', category: 'special', pattern: 'self', damage: 0, push: false, buff: 'invulnerable', description: 'Melt into a liquid: takes no damage until its next turn.' }),
  'psychic-pull': move({ id: 'psychic-pull', name: 'Psychic', type: 'psychic', category: 'special', pattern: 'pull', damage: 2, push: true, description: 'Seize the first target in a line with psychic power and pull it toward you.' }),
  teleport: move({ id: 'teleport', name: 'Teleport', type: 'psychic', category: 'special', pattern: 'projectile', damage: 0, push: false, swap: true, description: 'Swap places with the first Pokémon in a line, ally or enemy.' }),
  'aqua-ring': move({ id: 'aqua-ring', name: 'Aqua Ring', type: 'water', category: 'special', pattern: 'projectile', damage: 0, push: false, shield: true, description: 'Bubble the first ally or building in a line: its next hit is cancelled entirely.' }),
  roar: move({ id: 'roar', name: 'Roar', type: 'normal', category: 'special', pattern: 'melee', damage: 0, push: false, slide: true, description: 'Scare an adjacent target away: it slides until it hits something.' }),
  'extreme-speed': move({ id: 'extreme-speed', name: 'Extreme Speed', type: 'normal', category: 'physical', pattern: 'dash', damage: 3, push: true, description: 'Blinding charge in a straight line up to the first Pokémon: a heavy hit that pushes it.' }),
  'flame-charge': move({ id: 'flame-charge', name: 'Flame Charge', type: 'fire', category: 'physical', pattern: 'dash', damage: 1, push: true, description: 'Charge in a straight line up to the first Pokémon, then hit it and push it back.' }),
  'rock-drop': move({ id: 'rock-drop', name: 'Rock Slide', type: 'rock', category: 'physical', pattern: 'artillery', damage: 2, push: false, terrain: 'rock', description: 'Bring down boulders over obstacles: 2 damage, and an empty tile is blocked by a boulder.' }),
  discharge: move({ id: 'discharge', name: 'Discharge', type: 'electric', category: 'special', pattern: 'projectile', damage: 1, push: false, chain: true, description: 'Hits the first target in a line; the shock jumps to every unit touching it, and so on. Allies too.' }),
  'sleep-powder': move({ id: 'sleep-powder', name: 'Sleep Powder', type: 'grass', category: 'special', pattern: 'around', damage: 0, push: false, inflict: { status: 'asleep', turns: 1 }, description: 'Every adjacent unit falls asleep (1): no move, no attack, its telegraphed attack is cancelled.' }),
  'hydro-cannon': move({ id: 'hydro-cannon', name: 'Hydro Cannon', type: 'water', category: 'special', pattern: 'projectile', damage: 3, push: true, pierce: 1, description: 'Twin cannons: 3 damage to the first target in a line, 1 to the next one. Pushes both.' }),
  whirlpool: move({ id: 'whirlpool', name: 'Whirlpool', type: 'water', category: 'special', pattern: 'projectile', damage: 1, push: false, terrain: 'water', description: 'Hits the first target in a line and floods its tile: it becomes water.' }),
  flamethrower: move({ id: 'flamethrower', name: 'Flamethrower', type: 'fire', category: 'special', pattern: 'melee', damage: 1, push: false, reach2: true, inflict: { status: 'burn', turns: 2 }, description: 'Flames over the 2 tiles in front: each target takes 1 and burns (2). No push.' }),
  scratch: move({ id: 'scratch', name: 'Scratch', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Rake an adjacent tile hard and push the target back.' }),
  'karate-chop': move({ id: 'karate-chop', name: 'Karate Chop', type: 'fighting', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Chop an adjacent tile hard and push the target back.' }),
  'knock-off': move({ id: 'knock-off', name: 'Knock Off', type: 'dark', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Swat an adjacent tile hard and push the target back.' }),
  'thunder-shock': move({ id: 'thunder-shock', name: 'Thunder Shock', type: 'electric', category: 'special', pattern: 'projectile', damage: 1, push: true, inflict: { status: 'paralyzed', turns: 1 }, description: 'Zap in a line: paralyzes the first target (cannot move) and pushes it.' }),
  'water-pulse': move({ id: 'water-pulse', name: 'Water Pulse', type: 'water', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'Fire a pulsing water orb in a line. Hits the first target hard, no push.' }),
  'electro-ball': move({ id: 'electro-ball', name: 'Electro Ball', type: 'electric', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'Hurl a charged orb in a line. Hits the first target hard, no push.' }),
  'poison-powder': move({ id: 'poison-powder', name: 'Poison Powder', type: 'poison', category: 'special', pattern: 'around', damage: 0, push: true, inflict: { status: 'poison', turns: 3 }, description: 'Burst of powder: poisons (3) and pushes every adjacent unit away.' }),
  barrage: move({ id: 'barrage', name: 'Barrage', type: 'normal', category: 'physical', pattern: 'artillery', damage: 1, push: true, description: 'Lob an egg over obstacles. Damages the tile and pushes adjacent units away.' }),
  'bullet-seed': move({ id: 'bullet-seed', name: 'Bullet Seed', type: 'grass', category: 'physical', pattern: 'artillery', damage: 1, push: true, description: 'Lob a volley of seeds over obstacles. Damages the tile and pushes adjacent units away.' }),
  'fire-fang': move({ id: 'fire-fang', name: 'Fire Fang', type: 'fire', category: 'physical', pattern: 'melee', damage: 1, push: false, inflict: { status: 'burn', turns: 1 }, also: { status: 'flinched', turns: 1 }, description: 'Fiery bite on an adjacent target: burns (1) and makes it flinch. No push.' }),
  'flame-wheel': move({ id: 'flame-wheel', name: 'Flame Wheel', type: 'fire', category: 'physical', pattern: 'melee', damage: 2, push: true, inflict: { status: 'burn', turns: 1 }, description: 'Roll into an adjacent tile wreathed in fire: burns (1) and pushes the target back.' }),
  'bubble-beam': move({ id: 'bubble-beam', name: 'Bubble Beam', type: 'water', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Spray bubbles in a line. Hits the first target and pushes it.' }),
  'mud-shot': move({ id: 'mud-shot', name: 'Mud Shot', type: 'ground', category: 'special', pattern: 'projectile', damage: 1, push: false, inflict: { status: 'rooted', turns: 1 }, description: 'Hurl mud in a line: the first target is bogged down and cannot move on its next turn.' }),
  bonemerang: move({ id: 'bonemerang', name: 'Bonemerang', type: 'ground', category: 'physical', pattern: 'artillery', damage: 1, push: true, description: 'Throw a bone over obstacles: hits the tile and pushes every adjacent unit away.' }),
  'mud-slap': move({ id: 'mud-slap', name: 'Mud-Slap', type: 'ground', category: 'special', pattern: 'artillery', damage: 1, push: true, inflict: { status: 'flinched', turns: 1 }, description: 'Fling mud over obstacles: blinds the target (cannot attack) and pushes adjacent units away.' }),
  confusion: move({ id: 'confusion', name: 'Confusion', type: 'psychic', category: 'special', pattern: 'pull', damage: 1, push: true, description: 'Grab the first target in a line with telekinesis and pull it toward you.' }),
  'confuse-ray': move({ id: 'confuse-ray', name: 'Confuse Ray', type: 'ghost', category: 'special', pattern: 'projectile', damage: 0, push: false, flip: true, description: 'Daze the first enemy in a line: its telegraphed attack turns around.' }),
  'quick-attack': move({ id: 'quick-attack', name: 'Quick Attack', type: 'normal', category: 'physical', pattern: 'dash', damage: 1, push: true, range: 3, description: 'Dart up to 2 tiles in a line to the first Pokémon, then hit it and push it.' }),
  'take-down': move({ id: 'take-down', name: 'Take Down', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: false, description: 'Reckless tackle on an adjacent tile. No push.' }),
  'metal-claw': move({ id: 'metal-claw', name: 'Metal Claw', type: 'steel', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Steel claws on an adjacent tile; pushes the target back. Good against Rock.' }),
  dig: move({ id: 'dig', name: 'Dig', type: 'ground', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Burst out of the ground on an adjacent tile; pushes the target back.' }),
  'grass-knot': move({ id: 'grass-knot', name: 'Grass Knot', type: 'grass', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Snare the first target in a line and push it. Good against Rock and Ground.' }),
  'lava-plume': move({ id: 'lava-plume', name: 'Lava Plume', type: 'fire', category: 'special', pattern: 'around', damage: 2, push: true, inflict: { status: 'burn', turns: 1 }, description: 'Erupt: damages, burns (1) and pushes every adjacent unit.' }),
  // Evolution moves.
  'low-sweep': move({ id: 'low-sweep', name: 'Low Sweep', type: 'fighting', category: 'physical', pattern: 'around', damage: 1, push: true, description: 'Sweep the legs of every adjacent unit: damages and pushes them.' }),
  'seismic-toss': move({ id: 'seismic-toss', name: 'Seismic Toss', type: 'fighting', category: 'physical', pattern: 'melee', damage: 1, push: false, toss: true, description: 'Grab an adjacent target and throw it over to the tile behind. Landing on someone hurts both.' }),
  'dynamic-punch': move({ id: 'dynamic-punch', name: 'Dynamic Punch', type: 'fighting', category: 'physical', pattern: 'melee', damage: 3, push: true, inflict: { status: 'paralyzed', turns: 1 }, description: 'A colossal punch on an adjacent tile: paralyzes the target (1) and pushes it back.' }),
  'cross-chop': move({ id: 'cross-chop', name: 'Cross Chop', type: 'fighting', category: 'physical', pattern: 'melee', damage: 3, push: true, description: 'A devastating double chop on an adjacent tile; pushes the target back.' }),
  'flame-burst': move({ id: 'flame-burst', name: 'Flame Burst', type: 'fire', category: 'special', pattern: 'around', damage: 1, push: true, description: 'Burst into flames: damages and pushes every adjacent unit.' }),
  'flare-blitz': move({ id: 'flare-blitz', name: 'Flare Blitz', type: 'fire', category: 'physical', pattern: 'melee', damage: 3, push: true, recoil: 1, inflict: { status: 'burn', turns: 1 }, description: 'Charge an adjacent tile cloaked in fire: burns (1) and pushes the target. 1 recoil damage.' }),
  'ice-beam': move({ id: 'ice-beam', name: 'Ice Beam', type: 'ice', category: 'special', pattern: 'projectile', damage: 1, push: false, inflict: { status: 'frozen', turns: 1 }, description: 'Icy beam in a line: freezes the first target (no move, no attack).' }),
  thunderbolt: move({ id: 'thunderbolt', name: 'Thunderbolt', type: 'electric', category: 'special', pattern: 'projectile', damage: 3, push: false, description: 'A powerful bolt in a line. Hits the first target very hard, no push.' }),
  'focus-blast': move({ id: 'focus-blast', name: 'Focus Blast', type: 'fighting', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'A ball of focused energy in a line. Hits the first target hard, no push.' }),
  'petal-blizzard': move({ id: 'petal-blizzard', name: 'Petal Blizzard', type: 'grass', category: 'physical', pattern: 'around', damage: 1, push: true, description: 'A storm of petals: damages and pushes every adjacent unit.' }),
  'power-whip': move({ id: 'power-whip', name: 'Power Whip', type: 'grass', category: 'physical', pattern: 'pull', damage: 2, push: true, range: 2, description: 'Lash the first target within 2 tiles hard and pull it toward you.' }),
  surf: move({ id: 'surf', name: 'Surf', type: 'water', category: 'special', pattern: 'around', damage: 2, push: true, description: 'Call a great wave: damages and pushes every adjacent unit.' }),
  'aqua-tail': move({ id: 'aqua-tail', name: 'Aqua Tail', type: 'water', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Swing a watery tail at an adjacent tile; pushes the target back.' }),
  'thunder-fang': move({ id: 'thunder-fang', name: 'Thunder Fang', type: 'electric', category: 'physical', pattern: 'melee', damage: 2, push: true, inflict: { status: 'paralyzed', turns: 1 }, description: 'Electrified bite on an adjacent tile: paralyzes (1) and pushes the target.' }),
  // Wild Kanto moves.
  acid: move({ id: 'acid', name: 'Acid', type: 'poison', category: 'special', pattern: 'artillery', damage: 1, push: true, inflict: { status: 'poison', turns: 1 }, description: 'Spray acid over obstacles: poisons the tile (1) and pushes adjacent units away.' }),
  absorb: move({ id: 'absorb', name: 'Absorb', type: 'grass', category: 'special', pattern: 'melee', damage: 1, push: true, description: 'Drain an adjacent tile and push the target back.' }),
  'fury-cutter': move({ id: 'fury-cutter', name: 'Fury Cutter', type: 'bug', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Slash an adjacent tile and push the target back.' }),
  'leech-life': move({ id: 'leech-life', name: 'Leech Life', type: 'bug', category: 'physical', pattern: 'melee', damage: 2, push: false, description: 'Bite deep into an adjacent tile. No push.' }),
  'wing-attack': move({ id: 'wing-attack', name: 'Wing Attack', type: 'flying', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Strike an adjacent tile with wings and push the target back.' }),
  'low-kick': move({ id: 'low-kick', name: 'Low Kick', type: 'fighting', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Kick an adjacent tile low and push the target back.' }),
  'flash-cannon': move({ id: 'flash-cannon', name: 'Flash Cannon', type: 'steel', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Fire a beam of light in a line. Hits the first target and pushes it.' }),
  'self-destruct': move({ id: 'self-destruct', name: 'Self-Destruct', type: 'normal', category: 'physical', pattern: 'around', damage: 3, push: true, recoil: 99, description: 'Explode: heavy damage and push to every adjacent tile. The user faints.' }),
  spark: move({ id: 'spark', name: 'Spark', type: 'electric', category: 'physical', pattern: 'melee', damage: 1, push: true, inflict: { status: 'paralyzed', turns: 1 }, description: 'Charge an adjacent tile: paralyzes and pushes the target.' }),
  // Boss moves.
  'rock-slide': move({ id: 'rock-slide', name: 'Rock Slide', type: 'rock', category: 'physical', pattern: 'artillery', damage: 2, push: true, description: 'Bring down boulders over obstacles. Damages the tile and pushes adjacent units away.' }),
  earthquake: move({ id: 'earthquake', name: 'Earthquake', type: 'ground', category: 'physical', pattern: 'around', damage: 2, push: true, description: 'Quake the ground: damages and pushes every adjacent unit.' }),
  'heavy-slam': move({ id: 'heavy-slam', name: 'Heavy Slam', type: 'steel', category: 'physical', pattern: 'melee', damage: 3, push: true, description: 'Crush an adjacent tile with full weight and push the target back.' }),
  'hydro-pump': move({ id: 'hydro-pump', name: 'Hydro Pump', type: 'water', category: 'special', pattern: 'projectile', damage: 3, push: true, description: 'Blast a torrent in a line. Hits the first target hard and pushes it.' }),
  crunch: move({ id: 'crunch', name: 'Crunch', type: 'dark', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Crunch an adjacent tile and push the target back.' }),
  'dragon-rage': move({ id: 'dragon-rage', name: 'Dragon Rage', type: 'dragon', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Breathe a blast of draconic fury in a line. Hits the first target and pushes it.' }),
  'dragon-tail': move({ id: 'dragon-tail', name: 'Dragon Tail', type: 'dragon', category: 'physical', pattern: 'melee', damage: 2, push: true, description: 'Lash an adjacent tile with a strong tail and push the target back.' }),
  'dragon-pulse': move({ id: 'dragon-pulse', name: 'Dragon Pulse', type: 'dragon', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Fire a shock wave in a line. Hits the first target and pushes it.' }),
  outrage: move({ id: 'outrage', name: 'Outrage', type: 'dragon', category: 'physical', pattern: 'melee', damage: 3, push: true, rampage: true, description: 'Rampage on an adjacent tile: pushes the target. A knock-out lets it attack again.' }),
  hurricane: move({ id: 'hurricane', name: 'Hurricane', type: 'flying', category: 'special', pattern: 'around', damage: 2, push: true, description: 'Raise a storm with its wings: damages and pushes every adjacent unit.' }),
  twister: move({ id: 'twister', name: 'Twister', type: 'dragon', category: 'special', pattern: 'around', damage: 1, push: true, description: 'Whip up a twister: damages and pushes every adjacent unit.' }),
  psystrike: move({ id: 'psystrike', name: 'Psystrike', type: 'psychic', category: 'special', pattern: 'projectile', damage: 3, push: true, description: 'A psychic wave in a line. Hits the first target hard and pushes it.' }),
  psychic: move({ id: 'psychic', name: 'Psychic', type: 'psychic', category: 'special', pattern: 'artillery', damage: 2, push: true, description: 'Telekinetic blast over obstacles. Damages the tile and pushes adjacent units away.' }),
  'aura-sphere': move({ id: 'aura-sphere', name: 'Aura Sphere', type: 'fighting', category: 'special', pattern: 'projectile', damage: 2, push: false, description: 'An orb of aura in a line. Hits the first target, no push.' }),
  'hyper-fang': move({ id: 'hyper-fang', name: 'Hyper Fang', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: false, description: 'A crushing bite on an adjacent tile. No push.' }),
  bite: move({ id: 'bite', name: 'Bite', type: 'dark', category: 'physical', pattern: 'melee', damage: 1, push: true, inflict: { status: 'flinched', turns: 1 }, description: 'Bite an adjacent tile: the target flinches (cannot attack) and is pushed back.' }),
  'poison-sting': move({ id: 'poison-sting', name: 'Poison Sting', type: 'poison', category: 'physical', pattern: 'melee', damage: 1, push: false, inflict: { status: 'poison', turns: 1 }, description: 'Jab an adjacent target with a venomous stinger: poisons it (1).' }),
  tackle: move({ id: 'tackle', name: 'Tackle', type: 'normal', category: 'physical', pattern: 'melee', damage: 1, push: false, description: 'Slam into an adjacent tile. No push.' }),
  peck: move({ id: 'peck', name: 'Peck', type: 'flying', category: 'physical', pattern: 'melee', damage: 1, push: true, description: 'Jab an adjacent tile and push the target back.' }),
  'fury-attack': move({ id: 'fury-attack', name: 'Fury Attack', type: 'normal', category: 'physical', pattern: 'melee', damage: 2, push: false, description: 'Flurry of blows on an adjacent tile. No push.' }),
  ember: move({ id: 'ember', name: 'Ember', type: 'fire', category: 'special', pattern: 'melee', damage: 1, push: false, inflict: { status: 'burn', turns: 2 }, description: 'Scorch an adjacent target: burns it (2). No push.' }),
  'water-gun': move({ id: 'water-gun', name: 'Water Gun', type: 'water', category: 'special', pattern: 'projectile', damage: 1, push: true, description: 'Blast water in a line. Hits the first target and pushes it.' }),
  'vine-whip': move({ id: 'vine-whip', name: 'Vine Whip', type: 'grass', category: 'physical', pattern: 'pull', damage: 1, push: true, range: 3, description: 'Lash the first target within 3 tiles and pull it toward you.' }),
  wrap: move({ id: 'wrap', name: 'Wrap', type: 'normal', category: 'physical', pattern: 'melee', damage: 0, push: false, instant: true, binds: true, inflict: { status: 'rooted', turns: 1 }, description: 'Coil around an adjacent target at once: it cannot move until the user strikes. Pushing the user away breaks the bind.' }),
  bubble: move({ id: 'bubble', name: 'Bubble', type: 'water', category: 'special', pattern: 'artillery', damage: 1, push: true, description: 'Lob bubbles over obstacles. Damages the tile and pushes adjacent units away.' }),
  'rock-throw': move({ id: 'rock-throw', name: 'Rock Throw', type: 'rock', category: 'physical', pattern: 'artillery', damage: 2, push: true, description: 'Hurl a boulder over obstacles. Damages the tile and pushes adjacent units away.' }),
  magnitude: move({ id: 'magnitude', name: 'Magnitude', type: 'ground', category: 'physical', pattern: 'around', damage: 1, push: true, description: 'Shake the ground. Damages and pushes every adjacent unit.' }),
} satisfies Record<string, MoveDef>;

export type MoveId = keyof typeof MOVES;

/** The first move of each species is its signature move and must match its archetype. */
export const SPECIES_MOVES: Record<string, readonly MoveId[]> = {
  machop: ['karate-chop', 'seismic-toss'],
  pikachu: ['thunder-shock', 'discharge', 'grass-knot'],
  charmander: ['ember', 'fire-fang'],
  growlithe: ['flame-charge', 'bite', 'roar'],
  poliwag: ['aqua-ring', 'bubble-beam'],
  cubone: ['bonemerang', 'mud-slap'],
  abra: ['confusion', 'confuse-ray'],
  eevee: ['quick-attack', 'bite'],
  dratini: ['twister', 'dragon-wrap'],
  dragonair: ['dragon-pulse', 'dragon-wrap', 'dragon-dance'],
  dragonite: ['outrage', 'fly', 'dragon-dance'],
  machoke: ['karate-chop', 'seismic-toss', 'low-sweep'],
  machamp: ['dynamic-punch', 'seismic-toss', 'low-sweep'],
  charmeleon: ['ember', 'fire-fang', 'flamethrower'],
  charizard: ['flare-blitz', 'flamethrower', 'fire-fang'],
  arcanine: ['extreme-speed', 'bite', 'roar'],
  wartortle: ['water-gun', 'whirlpool', 'ice-beam'],
  blastoise: ['hydro-cannon', 'whirlpool', 'ice-beam'],
  raichu: ['thunderbolt', 'discharge', 'grass-knot'],
  poliwhirl: ['aqua-ring', 'bubble-beam', 'mud-shot'],
  poliwrath: ['aqua-ring', 'bubble-beam', 'focus-blast'],
  marowak: ['bonemerang', 'mud-slap', 'rock-drop'],
  ivysaur: ['vine-whip', 'poison-powder', 'sleep-powder'],
  venusaur: ['power-whip', 'poison-powder', 'sleep-powder'],
  kadabra: ['confusion', 'confuse-ray', 'teleport'],
  alakazam: ['psychic-pull', 'confuse-ray', 'teleport'],
  vaporeon: ['hydro-pump', 'surf', 'acid-armor'],
  jolteon: ['volt-bolt', 'pin-missile', 'thunder-fang'],
  flareon: ['flare-blitz', 'lava-plume', 'heat-wave'],
  squirtle: ['water-gun', 'whirlpool'],
  bulbasaur: ['vine-whip', 'poison-powder'],
  rattata: ['tackle', 'hyper-fang'],
  spearow: ['peck', 'fury-attack'],
  ekans: ['wrap', 'poison-sting'],
  geodude: ['rock-throw', 'tackle', 'magnitude'],
  oddish: ['acid', 'absorb'],
  paras: ['fury-cutter', 'leech-life'],
  zubat: ['wing-attack', 'leech-life'],
  mankey: ['karate-chop', 'low-kick'],
  magnemite: ['thunder-shock', 'flash-cannon'],
  voltorb: ['self-destruct', 'spark'],
  magikarp: ['tackle', 'splash'],
  // Pokémon to protect: they never act, but every species needs a move list.
  jigglypuff: ['tackle', 'splash'],
  slowpoke: ['tackle', 'splash'],
  chansey: ['tackle', 'splash'],
  psyduck: ['tackle', 'splash'],
  // Johto wild Pokémon.
  sentret: ['scratch', 'quick-attack'],
  teddiursa: ['scratch', 'crunch'],
  wooper: ['tackle', 'mud-shot'],
  hoothoot: ['peck', 'hypnosis'],
  houndour: ['bite', 'ember'],
  mareep: ['thunder-shock', 'tackle'],
  ledyba: ['swift', 'tackle'],
  slugma: ['ember-lob', 'ember'],
  spinarak: ['string-shot', 'poison-sting'],
  pineco: ['self-destruct', 'tackle'],
  larvitar: ['bite', 'rock-throw'],
  furret: ['scratch', 'quick-attack'],
  ursaring: ['scratch', 'crunch'],
  quagsire: ['tackle', 'mud-shot'],
  noctowl: ['peck', 'hypnosis'],
  houndoom: ['bite', 'ember'],
  flaaffy: ['thunder-shock', 'tackle'],
  ledian: ['swift', 'tackle'],
  magcargo: ['ember-lob', 'ember'],
  ariados: ['string-shot', 'poison-sting'],
  forretress: ['self-destruct', 'tackle'],
  pupitar: ['bite', 'rock-throw'],
  // Johto bosses and legendary.
  ampharos: ['thunderbolt', 'thunder-shock', 'dragon-pulse'],
  tyranitar: ['stone-edge', 'crunch', 'earthquake'],
  'ho-oh': ['sacred-fire', 'brave-bird', 'flame-burst'],
  // Evolved wild forms keep their base form's moves, one damage harder.
  raticate: ['tackle', 'hyper-fang'],
  fearow: ['peck', 'fury-attack'],
  arbok: ['wrap', 'poison-sting'],
  graveler: ['rock-throw', 'tackle', 'magnitude'],
  gloom: ['acid', 'absorb'],
  parasect: ['fury-cutter', 'leech-life'],
  golbat: ['wing-attack', 'leech-life'],
  primeape: ['karate-chop', 'low-kick'],
  magneton: ['thunder-shock', 'flash-cannon'],
  electrode: ['self-destruct', 'spark'],
  golem: ['rock-slide', 'earthquake', 'heavy-slam'],
  gyarados: ['hydro-pump', 'crunch', 'twister'],
  mewtwo: ['psystrike', 'psychic', 'aura-sphere'],
};

/**
 * Moves a unit can use: player Pokémon start with only their signature move and unlock the
 * rest of their species' list one by one (`moveSlots`); wild Pokémon know all of them.
 */
export function knownMoves(unit: { species: string; moveSlots?: number }): readonly MoveDef[] {
  const all = movesOf(unit.species);
  return unit.moveSlots === undefined ? all : all.slice(0, Math.max(1, unit.moveSlots));
}

export function movesOf(species: string): readonly MoveDef[] {
  return (SPECIES_MOVES[species] ?? []).map((id) => MOVES[id]);
}
