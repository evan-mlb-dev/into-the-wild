import type { RegionId } from './regions';
/** Core data model of the rules engine. Everything here is plain, immutable data. */

export interface Position {
  readonly x: number;
  readonly y: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export type Terrain = 'plain' | 'grass' | 'water' | 'rock' | 'building';

export type Side = 'player' | 'wild';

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
  /** Experience points (see xp.ts for levels). */
  readonly xp?: number;
  /** Already moved this turn. */
  readonly moved?: boolean;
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
