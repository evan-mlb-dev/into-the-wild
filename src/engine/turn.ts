import { tileAt } from './grid';
import { passiveOf } from './species';
import { releaseBinds } from './statuses';
import type { GameState, Side, Unit } from './types';

/**
 * Starts a new turn for `side`: its units may move and act again, and start-of-turn passives
 * kick in (Chlorophyll, Water Absorb, Shed Skin, Dragon Dance). Acid Armor wears off.
 */
export function startTurn(state: GameState, side: Side): GameState {
  const units = state.units.map((u): Unit => {
    if (u.side !== side) return u;
    const terrain = tileAt(state, u.pos)?.terrain;
    const passive = passiveOf(u.species);
    const alive = u.hp > 0;
    const absorb = alive && passive === 'water-absorb' && terrain === 'water';
    const bonusMove = (alive && passive === 'chlorophyll' && terrain === 'grass' ? 1 : 0) + (absorb ? 1 : 0) + (u.danceMove ? 1 : 0);
    return {
      ...u,
      moved: false,
      acted: false,
      stepsUsed: 0,
      bonusMove,
      invulnerable: false,
      danceMove: false,
      ...(absorb ? { hp: Math.min(u.maxHp, u.hp + 1) } : {}),
      ...(alive && passive === 'shed-skin' ? { status: {} } : {}),
    };
  });
  return releaseBinds({ ...state, units });
}
