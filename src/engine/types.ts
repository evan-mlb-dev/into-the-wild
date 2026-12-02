import type { StatusId } from './statuses';
import type { TalentId } from './talents';
import type { RegionId } from './regions';
/** Core data model of the rules engine. Everything here is plain, immutable data. */

export interface Position {
  readonly x: number;
  readonly y: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export type Terrain = 'plain' | 'grass' | 'water' | 'rock' | 'building';

/** `neutral`: a Pokémon to protect, controlled by no one (the wild side may attack it). */
export type Side = 'player' | 'wild' | 'neutral';

export type Arena = 'cave' | 'pond' | 'coast' | 'peak';

export interface Tile {
  readonly terrain: Terrain;
}

export interface Unit {
  readonly id: string;
  readonly species: string;
  readonly side: Side;
  readonly pos: Position;
  readonly hp: number;
  readonly maxHp: number;
  /** Number of tiles the unit can walk per turn. */
  readonly movement: number;
  /** Alpha variant: +1 HP and +1 damage on every damaging move (Into the Breach's Alpha Vek). */
  readonly alpha?: boolean;
  /** Status conditions and their remaining charges (see statuses.ts). */
  readonly status?: Partial<Record<StatusId, number>>;
  /** Id of the Pokémon holding this one in a bind (Wrap). Cleared when the bind breaks. */
  readonly boundBy?: string;
  /** Player Pokémon: how many of its species' moves it knows (in order). Wild ones know all. */
  readonly moveSlots?: number;
  /** Passive talents learned on level-up. */
  readonly talents?: readonly TalentId[];
  /** Experience points (see xp.ts for levels). */
  readonly xp?: number;
  /** Already moved this turn (no movement left). */
  readonly moved?: boolean;
  /** Movement points spent this turn (Volt Switch may keep walking after attacking). */
  readonly stepsUsed?: number;
  /** Extra movement for this turn only (Chlorophyll, Water Absorb, Dragon Dance). */
  readonly bonusMove?: number;
  /** Aqua Ring: the next hostile hit is cancelled entirely. */
  readonly shielded?: boolean;
  /** Who raised the shield: earns XP when it blocks a hit. */
  readonly shieldedBy?: string;
  /** Acid Armor: takes no damage until its next turn. */
  readonly invulnerable?: boolean;
  /** Dragon Dance: +1 damage on its next attack... */
  readonly charged?: boolean;
  /** ...and +1 movement on its next turn. */
  readonly danceMove?: boolean;
  /** Emergency Exit already used this battle. */
  readonly exitUsed?: boolean;
  /** Foes it knocked out this battle (Moxie). */
  readonly kos?: number;
  /** Bosses: turns left immune to statuses, after shaking one off. */
  readonly rage?: number;
  /** Already used a move this turn (a unit cannot move after acting). */
  readonly acted?: boolean;
}

export interface GameState {
  readonly width: number;
  readonly height: number;
  /** Row-major: index = y * width + x. */
  readonly tiles: readonly Tile[];
  readonly units: readonly Unit[];
  /** Attacks telegraphed by the enemy, resolved in order when the player ends the turn. */
  readonly intents?: readonly Intent[];
  /** Buildings to protect. They block movement and stay as rubble once destroyed. */
  readonly structures?: readonly Structure[];
  /** Region the mission takes place in (names its trust: "Kanto Trust"). */
  readonly region?: RegionId;
  /** Secondary objective of the mission (bonus reward), and what happened so far for it. */
  readonly objective?: Objective;
  readonly tally?: Tally;
  /** A rare Poké Ball lying on the board: walk on it to collect a reward at the end of the battle. */
  readonly pokeball?: PokeBallDrop;
  /** Environmental event of the mission (rising tide, storm...), telegraphed a turn ahead. */
  readonly event?: MapEvent;
  /** Glowing lava embers (Slugma): whoever ends its turn on one burns. `turns` rounds left. */
  readonly embers?: readonly { readonly pos: Position; readonly turns: number }[];
  /** Themed boss arena (Golem's cave, Gyarados' pond): changes the layout and the look. */
  readonly arena?: Arena;
  /** Region trust: every point of damage to a building costs 1. At 0, the run is lost. */
  readonly trust?: number;
  readonly maxTrust?: number;
  /** Player turns completed so far (0 during the opening enemy phase). */
  readonly turn?: number;
  /** The mission is won once this many player turns have been survived. */
  readonly maxTurns?: number;
  /** Wild Pokémon announced to emerge on a tile after a countdown. */
  readonly spawns?: readonly Spawn[];
  /** Mission schedule: after player turn `turn` ends (0 = opening), announce a spawn emerging `delay` turns later. */
  readonly reinforcements?: readonly Reinforcement[];
  /** Where the squad may be placed before the battle starts. Defaults to the south-west quarter. */
  readonly deployZone?: readonly Position[];
  /** Tiles where reinforcements may appear. Defaults to the whole board. */
  readonly spawnZone?: readonly Position[];
  /** Counter for ids of spawned units. */
  readonly nextSpawnId?: number;
  /** Boss fight: the mission is won by knocking out this unit. */
  readonly bossId?: string;
}

export interface Spawn {
  readonly id: string;
  readonly species: string;
  readonly pos: Position;
  /** Player turns left before it emerges; it emerges during the enemy phase where this reaches 0. */
  readonly turnsLeft: number;
  readonly alpha?: boolean;
}

export interface Reinforcement {
  readonly turn: number;
  readonly species: string;
  readonly delay: number;
  readonly alpha?: boolean;
}

export type StructureKind = 'house' | 'manor';

export interface Structure {
  readonly id: string;
  readonly kind: StructureKind;
  readonly pos: Position;
  readonly hp: number;
  readonly maxHp: number;
  /** Aqua Ring: the next hit is cancelled. */
  readonly shielded?: boolean;
  readonly shieldedBy?: string;
}

/**
 * A telegraphed attack. The target is stored relative to the attacker, so pushing an enemy
 * drags its attack along with it (as in Into the Breach).
 */
export interface Intent {
  readonly unitId: string;
  readonly moveId: string;
  readonly offset: Position;
}

export type ObjectiveKind = 'protect' | 'rescue' | 'flawless' | 'intact' | 'landmark' | 'block' | 'hunter' | 'leader';

export interface ObjectiveReward {
  readonly money: number;
  /** +10 XP to the least experienced Pokémon of the squad. */
  readonly candy?: boolean;
  readonly trust?: number;
  /** The rescued Pokémon joins the PC. */
  readonly recruit?: boolean;
}

/** A bonus goal: protect / rescue a Pokémon, take no damage, keep the village intact... */
export interface Objective {
  readonly kind: ObjectiveKind;
  /** Unit or structure the objective is about (the Pokémon to protect, the landmark, the pack leader). */
  readonly target?: string;
  /** Rescue: the cage's tile and the Pokémon inside. */
  readonly pos?: Position;
  readonly species?: string;
  /** Block / hunter: how many. */
  readonly count?: number;
  /** Rescue / leader: last turn to do it. */
  readonly byTurn?: number;
  readonly reward: ObjectiveReward;
}

/** Running counters the objectives are checked against. */
export interface Tally {
  readonly playerDamage: number;
  readonly buildingDamage: number;
  readonly wildKOs: number;
  readonly blocked: number;
  readonly rescued?: boolean;
  readonly leaderDown?: boolean;
}

export type EventKind = 'tide' | 'storm' | 'rockfall' | 'wildfire' | 'wind' | 'sandstorm';

/** An environmental event: `marked` tiles are hit at the start of the next enemy turn. */
export interface MapEvent {
  readonly kind: EventKind;
  readonly seed: number;
  readonly marked: readonly Position[];
  /** Wind: where everyone gets blown. */
  readonly dir?: Direction;
  /** Rising tide: columns already flooded from the west edge. */
  readonly front?: number;
  /** Wildfire: tiles already burnt (the fire doesn't come back). */
  readonly burnt?: readonly Position[];
}

/** A Poké Ball dropped on the board: a new Pokémon, or a free move for a squad member. */
export interface PokeBallDrop {
  readonly pos: Position;
  readonly reward: 'pokemon' | 'move';
  /** The Pokémon inside (reward 'pokemon'). */
  readonly species?: string;
  readonly picked?: boolean;
}
