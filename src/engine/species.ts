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
  /** Boss (final-stage Pokémon) or legendary: outside the archetype budgets, much tougher. */
  readonly tier?: 'boss' | 'legendary';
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
  /** Boss tier: HP and movement are set directly instead of from the archetype. */
  readonly tier?: 'boss' | 'legendary';
  readonly hp?: number;
  readonly movement?: number;
}

const DATA: Record<string, SpeciesData> = {
  // Player squad: Brawler (Prime), Shooter (Brute), Support (Science).
  machop: { name: 'Machop', types: ['fighting'], archetype: 'brawler' },
  squirtle: { name: 'Squirtle', types: ['water'], archetype: 'shooter' },
  bulbasaur: { name: 'Bulbasaur', types: ['grass', 'poison'], archetype: 'support', barrier: true },
  // Partners to recruit along the route.
  growlithe: { name: 'Growlithe', types: ['fire'], archetype: 'brawler' },
  poliwag: { name: 'Poliwag', types: ['water'], archetype: 'shooter' },
  cubone: { name: 'Cubone', types: ['ground'], archetype: 'artillery' },
  psyduck: { name: 'Psyduck', types: ['water'], archetype: 'support' },
  eevee: { name: 'Eevee', types: ['normal'], archetype: 'skirmisher' },
  pikachu: { name: 'Pikachu', types: ['electric'], archetype: 'shooter' },
  exeggcute: { name: 'Exeggcute', types: ['grass', 'psychic'], archetype: 'artillery' },
  charmander: { name: 'Charmander', types: ['fire'], archetype: 'brawler' },
  // Wild Pokémon (enemy side only).
  rattata: { name: 'Rattata', types: ['normal'], archetype: 'brawler', hpBonus: -1 },
  spearow: { name: 'Spearow', types: ['normal', 'flying'], archetype: 'skirmisher' },
  ekans: { name: 'Ekans', types: ['poison'], archetype: 'shooter', hpBonus: -1 },
  // Sturdy and armored, but slow.
  geodude: { name: 'Geodude', types: ['rock', 'ground'], archetype: 'artillery', hpBonus: 1, movementBonus: -1, armor: true },
  // Bosses: final-stage Pokémon guarding the route, and the legendary at its end.
  golem: { name: 'Golem', types: ['rock', 'ground'], archetype: 'artillery', tier: 'boss', hp: 7, movement: 2, armor: true },
  gyarados: { name: 'Gyarados', types: ['water', 'flying'], archetype: 'shooter', tier: 'boss', hp: 7, movement: 3 },
  mewtwo: { name: 'Mewtwo', types: ['psychic'], archetype: 'shooter', tier: 'legendary', hp: 10, movement: 3, barrier: true },
};

function build(id: string, d: SpeciesData): SpeciesDef {
  const a = ARCHETYPES[d.archetype];
  const hpBonus = d.hpBonus ?? 0;
  return {
    id,
    name: d.name,
    types: d.types,
    archetype: d.archetype,
    hp: d.hp ?? a.hp + hpBonus,
    movement: d.movement ?? a.movement + (d.movementBonus ?? 0),
    ...(d.tier ? { tier: d.tier } : {}),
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
/** Final-stage bosses (mid-route) and the legendary waiting at the end. */
export const BOSS_SPECIES = ['golem', 'gyarados'] as const;
export const LEGENDARY_SPECIES = 'mewtwo';
/**
 * Partner Pokémon the player can field: iconic Pokémon, never met as wild enemies.
 * Wild species (Rattata, Spearow, Ekans, Geodude...) stay on the enemy side only.
 */
export const PLAYABLE_SPECIES = [
  'machop',
  'squirtle',
  'bulbasaur',
  'pikachu',
  'charmander',
  'growlithe',
  'poliwag',
  'exeggcute',
  'cubone',
  'psyduck',
  'eevee',
] as const;
/** Pokémon that can join the player's PC. */
export const RECRUITABLE_SPECIES: readonly string[] = PLAYABLE_SPECIES;

/** Unknown species (e.g. in tests) default to a plain Normal brawler with no defenses. */
export function speciesOf(id: string): SpeciesDef {
  return SPECIES[id] ?? { id, name: id, types: ['normal'], archetype: 'brawler', hp: 3, movement: 3, threat: 3 };
}
