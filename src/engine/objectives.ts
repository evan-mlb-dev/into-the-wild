import type { GameState, Objective, Tally } from './types';

/**
 * Secondary objectives: a bonus goal per mission (protect a Pokémon, rescue one from a cage,
 * take no damage, keep the village intact...). They never decide victory or defeat; completing
 * one pays a reward at the end of a won battle.
 */

export const EMPTY_TALLY: Tally = { playerDamage: 0, buildingDamage: 0, wildKOs: 0, blocked: 0 };

export const tallyOf = (state: GameState): Tally => state.tally ?? EMPTY_TALLY;

/** Adds to the mission's counters (no-op without an objective). */
export function bumpTally(state: GameState, patch: (t: Tally) => Partial<Tally>): GameState {
  if (!state.objective) return state;
  const t = tallyOf(state);
  return { ...state, tally: { ...t, ...patch(t) } };
}

const squadOn = (state: GameState, p: { x: number; y: number }) =>
  state.units.some((u) => u.side === 'player' && u.hp > 0 && u.pos.x === p.x && u.pos.y === p.y);

/**
 * Things a squad member collects by stepping on them: the caged Pokémon (rescue objective)
 * and a dropped Poké Ball.
 */
export function checkRescue(state: GameState): GameState {
  let s = state;
  if (s.pokeball && !s.pokeball.picked && squadOn(s, s.pokeball.pos)) s = { ...s, pokeball: { ...s.pokeball, picked: true } };
  return freeCage(s);
}

function freeCage(state: GameState): GameState {
  const o = state.objective;
  if (o?.kind !== 'rescue' || !o.pos || tallyOf(state).rescued) return state;
  if ((state.turn ?? 0) > (o.byTurn ?? Infinity)) return state;
  return squadOn(state, o.pos) ? bumpTally(state, () => ({ rescued: true })) : state;
}

export type ObjectiveStatus = 'done' | 'failed' | 'pending';

/** Where the objective stands right now. Goals that hold until the end stay 'pending'. */
export function objectiveStatus(state: GameState): ObjectiveStatus {
  const o = state.objective;
  if (!o) return 'pending';
  const t = tallyOf(state);
  const turn = state.turn ?? 0;
  switch (o.kind) {
    case 'protect':
      return (state.units.find((u) => u.id === o.target)?.hp ?? 0) > 0 ? 'pending' : 'failed';
    case 'rescue':
      return t.rescued ? 'done' : turn > (o.byTurn ?? Infinity) ? 'failed' : 'pending';
    case 'flawless':
      return t.playerDamage > 0 ? 'failed' : 'pending';
    case 'intact':
      return t.buildingDamage > 0 ? 'failed' : 'pending';
    case 'landmark':
      return (state.structures?.find((b) => b.id === o.target)?.hp ?? 0) > 0 ? 'pending' : 'failed';
    case 'block':
      return t.blocked >= (o.count ?? 2) ? 'done' : 'pending';
    case 'hunter':
      return t.wildKOs >= (o.count ?? 5) ? 'done' : 'pending';
    case 'leader':
      return t.leaderDown ? 'done' : turn > (o.byTurn ?? Infinity) ? 'failed' : 'pending';
  }
}

/** Final verdict once the battle is won: "hold until the end" goals succeed if never failed. */
export function objectiveDone(state: GameState): boolean {
  const o = state.objective;
  if (!o) return false;
  const status = objectiveStatus(state);
  if (status !== 'pending') return status === 'done';
  return o.kind === 'protect' || o.kind === 'flawless' || o.kind === 'intact' || o.kind === 'landmark';
}

/** Short English line for the HUD and the team screen. */
export function objectiveText(o: Objective, name: (species: string) => string): string {
  switch (o.kind) {
    case 'protect':
      return `Protect ${name(o.species ?? '')}`;
    case 'rescue':
      return `Free ${name(o.species ?? '')} by turn ${o.byTurn}`;
    case 'flawless':
      return 'Take no damage';
    case 'intact':
      return 'No building damaged';
    case 'landmark':
      return 'Protect the Pokémon Center';
    case 'block':
      return `Block ${o.count} arrivals`;
    case 'hunter':
      return `Knock out ${o.count} foes`;
    case 'leader':
      return `Knock out the leader by turn ${o.byTurn}`;
  }
}

export function rewardText(r: Objective['reward'], species?: string, name?: (s: string) => string): string {
  return [`₽${r.money}`, r.candy ? 'Rare Candy' : '', r.trust ? `+${r.trust} trust` : '', r.recruit && species && name ? `${name(species)} joins` : '']
    .filter(Boolean)
    .join(' · ');
}
