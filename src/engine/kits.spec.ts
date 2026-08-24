import { describe, expect, it } from 'vitest';
import { applyEffects, useMove } from './attack';
import { getUnit, parseMap, tileAt } from './grid';
import { moveUnit, reachableTiles } from './movement';
import { endOfTurnStatuses } from './statuses';
import { startTurn } from './turn';
import type { GameState, Side, Unit } from './types';

/** Unique moves and passives of the partner lines. */
const u = (id: string, species: string, x: number, y: number, side: Side, extra: Partial<Unit> = {}): Unit => ({
  id, species, side, pos: { x, y }, hp: 5, maxHp: 5, movement: 3, ...extra,
});
const hp = (s: GameState, id: string) => getUnit(s, id).hp;

describe('Machop line', () => {
  it('Seismic Toss throws the target over Machop', () => {
    const s = parseMap(['....'], [u('m', 'machop', 1, 0, 'player'), u('r', 'rattata', 2, 0, 'wild')]);
    const { state } = useMove(s, 'm', 'seismic-toss', { x: 2, y: 0 });
    expect(getUnit(state, 'r').pos).toEqual({ x: 0, y: 0 });
    expect(hp(state, 'r')).toBe(5 - 2); // Fighting is super effective on Normal
  });

  it('Retaliate answers close combat, unless knocked out', () => {
    const s = parseMap(['...'], [u('m', 'machop', 1, 0, 'player'), u('r', 'rattata', 0, 0, 'wild')]);
    const { state } = useMove(s, 'r', 'hyper-fang', { x: 1, y: 0 });
    expect(hp(state, 'r')).toBe(4);
    const weak = parseMap(['...'], [u('m', 'machop', 1, 0, 'player', { hp: 1 }), u('r', 'rattata', 0, 0, 'wild')]);
    expect(hp(useMove(weak, 'r', 'hyper-fang', { x: 1, y: 0 }).state, 'r')).toBe(5);
  });
});

describe('Squirtle line', () => {
  it('Whirlpool floods the tile it hits', () => {
    const s = parseMap(['....'], [u('s', 'squirtle', 0, 0, 'player'), u('g', 'geodude', 2, 0, 'wild')]);
    const { state, events } = useMove(s, 's', 'whirlpool', { x: 2, y: 0 });
    expect(tileAt(state, { x: 2, y: 0 })?.terrain).toBe('water');
    expect(events.some((e) => e.kind === 'damage' && e.cause === 'splash')).toBe(true);
  });

  it('Hydro Cannon hits the first two units', () => {
    const s = parseMap(['......'], [u('b', 'blastoise', 0, 0, 'player'), u('a', 'rattata', 2, 0, 'wild'), u('c', 'rattata', 3, 0, 'wild')]);
    const { state } = useMove(s, 'b', 'hydro-cannon', { x: 2, y: 0 });
    expect(hp(state, 'a')).toBe(2);
    expect(hp(state, 'c')).toBe(4);
  });
});

describe('Bulbasaur line', () => {
  it('Chlorophyll: +1 movement when the turn starts in tall grass', () => {
    const s = parseMap(['"....'], [u('b', 'bulbasaur', 0, 0, 'player')]);
    expect(reachableTiles(startTurn(s, 'player'), 'b')).toHaveLength(4);
  });

  it('Sleep Powder: no move, no attack; Grass types are immune', () => {
    const s = parseMap(['...'], [u('i', 'ivysaur', 1, 0, 'player'), u('r', 'rattata', 0, 0, 'wild'), u('o', 'oddish', 2, 0, 'wild')]);
    const { state } = useMove(s, 'i', 'sleep-powder', { x: 0, y: 0 });
    expect(getUnit(state, 'r').status?.asleep).toBe(1);
    expect(getUnit(state, 'o').status?.asleep ?? 0).toBe(0);
  });
});

describe('Pikachu line', () => {
  it('Discharge chains through touching units, allies included', () => {
    const s = parseMap(['......'], [u('p', 'pikachu', 0, 0, 'player'), u('a', 'rattata', 2, 0, 'wild'), u('b', 'rattata', 3, 0, 'wild'), u('c', 'machop', 4, 0, 'player')]);
    const { state } = useMove(s, 'p', 'discharge', { x: 2, y: 0 });
    expect([hp(state, 'a'), hp(state, 'b'), hp(state, 'c')]).toEqual([4, 4, 4]);
  });

  it('Static Charge: +1 against paralyzed targets', () => {
    const s = parseMap(['....'], [u('p', 'pikachu', 0, 0, 'player'), u('r', 'rattata', 2, 0, 'wild', { status: { paralyzed: 1 } })]);
    expect(hp(useMove(s, 'p', 'discharge', { x: 2, y: 0 }).state, 'r')).toBe(3);
  });
});

