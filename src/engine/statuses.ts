import { getUnit, updateUnit } from './grid';
import { passiveOf, speciesOf } from './species';
import type { PokeType } from './types-chart';
import type { GameState, Side, Unit } from './types';

/**
 * Status conditions, each a counter of turns. Like damage, they follow the type chart:
 * a type immune to a condition in the main games is immune here too.
 *
 * - poison / burn: 1 damage at the end of the unit's own turn, then one charge less.
 * - rooted (Wrap...) / paralyzed: cannot move.
 * - frozen: cannot move nor attack; a telegraphed attack is cancelled.
 * - flinched (Bite, sand in the eyes...): cannot attack; a telegraphed attack is cancelled.
 * - asleep (Sleep Powder): cannot move nor attack; a telegraphed attack is cancelled.
 * Every counter loses one charge at the end of the unit's own turn.
 */
export type StatusId = 'poison' | 'burn' | 'rooted' | 'paralyzed' | 'frozen' | 'flinched' | 'asleep';

export const STATUS_IDS: readonly StatusId[] = ['poison', 'burn', 'rooted', 'paralyzed', 'frozen', 'flinched', 'asleep'];

export const STATUS_IMMUNITIES: Record<StatusId, readonly PokeType[]> = {
  poison: ['poison', 'steel'],
  burn: ['fire'],
  // Ghosts slip out of binds and traps.
  rooted: ['ghost'],
  paralyzed: ['electric'],
  frozen: ['ice'],
  flinched: [],
  // Powders don't affect Grass types.
  asleep: ['grass'],
};

export const STATUS_NAMES: Record<StatusId, string> = {
  poison: 'POISONED',
  burn: 'BURNED',
  rooted: 'BOUND',
  paralyzed: 'PARALYZED',
  frozen: 'FROZEN',
  flinched: 'FLINCHED',
  asleep: 'ASLEEP',
};

/** Damage dealt at the end of the turn by damaging statuses. */
/** Turns a boss stays immune to statuses after shaking one off. */
export const BOSS_RAGE_TURNS = 2;

export const STATUS_DAMAGE: Partial<Record<StatusId, number>> = { poison: 1, burn: 1 };

export const statusOf = (unit: Pick<Unit, 'status'>, id: StatusId): number => unit.status?.[id] ?? 0;

export const canMoveWith = (unit: Pick<Unit, 'status'>) =>
  statusOf(unit, 'rooted') === 0 && statusOf(unit, 'paralyzed') === 0 && statusOf(unit, 'frozen') === 0 && statusOf(unit, 'asleep') === 0;

export const canAttackWith = (unit: Pick<Unit, 'status'>) =>
  statusOf(unit, 'frozen') === 0 && statusOf(unit, 'flinched') === 0 && statusOf(unit, 'asleep') === 0;

export function isImmune(status: StatusId, species: string): boolean {
  return speciesOf(species).types.some((t) => STATUS_IMMUNITIES[status].includes(t));
}

/** Applies a status for `turns` charges (keeping the longer one). No effect on immune species. */
export function applyStatus(state: GameState, unitId: string, status: StatusId, turns: number): { state: GameState; immune: boolean } {
  const unit = getUnit(state, unitId);
  // A raging boss shrugs off every status.
  if (isImmune(status, unit.species) || (unit.rage ?? 0) > 0) return { state, immune: true };
  const next = { ...unit.status, [status]: Math.max(statusOf(unit, status), turns) };
  return { state: updateUnit(state, unitId, { status: next }), immune: false };
}

export type StatusTick =
  | { readonly kind: 'damage'; readonly status: StatusId; readonly unitId: string; readonly hp: number; readonly left: number }
  | { readonly kind: 'cleared'; readonly status: StatusId; readonly unitId: string };

