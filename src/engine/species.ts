import { ARCHETYPES, type ArchetypeId } from './archetypes';
import type { PokeType } from './types-chart';

export interface SpeciesDef {
  readonly id: string;
  readonly name: string;
  readonly types: readonly PokeType[];
  readonly archetype: ArchetypeId;
  /** HP and walking range: the archetype's, plus the species adjustments. */
  readonly hp: number;
  readonly movement: number;
  /** Threat budget cost of a wild Pokémon of this species. */
  readonly threat: number;
  /** High Defense: physical hits deal 1 less damage. */
  readonly armor?: boolean;
  /** High Sp. Def: special hits deal 1 less damage. */
  readonly barrier?: boolean;
}

interface SpeciesData {
  readonly name: string;
  readonly types: readonly PokeType[];
  readonly archetype: ArchetypeId;
  /** Adjustments to the archetype budget, each within ±1. HP changes also change threat. */
  readonly hpBonus?: -1 | 0 | 1;
  readonly movementBonus?: -1 | 0 | 1;
  readonly armor?: boolean;
  readonly barrier?: boolean;
}

const DATA: Record<string, SpeciesData> = {
  // Player squad: Brawler (Prime), Shooter (Brute), Support (Science).
  machop: { name: 'Machop', types: ['fighting'], archetype: 'brawler' },
  squirtle: { name: 'Squirtle', types: ['water'], archetype: 'shooter' },
  bulbasaur: { name: 'Bulbasaur', types: ['grass', 'poison'], archetype: 'support', barrier: true },
  // Kept for future squads.
  pikachu: { name: 'Pikachu', types: ['electric'], archetype: 'shooter' },
  exeggcute: { name: 'Exeggcute', types: ['grass', 'psychic'], archetype: 'artillery' },
  charmander: { name: 'Charmander', types: ['fire'], archetype: 'brawler' },
  // Wild Pokémon.
  rattata: { name: 'Rattata', types: ['normal'], archetype: 'brawler', hpBonus: -1 },
  spearow: { name: 'Spearow', types: ['normal', 'flying'], archetype: 'skirmisher' },
  ekans: { name: 'Ekans', types: ['poison'], archetype: 'shooter', hpBonus: -1 },
  // Sturdy and armored, but slow.
  geodude: { name: 'Geodude', types: ['rock', 'ground'], archetype: 'artillery', hpBonus: 1, movementBonus: -1, armor: true },
};

function build(id: string, d: SpeciesData): SpeciesDef {
  const a = ARCHETYPES[d.archetype];
  const hpBonus = d.hpBonus ?? 0;
  return {
    id,
    name: d.name,
    types: d.types,
    archetype: d.archetype,
    hp: a.hp + hpBonus,
    movement: a.movement + (d.movementBonus ?? 0),
    // Armor or a barrier makes a unit harder to remove: count it as 1 extra threat.
    threat: a.threat + hpBonus + (d.armor || d.barrier ? 1 : 0),
    ...(d.armor ? { armor: true } : {}),
    ...(d.barrier ? { barrier: true } : {}),
  };
}

export const SPECIES: Record<string, SpeciesDef> = Object.fromEntries(
  Object.entries(DATA).map(([id, d]) => [id, build(id, d)]),
);

/** Wild species that missions can field. */
export const WILD_SPECIES = ['rattata', 'spearow', 'ekans', 'geodude'] as const;

/** Unknown species (e.g. in tests) default to a plain Normal brawler with no defenses. */
export function speciesOf(id: string): SpeciesDef {
  return SPECIES[id] ?? { id, name: id, types: ['normal'], archetype: 'brawler', hp: 3, movement: 3, threat: 3 };
}
