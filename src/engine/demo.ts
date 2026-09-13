import { parseMap } from './grid';
import { DEFAULT_SQUAD, memberMaxHp, memberMoveSlots, memberMovement, type BoxEntry } from './pc';
import { speciesOf } from './species';
import type { GameState, Unit } from './types';

/** A unit with its species' HP and movement. */
const unit = (u: Omit<Unit, 'hp' | 'maxHp' | 'movement'>): Unit => {
  const def = speciesOf(u.species);
  const hp = u.side === 'player' ? memberMaxHp({ species: u.species, xp: u.xp ?? 0 }) : def.hp;
  return { ...u, hp, maxHp: hp, movement: def.movement };
};

/** Handmade demo mission, played with the given squad (first three entries). */
export function createDemoState(squad: readonly BoxEntry[] = DEFAULT_SQUAD): GameState {
  const slots = [{ x: 2, y: 4 }, { x: 3, y: 5 }, { x: 4, y: 4 }];
  const state = parseMap(
    [
      '..""....',
      '..""....',
      '.H..~~..',
      '....~~H.',
      '........',
      '.""....M',
      '.""..H..',
      '...H....',
    ],
    [
      ...squad.slice(0, slots.length).map((m, i) => ({
        ...unit({ id: `p${i + 1}`, species: m.species, side: 'player', pos: slots[i]!, xp: m.xp }),
        maxHp: memberMaxHp(m),
        hp: memberMaxHp(m),
        movement: memberMovement(m),
        moveSlots: memberMoveSlots(m),
        ...(m.talents?.length ? { talents: m.talents } : {}),
      })),
      unit({ id: 'w1', species: 'geodude', side: 'wild', pos: { x: 6, y: 1 } }),
      unit({ id: 'w2', species: 'spearow', side: 'wild', pos: { x: 1, y: 0 } }),
    ],
  );
  // Reinforcements arrive from the north and east edges, announced one or two turns ahead.
  const spawnZone = [
    ...Array.from({ length: 8 }, (_, x) => ({ x, y: 0 })),
    ...Array.from({ length: 8 }, (_, x) => ({ x, y: 1 })),
    { x: 7, y: 2 },
    { x: 7, y: 3 },
  ];
  return {
    ...state,
    region: 'kanto',
    trust: 5,
    maxTrust: 7,
    turn: 0,
    maxTurns: 5,
    spawnZone,
    reinforcements: [
      { turn: 0, species: 'geodude', delay: 2 },
      { turn: 1, species: 'spearow', delay: 1 },
      { turn: 2, species: 'geodude', delay: 2 },
      { turn: 2, species: 'spearow', delay: 1 },
      { turn: 3, species: 'spearow', delay: 1 },
    ],
  };
}
