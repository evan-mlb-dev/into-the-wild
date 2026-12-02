import { BOSS_SPECIES, JOHTO_BOSSES, JOHTO_LEGENDARY, JOHTO_WILD, LEGENDARY_SPECIES, WILD_SPECIES } from './species';

/**
 * Pokémon regions. A run takes place in one region: its wild Pokémon, its final-stage bosses,
 * its legendary, and the trust of its people (Into the Breach's power grid) — "Kanto Trust".
 */

/** Regions in the order they unlock. */
export type RegionId = 'kanto' | 'johto';

export interface Region {
  readonly id: RegionId;
  readonly name: string;
  /** Wild species that missions field. */
  readonly wild: readonly string[];
  /** Bosses guarding the route, in order. */
  readonly bosses: readonly string[];
  readonly legendary: string;
  /** Added to every battle's difficulty: later regions start where the previous one ended. */
  readonly difficulty: number;
  /** XP the starters begin with when a run starts directly in this region. */
  readonly startXp: number;
}

export const REGIONS: Record<RegionId, Region> = {
  kanto: { id: 'kanto', name: 'Kanto', wild: WILD_SPECIES, bosses: BOSS_SPECIES, legendary: LEGENDARY_SPECIES, difficulty: 0, startXp: 0 },
  johto: { id: 'johto', name: 'Johto', wild: JOHTO_WILD, bosses: JOHTO_BOSSES, legendary: JOHTO_LEGENDARY, difficulty: 6, startXp: 15 },
};

export const DEFAULT_REGION: RegionId = 'kanto';

export const regionOf = (id: RegionId | undefined): Region => REGIONS[id ?? DEFAULT_REGION];

/** "Kanto Trust", etc. */
export const trustLabel = (id: RegionId | undefined): string => `${regionOf(id).name} Trust`;

/** Regions in the order they are unlocked: beating one's legendary opens the next. */
export const REGION_ORDER: readonly RegionId[] = ['kanto', 'johto'];

/** The region unlocked by beating `id`, if any. */
export function nextRegion(id: RegionId): RegionId | undefined {
  return REGION_ORDER[REGION_ORDER.indexOf(id) + 1];
}
