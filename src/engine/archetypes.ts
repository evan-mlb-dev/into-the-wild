import type { Pattern } from './moves';

/**
 * Unit archetypes, modelled on Into the Breach's mech classes and Vek families.
 * Every species belongs to one; its HP, movement, threat and moves follow the archetype budget,
 * which keeps the roster balanced as it grows.
 */

export type ArchetypeId = 'brawler' | 'shooter' | 'artillery' | 'support' | 'skirmisher' | 'prodigy' | 'bomber';

export interface Archetype {
  readonly id: ArchetypeId;
  readonly name: string;
  /** Closest Into the Breach equivalent, for reference. */
  readonly itb: string;
  readonly role: string;
  /** Base HP and walking range; species may adjust them by at most ±1. */
  readonly hp: number;
  readonly movement: number;
  /** Threat budget cost of a wild Pokémon of this archetype (before species adjustments). */
  readonly threat: number;
  /** Pattern(s) allowed for the signature (first) move. */
  readonly signature: readonly Pattern[];
  /** Highest base damage any of its moves may deal. */
  readonly maxDamage: number;
  /** Close-range or ranged, used to build mixed enemy waves. */
  readonly range: 'melee' | 'ranged' | 'utility';
}

export const ARCHETYPES: Record<ArchetypeId, Archetype> = {
  brawler: {
    id: 'brawler',
    name: 'Brawler',
    itb: 'Prime',
    role: 'Hits hard up close and shoves targets around.',
    hp: 3,
    movement: 3,
    threat: 3,
    signature: ['melee', 'around', 'dash'],
    maxDamage: 2,
    range: 'melee',
  },
  shooter: {
    id: 'shooter',
    name: 'Shooter',
    itb: 'Brute',
    role: 'Fires in straight lines: the first thing in the way gets hit and pushed.',
    hp: 3,
    movement: 3,
    threat: 3,
    signature: ['projectile'],
    maxDamage: 2,
    range: 'ranged',
  },
  artillery: {
    id: 'artillery',
    name: 'Artillery',
    itb: 'Ranged',
    role: 'Lobs over obstacles and scatters neighbors, but cannot hit adjacent tiles.',
    hp: 2,
    movement: 3,
    threat: 3,
    signature: ['artillery'],
    maxDamage: 2,
    range: 'ranged',
  },
  support: {
    id: 'support',
    name: 'Support',
    itb: 'Science',
    role: 'Repositions friends and foes; deals little damage.',
    hp: 2,
    movement: 3,
    threat: 2,
    signature: ['pull', 'around', 'melee', 'projectile'],
    maxDamage: 1,
    range: 'utility',
  },
  prodigy: {
    id: 'prodigy',
    name: 'Prodigy',
    itb: '—',
    role: 'Very weak at first, but evolves into a powerhouse.',
    hp: 2,
    movement: 3,
    threat: 1,
    signature: ['melee', 'projectile', 'around', 'dash', 'leap', 'self', 'cross'],
    maxDamage: 1,
    range: 'melee',
  },
  bomber: {
    id: 'bomber',
    name: 'Bomber',
    itb: 'Blast Psion',
    role: 'Rolls up to its target and explodes, knocking itself out.',
    hp: 2,
    movement: 3,
    threat: 4,
    signature: ['around'],
    maxDamage: 3,
    range: 'utility',
  },
  skirmisher: {
    id: 'skirmisher',
    name: 'Skirmisher',
    itb: 'Hornet',
    role: 'Fast and fragile: reaches targets anywhere on the map.',
    hp: 2,
    movement: 4,
    threat: 2,
    signature: ['melee'],
    maxDamage: 2,
    range: 'melee',
  },
};

/** Extra threat of an alpha variant (+1 HP, +1 damage). */
export const ALPHA_THREAT = 2;
