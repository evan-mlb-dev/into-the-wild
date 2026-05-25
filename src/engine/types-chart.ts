/** The 18 Pokémon types and their matchups (current-generation chart). */

export const POKE_TYPES = [
  'normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
] as const;

export type PokeType = (typeof POKE_TYPES)[number];

interface Matchups {
  readonly superEffective?: readonly PokeType[];
  readonly resisted?: readonly PokeType[];
  readonly immune?: readonly PokeType[];
}

/** Keyed by the attacking type. */
const CHART: Record<PokeType, Matchups> = {
  normal: { resisted: ['rock', 'steel'], immune: ['ghost'] },
  fire: { superEffective: ['grass', 'ice', 'bug', 'steel'], resisted: ['fire', 'water', 'rock', 'dragon'] },
  water: { superEffective: ['fire', 'ground', 'rock'], resisted: ['water', 'grass', 'dragon'] },
  electric: { superEffective: ['water', 'flying'], resisted: ['electric', 'grass', 'dragon'], immune: ['ground'] },
  grass: {
    superEffective: ['water', 'ground', 'rock'],
    resisted: ['fire', 'grass', 'poison', 'flying', 'bug', 'dragon', 'steel'],
  },
  ice: { superEffective: ['grass', 'ground', 'flying', 'dragon'], resisted: ['fire', 'water', 'ice', 'steel'] },
  fighting: {
    superEffective: ['normal', 'ice', 'rock', 'dark', 'steel'],
    resisted: ['poison', 'flying', 'psychic', 'bug', 'fairy'],
    immune: ['ghost'],
  },
  poison: { superEffective: ['grass', 'fairy'], resisted: ['poison', 'ground', 'rock', 'ghost'], immune: ['steel'] },
  ground: {
    superEffective: ['fire', 'electric', 'poison', 'rock', 'steel'],
    resisted: ['grass', 'bug'],
    immune: ['flying'],
  },
  flying: { superEffective: ['grass', 'fighting', 'bug'], resisted: ['electric', 'rock', 'steel'] },
  psychic: { superEffective: ['fighting', 'poison'], resisted: ['psychic', 'steel'], immune: ['dark'] },
  bug: {
    superEffective: ['grass', 'psychic', 'dark'],
    resisted: ['fire', 'fighting', 'poison', 'flying', 'ghost', 'steel', 'fairy'],
  },
  rock: { superEffective: ['fire', 'ice', 'flying', 'bug'], resisted: ['fighting', 'ground', 'steel'] },
  ghost: { superEffective: ['psychic', 'ghost'], resisted: ['dark'], immune: ['normal'] },
  dragon: { superEffective: ['dragon'], resisted: ['steel'], immune: ['fairy'] },
  dark: { superEffective: ['psychic', 'ghost'], resisted: ['fighting', 'dark', 'fairy'] },
  steel: { superEffective: ['ice', 'rock', 'fairy'], resisted: ['fire', 'water', 'electric', 'steel'] },
  fairy: { superEffective: ['fighting', 'dragon', 'dark'], resisted: ['fire', 'poison', 'steel'] },
};

/** Damage multiplier of an attacking type against a (single or dual) defending type: 0, 0.25, 0.5, 1, 2 or 4. */
export function typeMultiplier(attack: PokeType, defender: readonly PokeType[]): number {
  const m = CHART[attack];
  return defender.reduce((acc, t) => {
    if (m.immune?.includes(t)) return 0;
    if (m.superEffective?.includes(t)) return acc * 2;
    if (m.resisted?.includes(t)) return acc * 0.5;
    return acc;
  }, 1);
}
