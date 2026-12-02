import { ARCHETYPES, type ArchetypeId } from './archetypes';
import type { PokeType } from './types-chart';

export interface SpeciesDef {
  readonly id: string;
  readonly name: string;
  readonly types: readonly PokeType[];
  readonly archetype: ArchetypeId;
  /** HP and walking range: the archetype's, plus the species adjustments. */
  readonly hp: number;
  readonly movement: number;
  /** Threat budget cost of a wild Pokémon of this species. */
  readonly threat: number;
  /** High Defense: physical hits deal 1 less damage. */
  readonly armor?: boolean;
  /** High Sp. Def: special hits deal 1 less damage. */
  readonly barrier?: boolean;
  /** Unique passive of its evolution line (see PASSIVES). */
  readonly passive?: PassiveId;
  /** Boss (final-stage Pokémon) or legendary: outside the archetype budgets, much tougher. */
  readonly tier?: 'boss' | 'legendary';
  /** Evolved Prodigy: far above its archetype's budget, the reward for raising a weak Pokémon. */
  readonly ascended?: boolean;
  /** Evolved wild Pokémon (Raticate, Magneton...): +2 HP and +1 damage on its moves, costs more threat. */
  readonly evolvedWild?: boolean;
  /** Wild spawn weight (1 = common). */
  readonly rarity?: number;
  /** At most this many per mission. */
  readonly maxPerMission?: number;
}

interface SpeciesData {
  readonly name: string;
  readonly types: readonly PokeType[];
  readonly archetype: ArchetypeId;
  /** Adjustments to the archetype budget, each within ±1. HP changes also change threat. */
  readonly hpBonus?: -1 | 0 | 1;
  readonly movementBonus?: -1 | 0 | 1;
  readonly armor?: boolean;
  readonly barrier?: boolean;
  readonly passive?: PassiveId;
  /** Boss tier: HP and movement are set directly instead of from the archetype. */
  readonly tier?: 'boss' | 'legendary';
  readonly ascended?: boolean;
  readonly evolvedWild?: boolean;
  readonly rarity?: number;
  readonly maxPerMission?: number;
  readonly hp?: number;
  readonly movement?: number;
}

/** Passives unique to an evolution line. */
export type PassiveId =
  | 'retaliate'
  | 'torrent'
  | 'chlorophyll'
  | 'static-charge'
  | 'earthshaker'
  | 'wildfire'
  | 'guard-dog'
  | 'water-absorb'
  | 'emergency-exit'
  | 'adaptability'
  | 'storm-drain'
  | 'volt-switch'
  | 'flash-fire'
  | 'shed-skin'
  | 'moxie'
  | 'pack';

export const PASSIVES: Record<PassiveId, { readonly name: string; readonly description: string }> = {
  retaliate: { name: 'Retaliate', description: 'Hit back for 1 damage when struck in close combat, unless knocked out.' },
  torrent: { name: 'Torrent', description: '+1 damage on every move while standing in water.' },
  chlorophyll: { name: 'Chlorophyll', description: '+1 movement when its turn starts in tall grass.' },
  'static-charge': { name: 'Static Charge', description: '+1 damage against paralyzed targets.' },
  earthshaker: { name: 'Earthshaker', description: 'Foes its moves knock into a mountain take 1 more damage.' },
  wildfire: { name: 'Wildfire', description: 'When a burned foe faints, the fire spreads to the foes around it (burn 2).' },
  'guard-dog': { name: 'Guard Dog', description: '+1 damage against foes threatening a building.' },
  'water-absorb': { name: 'Water Absorb', description: 'Starting its turn in water: heals 1 HP and gains +1 movement.' },
  'emergency-exit': { name: 'Emergency Exit', description: 'Once per battle, teleports away instead of being knocked out.' },
  adaptability: { name: 'Adaptability', description: 'Gains 50% more XP.' },
  'storm-drain': { name: 'Storm Drain', description: 'Takes the hits aimed at adjacent allies and buildings.' },
  'volt-switch': { name: 'Volt Switch', description: 'Can finish its move after attacking.' },
  'flash-fire': { name: 'Flash Fire', description: 'No recoil damage, immune to burns.' },
  'shed-skin': { name: 'Shed Skin', description: 'Sheds every status condition when its turn starts.' },
  moxie: { name: 'Moxie', description: '+1 damage for the rest of the battle for each foe it knocks out.' },
  pack: { name: 'Pack Hunter', description: '+1 damage against a target another pack member stands next to.' },
};

/** The passive of a species, if any. */
export const passiveOf = (species: string): PassiveId | undefined => speciesOf(species).passive;

