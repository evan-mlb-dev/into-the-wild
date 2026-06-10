import { speciesOf } from './species';
import { levelOf } from './xp';

/**
 * The player's PC box: Pokémon available to build a squad of three before each battle.
 * XP is kept per Pokémon (not persisted between sessions yet).
 */

export interface BoxEntry {
  readonly species: string;
  readonly xp: number;
}

export const SQUAD_SIZE = 3;

export const DEFAULT_PC: readonly BoxEntry[] = [
  { species: 'machop', xp: 6 },
  { species: 'squirtle', xp: 3 },
  { species: 'bulbasaur', xp: 8 },
  { species: 'pikachu', xp: 2 },
  { species: 'charmander', xp: 4 },
  { species: 'exeggcute', xp: 0 },
];

/** Default squad: Brawler, Shooter, Support. */
export const DEFAULT_SQUAD: readonly BoxEntry[] = DEFAULT_PC.slice(0, SQUAD_SIZE);

/** Levels toughen Pokémon up: +1 max HP at level 2 and at level 3. */
export function memberMaxHp(entry: BoxEntry): number {
  return speciesOf(entry.species).hp + Math.min(2, levelOf(entry.xp) - 1);
}
