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
