import type { PokeType } from './types-chart';

export interface SpeciesDef {
  readonly id: string;
  readonly name: string;
  readonly types: readonly PokeType[];
  /** High Defense: physical hits deal 1 less damage. */
  readonly armor?: boolean;
  /** High Sp. Def: special hits deal 1 less damage. */
  readonly barrier?: boolean;
}

export const SPECIES: Record<string, SpeciesDef> = {
  bulbasaur: { id: 'bulbasaur', name: 'Bulbasaur', types: ['grass', 'poison'], barrier: true },
  charmander: { id: 'charmander', name: 'Charmander', types: ['fire'] },
  squirtle: { id: 'squirtle', name: 'Squirtle', types: ['water'] },
  spearow: { id: 'spearow', name: 'Spearow', types: ['normal', 'flying'] },
  geodude: { id: 'geodude', name: 'Geodude', types: ['rock', 'ground'], armor: true },
};

/** Unknown species (e.g. in tests) default to a plain Normal type with no defenses. */
export function speciesOf(id: string): SpeciesDef {
  return SPECIES[id] ?? { id, name: id, types: ['normal'] };
}
