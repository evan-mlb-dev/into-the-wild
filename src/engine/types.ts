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
}
