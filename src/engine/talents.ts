import { createRng } from './mapgen';
import { speciesOf } from './species';
import type { PokeType } from './types-chart';

/**
 * Talents: passive bonuses learned on level-up by Pokémon that don't evolve at that level.
 * Some are tied to a type (only Water types can learn Swift Swim).
 */
export type TalentId = 'sturdy' | 'quick-feet' | 'power' | 'thick-skin' | 'swift-swim';

export interface TalentDef {
  readonly id: TalentId;
  readonly name: string;
  readonly description: string;
  /** Only Pokémon with one of these types can learn it. */
  readonly types?: readonly PokeType[];
}

export const TALENTS: Record<TalentId, TalentDef> = {
  sturdy: { id: 'sturdy', name: 'Sturdy', description: '+2 max HP.' },
  'quick-feet': { id: 'quick-feet', name: 'Quick Feet', description: '+1 movement.' },
  power: { id: 'power', name: 'Signature Power', description: '+1 damage with its first move.' },
  'thick-skin': { id: 'thick-skin', name: 'Thick Skin', description: 'Physical hits deal 1 less damage.' },
  'swift-swim': { id: 'swift-swim', name: 'Swift Swim', description: 'Wading costs nothing extra.', types: ['water'] },
};

/** Two talents to choose from at a level-up: learnable for its types, not already known. */
export function talentOffers(species: string, known: readonly TalentId[], seed: number): TalentId[] {
  const types = speciesOf(species).types;
  const pool = (Object.keys(TALENTS) as TalentId[]).filter(
    (t) => !known.includes(t) && (!TALENTS[t].types || TALENTS[t].types!.some((ty) => types.includes(ty))),
  );
  // Type talents first when available: they make each Pokémon feel more like itself.
  const typed = pool.filter((t) => TALENTS[t].types);
  const generic = pool.filter((t) => !TALENTS[t].types);
  const rng = createRng(seed);
  return [...rng.shuffle(typed).slice(0, 1), ...rng.shuffle(generic)].slice(0, 2);
}

export const hasTalent = (unit: { talents?: readonly TalentId[] }, t: TalentId) => unit.talents?.includes(t) ?? false;