describe('Cubone line', () => {
  it('Earthshaker: a foe knocked into a mountain takes 1 more; other knocks stay at 1', () => {
    const s = parseMap(['#....'], [u('c', 'cubone', 4, 0, 'player'), u('r', 'rattata', 1, 0, 'wild')]);
    // Bonemerang on (2,0) pushes the Rattata at (1,0) into the mountain.
    expect(hp(useMove(s, 'c', 'bonemerang', { x: 2, y: 0 }).state, 'r')).toBe(3);
    const pair = parseMap(['.....'], [u('c', 'cubone', 4, 0, 'player'), u('a', 'rattata', 0, 0, 'wild'), u('r', 'rattata', 1, 0, 'wild')]);
    expect(hp(useMove(pair, 'c', 'bonemerang', { x: 2, y: 0 }).state, 'r')).toBe(4);
  });

  it('Rock Slide drops a boulder on an empty tile', () => {
    const s = parseMap(['.....'], [u('m', 'marowak', 0, 0, 'player')]);
    expect(tileAt(useMove(s, 'm', 'rock-drop', { x: 3, y: 0 }).state, { x: 3, y: 0 })?.terrain).toBe('rock');
  });
});

describe('Charmander line', () => {
  it('Wildfire spreads the burn of a fainted foe to its allies, never to ours', () => {
    const s = parseMap(['...', '...'], [
      u('c', 'charmander', 0, 0, 'player'),
      u('r', 'rattata', 1, 0, 'wild', { hp: 1, status: { burn: 1 } }),
      u('z', 'rattata', 2, 0, 'wild'),
      u('m', 'machop', 1, 1, 'player'),
    ]);
    const { state } = useMove(s, 'c', 'ember', { x: 1, y: 0 });
    expect(getUnit(state, 'z').status?.burn).toBe(2);
    expect(getUnit(state, 'm').status?.burn ?? 0).toBe(0);
  });
});

describe('Growlithe line', () => {
  it('Flame Charge rushes to the first Pokémon and hits it', () => {
    const s = parseMap(['......'], [u('g', 'growlithe', 0, 0, 'player'), u('r', 'rattata', 4, 0, 'wild')]);
    const { state } = useMove(s, 'g', 'flame-charge', { x: 4, y: 0 });
    expect(getUnit(state, 'g').pos).toEqual({ x: 3, y: 0 });
    expect(getUnit(state, 'r').pos).toEqual({ x: 5, y: 0 });
  });

  it('Guard Dog: +1 only against a foe aiming at a building', () => {
    const base = parseMap(['.....', '.....'], [u('g', 'growlithe', 0, 0, 'player'), u('r', 'rattata', 1, 0, 'wild'), u('m', 'machop', 1, 1, 'player')]);
    const atAlly: GameState = { ...base, intents: [{ unitId: 'r', moveId: 'tackle', offset: { x: 0, y: 1 } }] };
    expect(hp(useMove(atAlly, 'g', 'bite', { x: 1, y: 0 }).state, 'r')).toBe(4);
    const town = parseMap(['.....', '.H...'], [u('g', 'growlithe', 0, 0, 'player'), u('r', 'rattata', 1, 0, 'wild')]);
    const atHouse: GameState = { ...town, intents: [{ unitId: 'r', moveId: 'tackle', offset: { x: 0, y: 1 } }] };
    expect(hp(useMove(atHouse, 'g', 'bite', { x: 1, y: 0 }).state, 'r')).toBe(3);
  });

  it('Roar makes the target slide until it hits something', () => {
    const s = parseMap(['......'], [u('g', 'growlithe', 0, 0, 'player'), u('r', 'rattata', 1, 0, 'wild')]);
    const { state } = useMove(s, 'g', 'roar', { x: 1, y: 0 });
    expect(getUnit(state, 'r').pos).toEqual({ x: 5, y: 0 });
    expect(hp(state, 'r')).toBe(5); // the map edge doesn't hurt
  });
});

