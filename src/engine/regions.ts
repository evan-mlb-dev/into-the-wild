import { BOSS_SPECIES, LEGENDARY_SPECIES, WILD_SPECIES } from './species';

/**
 * Pokémon regions. A run takes place in one region: its wild Pokémon, its final-stage bosses,
 * its legendary, and the trust of its people (Into the Breach's power grid) — "Kanto Trust".
 */

export type RegionId = 'kanto';

export interface Region {
  readonly id: RegionId;
  readonly name: string;
  /** Wild species that missions field. */
  readonly wild: readonly string[];
  /** Bosses guarding the route, in order. */
  readonly bosses: readonly string[];
  readonly legendary: string;
}

export const REGIONS: Record<RegionId, Region> = {
  kanto: { id: 'kanto', name: 'Kanto', wild: WILD_SPECIES, bosses: BOSS_SPECIES, legendary: LEGENDARY_SPECIES },
};

export const DEFAULT_REGION: RegionId = 'kanto';

export const regionOf = (id: RegionId | undefined): Region => REGIONS[id ?? DEFAULT_REGION];

/** "Kanto Trust", etc. */
export const trustLabel = (id: RegionId | undefined): string => `${regionOf(id).name} Trust`;
