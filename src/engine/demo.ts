import { parseMap } from './grid';
import type { GameState, Unit } from './types';

const unit = (u: Omit<Unit, 'hp'>): Unit => ({ ...u, hp: u.maxHp });

/** Placeholder mission used by the prototype scene. */
export function createDemoState(): GameState {
  return parseMap(
    [
      '..""....',
      '..""....',
      '....~~..',
      '....~~..',
      '........',
      '."".....',
      '."".....',
      '........',
    ],
    [
      unit({ id: 'p1', species: 'charmander', side: 'player', pos: { x: 2, y: 4 }, maxHp: 3, movement: 3, xp: 6 }),
      unit({ id: 'p2', species: 'squirtle', side: 'player', pos: { x: 3, y: 5 }, maxHp: 3, movement: 3, xp: 3 }),
      unit({ id: 'p3', species: 'bulbasaur', side: 'player', pos: { x: 4, y: 4 }, maxHp: 3, movement: 3, xp: 8 }),
      unit({ id: 'w1', species: 'geodude', side: 'wild', pos: { x: 6, y: 1 }, maxHp: 3, movement: 2 }),
      unit({ id: 'w2', species: 'spearow', side: 'wild', pos: { x: 1, y: 0 }, maxHp: 2, movement: 4 }),
    ],
  );
}