describe('Poliwag line', () => {
  it('Aqua Ring shields an ally from the next hostile hit', () => {
    const s = parseMap(['....'], [u('p', 'poliwag', 0, 0, 'player'), u('m', 'machop', 2, 0, 'player'), u('r', 'rattata', 3, 0, 'wild')]);
    const shielded = useMove(s, 'p', 'aqua-ring', { x: 2, y: 0 }).state;
    const hit = useMove(shielded, 'r', 'hyper-fang', { x: 2, y: 0 }).state;
    expect(hp(hit, 'm')).toBe(5);
    expect(getUnit(hit, 'm').shielded).toBe(false);
  });

  it('Aqua Ring earns XP when its bubble blocks a hit', () => {
    const s = parseMap(['....'], [u('p', 'poliwag', 0, 0, 'player', { xp: 0 }), u('m', 'machop', 2, 0, 'player'), u('r', 'rattata', 3, 0, 'wild')]);
    const shielded = useMove(s, 'p', 'aqua-ring', { x: 2, y: 0 }).state;
    const hit = useMove(shielded, 'r', 'tackle', { x: 2, y: 0 }).state;
    expect(getUnit(hit, 'p').xp).toBe(2);
  });

  it('Water Absorb: starting in water heals 1 and gives +1 movement', () => {
    const s = parseMap(['~....'], [u('p', 'poliwag', 0, 0, 'player', { hp: 3 })]);
    const t = startTurn(s, 'player');
    expect(hp(t, 'p')).toBe(4);
    expect(getUnit(t, 'p').bonusMove).toBe(1);
  });
});

describe('Abra line', () => {
  it('Teleport swaps places with the first Pokémon in line', () => {
    const s = parseMap(['....'], [u('k', 'kadabra', 0, 0, 'player'), u('r', 'rattata', 3, 0, 'wild')]);
    const { state } = useMove(s, 'k', 'teleport', { x: 3, y: 0 });
    expect(getUnit(state, 'k').pos).toEqual({ x: 3, y: 0 });
    expect(getUnit(state, 'r').pos).toEqual({ x: 0, y: 0 });
  });

  it('Confuse Ray turns a telegraphed attack around', () => {
    const s: GameState = {
      ...parseMap(['....'], [u('a', 'abra', 0, 0, 'player'), u('r', 'rattata', 2, 0, 'wild')]),
      intents: [{ unitId: 'r', moveId: 'tackle', offset: { x: -1, y: 0 } }],
    };
    expect(useMove(s, 'a', 'confuse-ray', { x: 2, y: 0 }).state.intents?.[0]?.offset).toEqual({ x: 1, y: 0 });
  });

  it('Emergency Exit: teleports away from a knock-out, once', () => {
    const s = parseMap(['......'], [u('a', 'abra', 1, 0, 'player', { hp: 1 }), u('r', 'rattata', 0, 0, 'wild')]);
    const { state } = useMove(s, 'r', 'tackle', { x: 1, y: 0 });
    expect(getUnit(state, 'a')).toMatchObject({ hp: 1, exitUsed: true });
    expect(getUnit(state, 'a').pos.x).toBe(5);
  });
});

