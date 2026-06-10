import { describe, expect, it } from 'vitest';
import { matchup } from './matchup';

describe('matchup', () => {
  it('is strong when a move is super effective', () => {
    // Water Pulse: 2 + 2 (x4); armor only softens physical moves.
    expect(matchup('squirtle', 'geodude')).toEqual({ rating: 'strong', bestDamage: 4 });
    expect(matchup('bulbasaur', 'geodude').rating).toBe('strong'); // grass x4, minus armor
  });

  it('is none when nothing gets through', () => {
    expect(matchup('pikachu', 'geodude')).toEqual({ rating: 'none', bestDamage: 0 });
    expect(matchup('charmander', 'geodude').rating).toBe('none'); // resisted and armored
  });

  it('is weak when every move is resisted or softened', () => {
    expect(matchup('pikachu', 'pikachu')).toEqual({ rating: 'weak', bestDamage: 1 });
  });

  it('is neutral otherwise', () => {
    expect(matchup('machop', 'spearow').rating).toBe('neutral'); // Knock Off still lands
  });
});