const DATA: Record<string, SpeciesData> = {
  // Player squad: Brawler (Prime), Shooter (Brute), Support (Science).
  machop: { name: 'Machop', types: ['fighting'], archetype: 'brawler', passive: 'retaliate' },
  squirtle: { name: 'Squirtle', types: ['water'], archetype: 'shooter', passive: 'torrent' },
  bulbasaur: { name: 'Bulbasaur', types: ['grass', 'poison'], archetype: 'support', passive: 'chlorophyll' },
  // Evolutions (reached at level 2 and 3): same archetype, new moves, sometimes a new type.
  machoke: { name: 'Machoke', types: ['fighting'], archetype: 'brawler', passive: 'retaliate' },
  machamp: { name: 'Machamp', types: ['fighting'], archetype: 'brawler', passive: 'retaliate' },
  charmeleon: { name: 'Charmeleon', types: ['fire'], archetype: 'brawler', passive: 'wildfire' },
  charizard: { name: 'Charizard', types: ['fire', 'flying'], archetype: 'brawler', passive: 'wildfire' },
  arcanine: { name: 'Arcanine', types: ['fire'], archetype: 'brawler', passive: 'guard-dog' },
  wartortle: { name: 'Wartortle', types: ['water'], archetype: 'shooter', passive: 'torrent' },
  blastoise: { name: 'Blastoise', types: ['water'], archetype: 'shooter', passive: 'torrent' },
  raichu: { name: 'Raichu', types: ['electric'], archetype: 'shooter', passive: 'static-charge' },
  poliwhirl: { name: 'Poliwhirl', types: ['water'], archetype: 'support', passive: 'water-absorb' },
  poliwrath: { name: 'Poliwrath', types: ['water', 'fighting'], archetype: 'support', passive: 'water-absorb' },
  marowak: { name: 'Marowak', types: ['ground'], archetype: 'artillery', movementBonus: -1, passive: 'earthshaker' },
  ivysaur: { name: 'Ivysaur', types: ['grass', 'poison'], archetype: 'support', passive: 'chlorophyll' },
  venusaur: { name: 'Venusaur', types: ['grass', 'poison'], archetype: 'support', passive: 'chlorophyll' },
  kadabra: { name: 'Kadabra', types: ['psychic'], archetype: 'support', passive: 'emergency-exit' },
  alakazam: { name: 'Alakazam', types: ['psychic'], archetype: 'support', passive: 'emergency-exit' },
  // Eevee's evolutions: the payoff for raising a fragile Prodigy.
  vaporeon: { name: 'Vaporeon', types: ['water'], archetype: 'prodigy', ascended: true, hp: 6, movement: 3, passive: 'storm-drain' },
  jolteon: { name: 'Jolteon', types: ['electric'], archetype: 'prodigy', ascended: true, hp: 4, movement: 5, passive: 'volt-switch' },
  flareon: { name: 'Flareon', types: ['fire'], archetype: 'prodigy', ascended: true, hp: 5, movement: 4, passive: 'flash-fire' },
  // Dratini's line: a second Prodigy that pays off twice, at each level.
  dragonair: { name: 'Dragonair', types: ['dragon'], archetype: 'prodigy', ascended: true, hp: 4, movement: 4, passive: 'shed-skin' },
  dragonite: { name: 'Dragonite', types: ['dragon', 'flying'], archetype: 'prodigy', ascended: true, hp: 6, movement: 4, passive: 'moxie' },
  // Partners to recruit along the route.
  growlithe: { name: 'Growlithe', types: ['fire'], archetype: 'brawler', passive: 'guard-dog' },
  poliwag: { name: 'Poliwag', types: ['water'], archetype: 'support', passive: 'water-absorb' },
  cubone: { name: 'Cubone', types: ['ground'], archetype: 'artillery', movementBonus: -1, passive: 'earthshaker' },
  abra: { name: 'Abra', types: ['psychic'], archetype: 'support', passive: 'emergency-exit' },
  eevee: { name: 'Eevee', types: ['normal'], archetype: 'prodigy', passive: 'adaptability' },
  dratini: { name: 'Dratini', types: ['dragon'], archetype: 'prodigy', passive: 'shed-skin' },
  pikachu: { name: 'Pikachu', types: ['electric'], archetype: 'shooter', passive: 'static-charge' },
  charmander: { name: 'Charmander', types: ['fire'], archetype: 'brawler', passive: 'wildfire' },
  // Wild Pokémon (enemy side only).
  rattata: { name: 'Rattata', types: ['normal'], archetype: 'brawler', hpBonus: -1 },
  spearow: { name: 'Spearow', types: ['normal', 'flying'], archetype: 'skirmisher' },
  // Binds its prey with Wrap: a controller rather than a shooter.
  ekans: { name: 'Ekans', types: ['poison'], archetype: 'brawler', movementBonus: -1 },
  oddish: { name: 'Oddish', types: ['grass', 'poison'], archetype: 'artillery' },
  paras: { name: 'Paras', types: ['bug', 'grass'], archetype: 'brawler', hpBonus: -1 },
  zubat: { name: 'Zubat', types: ['poison', 'flying'], archetype: 'skirmisher' },
  mankey: { name: 'Mankey', types: ['fighting'], archetype: 'brawler' },
  magnemite: { name: 'Magnemite', types: ['electric', 'steel'], archetype: 'shooter', hpBonus: -1 },
  // Evolved wild forms: fewer of them, but tougher and harder-hitting (they replace the alphas).
  raticate: { name: 'Raticate', types: ['normal'], archetype: 'brawler', hpBonus: -1, evolvedWild: true },
  fearow: { name: 'Fearow', types: ['normal', 'flying'], archetype: 'skirmisher', evolvedWild: true },
  arbok: { name: 'Arbok', types: ['poison'], archetype: 'brawler', movementBonus: -1, evolvedWild: true },
  gloom: { name: 'Gloom', types: ['grass', 'poison'], archetype: 'artillery', evolvedWild: true },
  parasect: { name: 'Parasect', types: ['bug', 'grass'], archetype: 'brawler', hpBonus: -1, evolvedWild: true },
  golbat: { name: 'Golbat', types: ['poison', 'flying'], archetype: 'skirmisher', evolvedWild: true },
  primeape: { name: 'Primeape', types: ['fighting'], archetype: 'brawler', evolvedWild: true },
  magneton: { name: 'Magneton', types: ['electric', 'steel'], archetype: 'shooter', hpBonus: -1, evolvedWild: true },
  electrode: { name: 'Electrode', types: ['electric'], archetype: 'bomber', rarity: 0.3, maxPerMission: 1, evolvedWild: true },
  graveler: { name: 'Graveler', types: ['rock', 'ground'], archetype: 'artillery', hpBonus: 1, movementBonus: -1, armor: true, evolvedWild: true },
  // Rare, and never more than one: its explosion is brutal.
  voltorb: { name: 'Voltorb', types: ['electric'], archetype: 'bomber', rarity: 0.3, maxPerMission: 1 },
  // Only met in Gyarados' pond, flopping around its master.
  magikarp: { name: 'Magikarp', types: ['water'], archetype: 'brawler', hpBonus: -1 },
  // Sturdy and armored, but slow.
  geodude: { name: 'Geodude', types: ['rock', 'ground'], archetype: 'artillery', hpBonus: 1, movementBonus: -1, armor: true },
  // ---- Johto wild Pokémon.
  sentret: { name: 'Sentret', types: ['normal'], archetype: 'brawler', hpBonus: -1 },
  teddiursa: { name: 'Teddiursa', types: ['normal'], archetype: 'brawler', hpBonus: 1, movementBonus: -1 },
  // Water/Ground: shrugs off Electric moves and swims freely.
  wooper: { name: 'Wooper', types: ['water', 'ground'], archetype: 'brawler' },
  hoothoot: { name: 'Hoothoot', types: ['normal', 'flying'], archetype: 'skirmisher' },
  // Hunts in packs: hits harder when another Houndour is next to the prey.
  houndour: { name: 'Houndour', types: ['dark', 'fire'], archetype: 'skirmisher', passive: 'pack' },
  mareep: { name: 'Mareep', types: ['electric'], archetype: 'shooter', hpBonus: -1 },
  ledyba: { name: 'Ledyba', types: ['bug', 'flying'], archetype: 'shooter', hpBonus: -1 },
  slugma: { name: 'Slugma', types: ['fire'], archetype: 'artillery' },
  spinarak: { name: 'Spinarak', types: ['bug', 'poison'], archetype: 'support' },
  pineco: { name: 'Pineco', types: ['bug'], archetype: 'bomber', rarity: 0.3, maxPerMission: 1 },
  // Only around Tyranitar on Mt. Silver.
  larvitar: { name: 'Larvitar', types: ['rock', 'ground'], archetype: 'brawler' },
  furret: { name: 'Furret', types: ['normal'], archetype: 'brawler', hpBonus: -1, evolvedWild: true },
  ursaring: { name: 'Ursaring', types: ['normal'], archetype: 'brawler', hpBonus: 1, movementBonus: -1, evolvedWild: true },
  quagsire: { name: 'Quagsire', types: ['water', 'ground'], archetype: 'brawler', evolvedWild: true },
  noctowl: { name: 'Noctowl', types: ['normal', 'flying'], archetype: 'skirmisher', evolvedWild: true },
  houndoom: { name: 'Houndoom', types: ['dark', 'fire'], archetype: 'skirmisher', passive: 'pack', evolvedWild: true },
  flaaffy: { name: 'Flaaffy', types: ['electric'], archetype: 'shooter', hpBonus: -1, evolvedWild: true },
  ledian: { name: 'Ledian', types: ['bug', 'flying'], archetype: 'shooter', hpBonus: -1, evolvedWild: true },
  magcargo: { name: 'Magcargo', types: ['fire', 'rock'], archetype: 'artillery', evolvedWild: true },
  ariados: { name: 'Ariados', types: ['bug', 'poison'], archetype: 'support', evolvedWild: true },
  forretress: { name: 'Forretress', types: ['bug', 'steel'], archetype: 'bomber', rarity: 0.3, maxPerMission: 1, evolvedWild: true },
  pupitar: { name: 'Pupitar', types: ['rock', 'ground'], archetype: 'brawler', evolvedWild: true },
  // ---- Pokémon to protect (secondary objectives): they never act.
  jigglypuff: { name: 'Jigglypuff', types: ['normal'], archetype: 'support', hpBonus: 1 },
  slowpoke: { name: 'Slowpoke', types: ['water', 'psychic'], archetype: 'support', hpBonus: 1 },
  chansey: { name: 'Chansey', types: ['normal'], archetype: 'support', hpBonus: 1 },
  psyduck: { name: 'Psyduck', types: ['water'], archetype: 'support', hpBonus: 1 },
  // ---- Johto bosses and legendary.
  ampharos: { name: 'Ampharos', types: ['electric'], archetype: 'shooter', tier: 'boss', hp: 12, movement: 3 },
  tyranitar: { name: 'Tyranitar', types: ['rock', 'dark'], archetype: 'artillery', tier: 'boss', hp: 14, movement: 2, armor: true },
  'ho-oh': { name: 'Ho-Oh', types: ['fire', 'flying'], archetype: 'shooter', tier: 'legendary', hp: 20, movement: 4, barrier: true },
  // Bosses: final-stage Pokémon guarding the route, and the legendary at its end.
  golem: { name: 'Golem', types: ['rock', 'ground'], archetype: 'artillery', tier: 'boss', hp: 10, movement: 2, armor: true },
  gyarados: { name: 'Gyarados', types: ['water', 'flying'], archetype: 'shooter', tier: 'boss', hp: 12, movement: 3 },
  mewtwo: { name: 'Mewtwo', types: ['psychic'], archetype: 'shooter', tier: 'legendary', hp: 18, movement: 3, barrier: true },
};