/** End-of-turn effects for every unit of `side`: status damage and countdowns. */
export function endOfTurnStatuses(state: GameState, side: Side): { state: GameState; ticks: StatusTick[] } {
  let s = state;
  const ticks: StatusTick[] = [];
  for (const u of state.units) {
    if (u.side !== side || u.hp <= 0 || (!u.status && !u.rage)) continue;
    let hp = u.hp;
    const next: Partial<Record<StatusId, number>> = { ...u.status };
    for (const id of STATUS_IDS) {
      const left = statusOf(u, id);
      if (left <= 0) continue;
      next[id] = left - 1;
      const dmg = STATUS_DAMAGE[id];
      if (dmg && hp > 0) {
        hp = Math.max(0, hp - dmg);
        ticks.push({ kind: 'damage', status: id, unitId: u.id, hp, left: left - 1 });
      } else if (left - 1 === 0) {
        ticks.push({ kind: 'cleared', status: id, unitId: u.id });
      }
    }
    // Bosses fly into a rage when a status wears off: immune to statuses for their next 2 turns.
    const boss = !!speciesOf(u.species).tier;
    const shookOff = STATUS_IDS.some((id) => statusOf(u, id) === 1);
    const rage = boss ? (shookOff ? BOSS_RAGE_TURNS : Math.max(0, (u.rage ?? 0) - 1)) : u.rage;
    s = updateUnit(s, u.id, { hp, status: next, ...(boss ? { rage } : {}) });
  }
  // Lava embers: whoever ends its turn on one catches fire. They fade once a round.
  for (const u of s.units) {
    if (u.side !== side || u.hp <= 0 || !s.embers?.some((e) => e.pos.x === u.pos.x && e.pos.y === u.pos.y)) continue;
    s = applyStatus(s, u.id, 'burn', 1).state;
  }
  if (side === 'wild' && s.embers?.length) s = { ...s, embers: s.embers.map((e) => ({ ...e, turns: e.turns - 1 })).filter((e) => e.turns > 0) };
  // A foe burned to death may spread the fire (Wildfire).
  return { state: releaseBinds(spreadWildfire(s).state), ticks };
}

/**
 * Breaks every bind whose holder fainted or is no longer next to its target (pushed away),
 * and forgets binds that ran out. A broken bind frees the target at once.
 */
export function releaseBinds(state: GameState): GameState {
  let s = state;
  for (const u of state.units) {
    if (!u.boundBy) continue;
    const holder = state.units.find((x) => x.id === u.boundBy);
    const held = holder && holder.hp > 0 && u.hp > 0 && Math.abs(holder.pos.x - u.pos.x) + Math.abs(holder.pos.y - u.pos.y) === 1 && (u.status?.rooted ?? 0) > 0;
    if (held) continue;
    s = updateUnit(s, u.id, { boundBy: undefined, status: { ...u.status, rooted: 0 } });
  }
  return s;
}

/**
 * Wildfire: when a burned Pokémon faints while a foe with Wildfire is on the field, the fire
 * spreads to its allies around it (burn 2, type immunities apply), never to the Wildfire
 * user's side. Each victim spreads once.
 */
export function spreadWildfire(state: GameState): { state: GameState; burned: { unitId: string; turns: number; immune: boolean }[] } {
  let s = state;
  const burned: { unitId: string; turns: number; immune: boolean }[] = [];
  for (const dead of state.units) {
    if (dead.hp > 0 || statusOf(dead, 'burn') <= 0) continue;
    const kindled = s.units.some((u) => u.hp > 0 && u.side !== dead.side && passiveOf(u.species) === 'wildfire');
    s = updateUnit(s, dead.id, { status: { ...dead.status, burn: 0 } });
    if (!kindled) continue;
    for (const u of s.units) {
      // The fire only spreads among the victim's own side: Wildfire never burns its allies.
      if (u.hp <= 0 || u.side !== dead.side || Math.abs(u.pos.x - dead.pos.x) + Math.abs(u.pos.y - dead.pos.y) !== 1) continue;
      const applied = applyStatus(s, u.id, 'burn', WILDFIRE_BURN);
      s = applied.state;
      burned.push({ unitId: u.id, turns: WILDFIRE_BURN, immune: applied.immune });
    }
  }
  return { state: s, burned };
}

const WILDFIRE_BURN = 2;
