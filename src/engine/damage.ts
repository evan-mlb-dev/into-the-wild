import { getUnit, updateUnit } from './grid';
import { bumpTally } from './objectives';
import type { Category } from './moves';
import { speciesOf } from './species';
import { typeMultiplier, type PokeType } from './types-chart';
import type { GameState } from './types';

/** Removes `amount` HP from a unit, never going below 0. A unit at 0 HP is KO. */
export function dealDamage(state: GameState, unitId: string, amount: number): GameState {
  const unit = getUnit(state, unitId);
  const hp = Math.max(0, unit.hp - amount);
  const s = updateUnit(state, unitId, { hp });
  const lost = unit.hp - hp;
  if (lost <= 0 || !s.objective) return s;
  // Secondary objectives keep count of the squad's wounds and the knock-outs.
  if (unit.side === 'player') return bumpTally(s, (t) => ({ playerDamage: t.playerDamage + lost }));
  if (unit.side === 'wild' && hp <= 0) {
    const leader = s.objective.kind === 'leader' && s.objective.target === unitId && (s.turn ?? 0) <= (s.objective.byTurn ?? Infinity);
    return bumpTally(s, (t) => ({ wildKOs: t.wildKOs + 1, ...(leader ? { leaderDown: true } : {}) }));
  }
  return s;
}

/**
 * Damages a building: it loses up to `amount` HP and the region loses that much trust.
 * Returns the HP actually removed.
 */
export function damageStructure(state: GameState, structureId: string, amount: number): { state: GameState; lost: number } {
  const target = state.structures?.find((s) => s.id === structureId);
  if (!target) throw new Error(`Unknown structure: ${structureId}`);
  const lost = Math.min(target.hp, Math.max(0, amount));
  const counted = lost > 0 ? bumpTally(state, (t) => ({ buildingDamage: t.buildingDamage + lost })) : state;
  return {
    lost,
    state: {
      ...counted,
      structures: state.structures!.map((s) => (s.id === structureId ? { ...s, hp: s.hp - lost } : s)),
      ...(state.trust !== undefined ? { trust: Math.max(0, state.trust - lost) } : {}),
    },
  };
}

export function isKO(state: GameState, unitId: string): boolean {
  return getUnit(state, unitId).hp <= 0;
}

export type Effectiveness = 'immune' | 'resisted' | 'neutral' | 'super';

export interface DamageSource {
  readonly type: PokeType;
  readonly category: Category;
}

export interface DamageCalc {
  readonly amount: number;
  readonly multiplier: number;
  readonly effectiveness: Effectiveness;
  /** Defense that took 1 damage off, if any. */
  readonly reducedBy: 'armor' | 'barrier' | null;
}

/**
 * Small-number damage in the spirit of Into the Breach:
 * base damage, +1 per super-effective step (x2), -1 per resisted step (x0.5), 0 if immune,
 * then -1 from armor (physical) or barrier (special). Never below 0.
 */
export function computeDamage(base: number, source: DamageSource, defenderSpecies: string, thickSkin = false): DamageCalc {
  const def = speciesOf(defenderSpecies);
  const multiplier = typeMultiplier(source.type, def.types);
  if (multiplier === 0) return { amount: 0, multiplier, effectiveness: 'immune', reducedBy: null };

  const steps = Math.round(Math.log2(multiplier));
  const effectiveness: Effectiveness = steps > 0 ? 'super' : steps < 0 ? 'resisted' : 'neutral';
  const reducedBy =
    source.category === 'physical' && (def.armor || thickSkin) ? 'armor' : source.category === 'special' && def.barrier ? 'barrier' : null;
  const amount = Math.max(0, base + steps - (reducedBy ? 1 : 0));
  return { amount, multiplier, effectiveness, reducedBy };
}
