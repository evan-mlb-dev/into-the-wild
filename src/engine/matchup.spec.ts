import { describe, expect, it } from 'vitest';
import { matchup } from './matchup';

describe('matchup', () => {
  it('is strong when a move is super effective', () => {
    // Water Gun / Whirlpool: 1 + 2 (x4); armor only softens physical moves.
    expect(matchup('squirtle', 'geodude')).toEqual({ rating: 'strong', bestDamage: 3 });
    expect(matchup('bulbasaur', 'geodude').rating).toBe('strong'); // grass x4, minus armor
  });

  it('is none when nothing gets through', () => {
    expect(matchup('eevee', 'geodude')).toEqual({ rating: 'none', bestDamage: 0 }); // resisted and armored
    // Grass Knot covers Pikachu's blind spot against Geodude; Charmander's burns don't get through.
    expect(matchup('pikachu', 'geodude').rating).toBe('strong');
  });

  it('is weak when every move is resisted or softened', () => {
    expect(matchup('machop', 'ekans').rating).toBe('weak'); // Fighting is resisted by Poison
  });

  it('is neutral otherwise', () => {
    expect(matchup('machop', 'spearow').rating).toBe('neutral'); // Seismic Toss still lands
  });
});
