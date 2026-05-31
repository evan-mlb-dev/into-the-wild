import { parseMap } from './grid';
import { speciesOf } from './species';
import type { GameState, Unit } from './types';

/** A unit with its species' HP and movement. */
const unit = (u: Omit<Unit, 'hp' | 'maxHp' | 'movement'>): Unit => {
  const def = speciesOf(u.species);
  return { ...u, hp: def.hp, maxHp: def.hp, movement: def.movement };
};

/** Placeholder mission used by the prototype scene. */
export function createDemoState(): GameState {
  const state = parseMap(
    [
      '..""....',
      '..""....',
      '.H..~~..',
      '....~~H.',
      '........',
      '.""...M.',
      '.""..H..',
      '...H....',
    ],
    [
      unit({ id: 'p1', species: 'machop', side: 'player', pos: { x: 2, y: 4 }, xp: 6 }),
      unit({ id: 'p2', species: 'squirtle', side: 'player', pos: { x: 3, y: 5 }, xp: 3 }),
      unit({ id: 'p3', species: 'bulbasaur', side: 'player', pos: { x: 4, y: 4 }, xp: 8 }),
      unit({ id: 'w1', species: 'geodude', side: 'wild', pos: { x: 6, y: 1 } }),
      unit({ id: 'w2', species: 'spearow', side: 'wild', pos: { x: 1, y: 0 } }),
    ],
  );
  // Reinforcements arrive from the north and east edges, announced one or two turns ahead.
  const spawnZone = [
    ...Array.from({ length: 8 }, (_, x) => ({ x, y: 0 })),
    ...Array.from({ length: 8 }, (_, x) => ({ x, y: 1 })),
    ...Array.from({ length: 6 }, (_, i) => ({ x: 7, y: i + 2 })),
  ];
  return {
    ...state,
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
