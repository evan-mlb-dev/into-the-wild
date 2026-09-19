import { computeDamage } from './damage';
import { knownMoves } from './moves';

/** How well a species' damaging moves fare against another species, for the team preview. */
export type MatchupRating = 'strong' | 'neutral' | 'weak' | 'none';

export interface Matchup {
  readonly rating: MatchupRating;
  /** Best damage one of its moves deals (before alpha bonuses). */
  readonly bestDamage: number;
}

export function matchup(attacker: string, defender: string, moveSlots?: number): Matchup {
  const hits = knownMoves({ species: attacker, ...(moveSlots === undefined ? {} : { moveSlots }) })
    .filter((m) => m.damage > 0)
    .map((m) => ({ base: m.damage, ...computeDamage(m.damage, { type: m.type, category: m.category }, defender) }));
  if (hits.length === 0) return { rating: 'none', bestDamage: 0 };
  const best = hits.reduce((a, b) => (b.amount > a.amount ? b : a));
  if (best.amount === 0) return { rating: 'none', bestDamage: 0 };
  if (hits.some((h) => h.effectiveness === 'super' && h.amount >= h.base)) return { rating: 'strong', bestDamage: best.amount };
  if (best.amount < best.base) return { rating: 'weak', bestDamage: best.amount };
  return { rating: 'neutral', bestDamage: best.amount };
}