describe('Eevee line', () => {
  it('Adaptability: 50% more XP', () => {
    const s = parseMap(['...'], [u('e', 'eevee', 0, 0, 'player', { xp: 0 }), u('r', 'rattata', 1, 0, 'wild')]);
    const e = useMove(s, 'e', 'bite', { x: 1, y: 0 });
    expect(e.xpGained).toBe(2); // 1 damage -> 1 XP, rounded up
  });

  it('Storm Drain takes the hit aimed at an adjacent ally', () => {
    const s = parseMap(['....', '....'], [u('v', 'vaporeon', 1, 1, 'player', { hp: 6, maxHp: 6 }), u('m', 'machop', 1, 0, 'player'), u('r', 'rattata', 2, 0, 'wild')]);
    const { state } = useMove(s, 'r', 'tackle', { x: 1, y: 0 });
    expect(hp(state, 'm')).toBe(5);
    expect(hp(state, 'v')).toBe(5);
  });

  it('Acid Armor: no damage until its next turn', () => {
    const s = parseMap(['...'], [u('v', 'vaporeon', 1, 0, 'player'), u('r', 'rattata', 0, 0, 'wild')]);
    const armored = useMove(s, 'v', 'acid-armor', { x: 1, y: 0 }).state;
    expect(hp(useMove(armored, 'r', 'hyper-fang', { x: 1, y: 0 }).state, 'v')).toBe(5);
    expect(getUnit(startTurn(armored, 'player'), 'v').invulnerable).toBe(false);
  });

  it('Volt Switch: can finish its move after attacking', () => {
    const s = startTurn(parseMap(['.......'], [u('j', 'jolteon', 0, 0, 'player', { movement: 5 }), u('r', 'rattata', 3, 0, 'wild')]), 'player');
    const moved = moveUnit(s, 'j', { x: 2, y: 0 });
    const hit = useMove(moved, 'j', 'thunder-fang', { x: 3, y: 0 }).state;
    expect(reachableTiles(hit, 'j').length).toBeGreaterThan(0);
  });

  it('Pin Missile fires in all 4 lines', () => {
    const s = parseMap(['.....', '.....', '.....'], [u('j', 'jolteon', 2, 1, 'player'), u('a', 'rattata', 0, 1, 'wild'), u('b', 'rattata', 4, 1, 'wild')]);
    const { state } = useMove(s, 'j', 'pin-missile', { x: 2, y: 0 });
    expect(hp(state, 'a')).toBeLessThan(5);
    expect(hp(state, 'b')).toBeLessThan(5);
  });

  it('Flash Fire: Flare Blitz has no recoil', () => {
    const s = parseMap(['....'], [u('f', 'flareon', 0, 0, 'player'), u('r', 'rattata', 1, 0, 'wild')]);
    expect(hp(useMove(s, 'f', 'flare-blitz', { x: 1, y: 0 }).state, 'f')).toBe(5);
  });
});

describe('Dratini line', () => {
  it('Shed Skin clears statuses when the turn starts', () => {
    const s = parseMap(['..'], [u('d', 'dratini', 0, 0, 'player', { status: { poison: 2, rooted: 1 } })]);
    expect(getUnit(startTurn(s, 'player'), 'd').status).toEqual({});
  });

  it('Dragon Dance: +1 damage on the next attack and +1 movement next turn', () => {
    const s = parseMap(['......'], [u('d', 'dragonair', 0, 0, 'player'), u('r', 'rattata', 3, 0, 'wild')]);
    const danced = useMove(s, 'd', 'dragon-dance', { x: 0, y: 0 }).state;
    const next = startTurn(endOfTurnStatuses(danced, 'player').state, 'player');
    expect(getUnit(next, 'd').bonusMove).toBe(1);
    expect(hp(useMove(next, 'd', 'dragon-pulse', { x: 3, y: 0 }).state, 'r')).toBe(3);
  });

  it('Outrage: a knock-out lets Dragonite attack again; Moxie adds up', () => {
    const s = parseMap(['....'], [u('d', 'dragonite', 1, 0, 'player'), u('r', 'rattata', 2, 0, 'wild', { hp: 1 }), u('z', 'rattata', 0, 0, 'wild')]);
    const first = useMove(s, 'd', 'outrage', { x: 2, y: 0 }).state;
    expect(getUnit(first, 'd')).toMatchObject({ acted: false, kos: 1 });
  });

  it('Fly lands over obstacles and strikes around', () => {
    const s = parseMap(['.#...'], [u('d', 'dragonite', 0, 0, 'player'), u('r', 'rattata', 4, 0, 'wild')]);
    const { state } = useMove(s, 'd', 'fly', { x: 3, y: 0 });
    expect(getUnit(state, 'd').pos).toEqual({ x: 3, y: 0 });
    expect(hp(state, 'r')).toBeLessThan(5);
  });

  it('Wrap (player): 1 damage and the foe cannot move', () => {
    const s = parseMap(['...'], [u('d', 'dratini', 0, 0, 'player'), u('r', 'rattata', 1, 0, 'wild')]);
    const { state } = useMove(s, 'd', 'dragon-wrap', { x: 1, y: 0 });
    expect(getUnit(state, 'r')).toMatchObject({ hp: 4, boundBy: 'd', status: { rooted: 1 } });
  });
});

it('a shield on a building cancels the next hostile hit', () => {
  const s = parseMap(['.H..'], [u('p', 'poliwag', 3, 0, 'player'), u('r', 'rattata', 0, 0, 'wild')]);
  const shielded = useMove(s, 'p', 'aqua-ring', { x: 1, y: 0 }).state;
  const hit = applyEffects(shielded, [{ kind: 'damage', at: { x: 1, y: 0 }, amount: 1, by: 'r' }]).state;
  expect(hit.structures?.[0]?.hp).toBe(shielded.structures?.[0]?.hp);
});
