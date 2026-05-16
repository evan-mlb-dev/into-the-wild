import type { GameState, Side } from './types';

/** Starts a new turn for `side`: its units may move and act again. */
export function startTurn(state: GameState, side: Side): GameState {
  return {
    ...state,
    units: state.units.map((u) => (u.side === side ? { ...u, moved: false, acted: false } : u)),
  };
}