/** What evolving gives a wild Pokémon, and what it costs in a mission's threat budget. */
export const EVOLVED_WILD = { hp: 2, damage: 1, threat: 3 } as const;

function build(id: string, d: SpeciesData): SpeciesDef {
  const a = ARCHETYPES[d.archetype];
  const hpBonus = d.hpBonus ?? 0;
  return {
    id,
    name: d.name,
    types: d.types,
    archetype: d.archetype,
    hp: d.hp ?? a.hp + hpBonus + (d.evolvedWild ? EVOLVED_WILD.hp : 0),
    movement: d.movement ?? a.movement + (d.movementBonus ?? 0),
    ...(d.tier ? { tier: d.tier } : {}),
    ...(d.ascended ? { ascended: true } : {}),
    ...(d.evolvedWild ? { evolvedWild: true } : {}),
    ...(d.rarity !== undefined ? { rarity: d.rarity } : {}),
    ...(d.maxPerMission !== undefined ? { maxPerMission: d.maxPerMission } : {}),
    // Armor or a barrier makes a unit harder to remove: count it as 1 extra threat.
    threat: a.threat + hpBonus + (d.armor || d.barrier ? 1 : 0) + (d.evolvedWild ? EVOLVED_WILD.threat : 0),
    ...(d.armor ? { armor: true } : {}),
    ...(d.barrier ? { barrier: true } : {}),
    ...(d.passive ? { passive: d.passive } : {}),
  };
}

export const SPECIES: Record<string, SpeciesDef> = Object.fromEntries(
  Object.entries(DATA).map(([id, d]) => [id, build(id, d)]),
);

/** Wild species that missions can field. */
export const WILD_SPECIES = ['rattata', 'spearow', 'ekans', 'geodude', 'oddish', 'paras', 'zubat', 'mankey', 'magnemite', 'voltorb'] as const;
/** Evolved forms of the wild species, met more and more often along the route. */
export const WILD_EVOLUTIONS: Readonly<Record<string, string>> = {
  rattata: 'raticate',
  spearow: 'fearow',
  ekans: 'arbok',
  geodude: 'graveler',
  oddish: 'gloom',
  paras: 'parasect',
  zubat: 'golbat',
  mankey: 'primeape',
  magnemite: 'magneton',
  voltorb: 'electrode',
  sentret: 'furret',
  teddiursa: 'ursaring',
  wooper: 'quagsire',
  hoothoot: 'noctowl',
  houndour: 'houndoom',
  mareep: 'flaaffy',
  ledyba: 'ledian',
  slugma: 'magcargo',
  spinarak: 'ariados',
  pineco: 'forretress',
  larvitar: 'pupitar',
};

/** Pokémon met as someone to protect during a mission. */
export const PROTECTED_SPECIES = ['jigglypuff', 'slowpoke', 'chansey', 'psyduck'] as const;

/** Johto's wild Pokémon, bosses and legendary. */
export const JOHTO_WILD = ['sentret', 'teddiursa', 'wooper', 'hoothoot', 'houndour', 'mareep', 'ledyba', 'slugma', 'spinarak', 'pineco'] as const;
export const JOHTO_BOSSES = ['ampharos', 'tyranitar'] as const;
export const JOHTO_LEGENDARY = 'ho-oh';
/** Final-stage bosses (mid-route) and the legendary waiting at the end. */
export const BOSS_SPECIES = ['golem', 'gyarados'] as const;
export const LEGENDARY_SPECIES = 'mewtwo';
/**
 * Partner Pokémon the player can field: iconic Pokémon, never met as wild enemies.
 * Wild species (Rattata, Spearow, Ekans, Geodude...) stay on the enemy side only.
 */
export const PLAYABLE_SPECIES = [
  'machop',
  'squirtle',
  'bulbasaur',
  'pikachu',
  'charmander',
  'growlithe',
  'poliwag',
  'cubone',
  'abra',
  'eevee',
  'dratini',
] as const;
/** Pokémon that can join the player's PC: base forms only (the others are reached by evolving). */
export const RECRUITABLE_SPECIES: readonly string[] = PLAYABLE_SPECIES;

/** Evolution options per species, taken when leveling up (Eevee lets the player choose). */
export const EVOLUTIONS: Readonly<Record<string, readonly string[]>> = {
  machop: ['machoke'],
  machoke: ['machamp'],
  charmander: ['charmeleon'],
  charmeleon: ['charizard'],
  growlithe: ['arcanine'],
  squirtle: ['wartortle'],
  wartortle: ['blastoise'],
  pikachu: ['raichu'],
  poliwag: ['poliwhirl'],
  poliwhirl: ['poliwrath'],
  cubone: ['marowak'],
  bulbasaur: ['ivysaur'],
  ivysaur: ['venusaur'],
  abra: ['kadabra'],
  kadabra: ['alakazam'],
  eevee: ['vaporeon', 'jolteon', 'flareon'],
  dratini: ['dragonair'],
  dragonair: ['dragonite'],
};

/** First stage of a species' evolution line (Blastoise -> Squirtle). */
export function baseForm(species: string): string {
  const parent = Object.entries(EVOLUTIONS).find(([, into]) => into.includes(species))?.[0];
  return parent ? baseForm(parent) : species;
}

/** Evolved forms of the partners. */
export const EVOLVED_SPECIES: readonly string[] = [...new Set(Object.values(EVOLUTIONS).flat())];

/** Every species the player can field: partners and their evolutions. */
export const PARTNER_SPECIES: readonly string[] = [...PLAYABLE_SPECIES, ...EVOLVED_SPECIES];

/** Fully evolved partner (no evolution left): its moves may hit 1 harder than its archetype cap. */
export const isFinalForm = (species: string) => !EVOLUTIONS[species] && EVOLVED_SPECIES.includes(species);

/** Unknown species (e.g. in tests) default to a plain Normal brawler with no defenses. */
export function speciesOf(id: string): SpeciesDef {
  return SPECIES[id] ?? { id, name: id, types: ['normal'], archetype: 'brawler', hp: 3, movement: 3, threat: 3 };
}
