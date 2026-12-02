import { createRng } from './mapgen';
import { levelOf } from './xp';
import { ownsFamily, recruit, recruitPool, type RunNode, type RunState } from './run';
import { learnMove, nextMove } from './levelup';
import { MOVES, type MoveId } from './moves';
import { trustLabel } from './regions';
import { RECRUITABLE_SPECIES, speciesOf } from './species';

/**
 * Non-battle nodes (events, shops, Pokémon Centers) and post-battle rewards, as data:
 * an encounter is a title, a text and choices that transform the run.
 */

export interface Choice {
  readonly id: string;
  readonly label: string;
  readonly detail?: string;
  /** Price in Poké Dollars, paid when chosen. */
  readonly cost?: number;
  /** Species shown next to the choice (recruits). */
  readonly species?: string;
  /** The choice needs a PC Pokémon picked first (Rare Candy): `apply` is then never called directly. */
  readonly target?: {
    readonly prompt: string;
    readonly options: readonly string[];
    /** Line under each option (default: level and XP). */
    readonly detail?: (species: string) => string;
    readonly apply: (run: RunState, species: string) => { run: RunState; message: string; again?: boolean };
  };
  readonly enabled: boolean;
  /** Applies the choice. `again`: the encounter stays open (shops). */
  readonly apply: (run: RunState) => { run: RunState; message: string; again?: boolean };
}

export interface Encounter {
  readonly title: string;
  readonly text: string;
  /** Species shown in the encounter art, if any. */
  readonly species?: string;
  readonly choices: readonly Choice[];
}

const CANDY_XP = 10;

const addTrust = (run: RunState, n: number): RunState => ({ ...run, trust: Math.max(0, Math.min(run.maxTrust, run.trust + n)) });
const addMoney = (run: RunState, n: number): RunState => ({ ...run, money: Math.max(0, run.money + n) });
const addXpAll = (run: RunState, n: number): RunState => ({ ...run, pc: run.pc.map((p) => ({ ...p, xp: p.xp + n })) });
const notInPc = recruitPool;

const leave: Choice = { id: 'leave', label: 'Leave', enabled: true, apply: (run) => ({ run, message: 'You move on.' }) };

function buy(run: RunState, node: RunNode, item: string, cost: number, effect: (r: RunState) => RunState): RunState {
  const bought = { ...run.bought, [node.id]: [...(run.bought[node.id] ?? []), item] };
  return effect({ ...addMoney(run, -cost), bought });
}

/** Shop: recruits, trust repairs and Rare Candy. Each item can be bought once per shop. */
export function shopEncounter(run: RunState, node: RunNode): Encounter {
  const rng = createRng(node.seed + 77);
  const priceScale = 1 + node.floor * 0.08;
  // A single Pokémon for sale, and a pricey one.
  const recruits = rng.shuffle(notInPc(run)).slice(0, 1);
  const sold = run.bought[node.id] ?? [];
  const item = (id: string, label: string, detail: string, cost: number, effect: (r: RunState) => RunState, species?: string): Choice => ({
    id,
    label,
    detail,
    cost,
    ...(species ? { species } : {}),
    enabled: !sold.includes(id) && run.money >= cost,
    apply: (r) => ({ run: buy(r, node, id, cost, effect), message: `Bought ${label}.`, again: true }),
  });
  return {
    title: 'Poké Mart',
    text: 'The local shopkeeper offers supplies, and a couple of Pokémon looking for a trainer.',
    choices: [
      ...recruits.map((s) =>
        item(`recruit-${s}`, `Recruit ${speciesOf(s).name}`, 'Joins your PC', Math.round(160 * priceScale), (r) => recruit(r, s), s),
      ),
      ...tutorItems(run, rng, priceScale, item),
      item('trust', 'Repair the village', `+1 ${trustLabel(run.region)}`, Math.round(50 * priceScale), (r) => addTrust(r, 1)),
      ...(run.pc.length ? [candyItem(run, item('candy', 'Rare Candy', `+${CANDY_XP} XP to the Pokémon of your choice`, Math.round(60 * priceScale), (r) => r))] : []),
      leave,
    ],
  };
}

/** Rare Candy: bought for one PC Pokémon, picked after clicking. */
function candyItem(run: RunState, base: Choice): Choice {
  return {
    ...base,
    target: {
      prompt: 'Give the Rare Candy to which Pokémon?',
      options: run.pc.map((p) => p.species),
      apply: (r, species) => {
        const { run: paid } = base.apply(r);
        return {
          run: { ...paid, pc: paid.pc.map((p) => (p.species === species ? { ...p, xp: p.xp + CANDY_XP } : p)) },
          message: `${speciesOf(species).name} ate the Rare Candy. +${CANDY_XP} XP.`,
          again: true,
        };
      },
    },
  };
}

/** Move Tutor: teaches the next locked move to a PC Pokémon still missing some. */
function tutorItems(
  run: RunState,
  rng: ReturnType<typeof createRng>,
  priceScale: number,
  item: (id: string, label: string, detail: string, cost: number, effect: (r: RunState) => RunState, species?: string) => Choice,
): Choice[] {
  const students = run.pc.filter((p) => nextMove(p));
  if (!students.length) return [];
  const p = rng.pick(students);
  const move = MOVES[nextMove(p) as MoveId];
  return [item(`tutor-${p.species}`, `Move Tutor: ${move.name}`, `${speciesOf(p.species).name} learns ${move.name}`, Math.round(70 * priceScale), (r) => learnMove(r, p.species), p.species)];
}

/** Price of one lesson at the Move Tutor, growing along the route. */
export const tutorPrice = (floor: number) => Math.round(60 * (1 + floor * 0.08));

/**
 * Move Tutor: pay to have any Pokémon of the PC learn its next move. As many lessons as the
 * player can afford: the tutor stays open after each one.
 */
export function tutorEncounter(run: RunState, floor = 0): Encounter {
  const cost = tutorPrice(floor);
  const students = run.pc.filter((p) => nextMove(p)).map((p) => p.species);
  const moveName = (species: string) => {
    const entry = run.pc.find((p) => p.species === species);
    const id = entry && nextMove(entry);
    return id ? MOVES[id as MoveId].name : '';
  };
  return {
    title: 'Move Tutor',
    text: students.length
      ? 'An old master of the moves teaches new techniques, for a fee. As many lessons as you can pay for.'
      : 'An old master of the moves smiles: your Pokémon already know everything he could teach.',
    choices: [
      {
        id: 'teach',
        label: 'Learn a move',
        detail: 'Pick a Pokémon',
        cost,
        enabled: students.length > 0 && run.money >= cost,
        apply: (r) => ({ run: r, message: '' }),
        target: {
          prompt: 'Which Pokémon should learn a new move?',
          options: students,
          detail: (species) => `Learns ${moveName(species)}`,
          apply: (r, species) => ({
            run: learnMove(addMoney(r, -cost), species),
            message: `${speciesOf(species).name} learned ${moveName(species)}! (-₽${cost})`,
            again: true,
          }),
        },
      },
      leave,
    ],
  };
}

/** Pokémon Center: rest the region or train the whole PC. */
export function restEncounter(run: RunState): Encounter {
  return {
    title: 'Pokémon Center',
    text: 'Nurse Joy welcomes you. There is time for one thing before heading out.',
    choices: [
      {
        id: 'rest',
        label: 'Help the villagers',
        detail: `+2 ${trustLabel(run.region)}`,
        enabled: run.trust < run.maxTrust,
        apply: (r) => ({ run: addTrust(r, 2), message: `The villagers feel safer. +2 ${trustLabel(r.region)}.` }),
      },
      {
        id: 'train',
        label: 'Train together',
        detail: '+5 XP to every Pokémon in your PC',
        enabled: true,
        apply: (r) => ({ run: addXpAll(r, 5), message: 'Your Pokémon trained hard. +5 XP each.' }),
      },
    ],
  };
}

type EventBuilder = (run: RunState, node: RunNode) => Encounter;

const EVENTS: readonly EventBuilder[] = [
  (run, node) => {
    const s = createRng(node.seed + 1).pick(notInPc(run).length ? notInPc(run) : RECRUITABLE_SPECIES);
    return {
      title: 'A lost Pokémon',
      text: `A wild ${speciesOf(s).name} has been following you since the last village. It looks at you hopefully.`,
      species: s,
      choices: [
        { id: 'take', label: `Take ${speciesOf(s).name} in`, detail: 'Joins your PC', species: s, enabled: !ownsFamily(run, s), apply: (r) => ({ run: recruit(r, s), message: `${speciesOf(s).name} joined your PC!` }) },
        { id: 'return', label: 'Bring it back to the village', detail: `+1 ${trustLabel(run.region)}`, enabled: true, apply: (r) => ({ run: addTrust(r, 1), message: `The villagers thank you. +1 ${trustLabel(r.region)}.` }) },
      ],
    };
  },
  (run) => ({
    title: 'Berry grove',
    text: 'An untouched grove, heavy with ripe berries.',
    choices: [
      { id: 'sell', label: 'Harvest and sell', detail: '+45 ₽', enabled: true, apply: (r) => ({ run: addMoney(r, 45), message: 'You sold the berries. +45 ₽.' }) },
      { id: 'share', label: 'Share with the villagers', detail: `+1 ${trustLabel(run.region)}`, enabled: true, apply: (r) => ({ run: addTrust(r, 1), message: `A feast in the village square. +1 ${trustLabel(r.region)}.` }) },
    ],
  }),
  () => ({
    title: 'An old trainer',
    text: 'A retired trainer offers to share a lifetime of battle tips, or a bit of savings.',
    choices: [
      { id: 'tips', label: 'Listen to the tips', detail: '+4 XP to every Pokémon', enabled: true, apply: (r) => ({ run: addXpAll(r, 4), message: 'Your Pokémon learned a lot. +4 XP each.' }) },
      { id: 'money', label: 'Accept the savings', detail: '+60 ₽', enabled: true, apply: (r) => ({ run: addMoney(r, 60), message: 'You pocket the savings. +60 ₽.' }) },
    ],
  }),
  (run, node) => ({
    title: 'Suspicious gambler',
    text: 'A man in a trench coat shuffles three cups. "Double or nothing, kid?"',
    choices: [
      {
        id: 'bet',
        label: 'Bet 50 ₽',
        detail: 'Win 120 ₽, or lose it all',
        cost: 50,
        enabled: run.money >= 50,
        apply: (r) => {
          const win = createRng(node.seed + 9).chance(0.5);
          return win
            ? { run: addMoney(r, -50 + 120), message: 'You found the ball! +120 ₽.' }
            : { run: addMoney(r, -50), message: 'The cup was empty. -50 ₽.' };
        },
      },
      leave,
    ],
  }),
  (run) => ({
    title: 'Collapsed bridge',
    text: 'A storm took out the bridge to a nearby hamlet. The villagers could use a hand.',
    choices: [
      { id: 'repair', label: 'Pay for repairs', detail: `-40 ₽, +2 ${trustLabel(run.region)}`, cost: 40, enabled: run.money >= 40, apply: (r) => ({ run: addTrust(addMoney(r, -40), 2), message: `The bridge stands again. +2 ${trustLabel(r.region)}.` }) },
      { id: 'detour', label: 'Take the long way', detail: 'Nothing happens', enabled: true, apply: (r) => ({ run: r, message: 'You take the long way around.' }) },
    ],
  }),
];

export function eventEncounter(run: RunState, node: RunNode): Encounter {
  return createRng(node.seed + 3).pick(EVENTS)(run, node);
}

/** Post-battle screen: money is already paid; pick an optional recruit. */
export function rewardEncounter(money: number, offers: readonly string[], node: RunNode, fainted: readonly string[] = [], bonus: readonly string[] = []): Encounter {
  const what = node.kind === 'boss' ? 'boss' : node.kind === 'elite' ? 'elite battle' : 'battle';
  const lost = fainted.length ? ` ${fainted.map((s) => speciesOf(s).name).join(' and ')} fainted and will not come back.` : '';
  return {
    title: 'Victory!',
    text: `You won the ${what}: +${money} ₽.${bonus.length ? ` ${bonus.join('. ')}.` : ''}${lost}${offers.length ? ' Some Pokémon want to join you.' : ''}`,
    choices: [
      ...offers.map((s) => ({
        id: `recruit-${s}`,
        label: `Recruit ${speciesOf(s).name}`,
        detail: 'Joins your PC',
        species: s,
        enabled: true,
        apply: (r: RunState) => ({ run: recruit(r, s), message: `${speciesOf(s).name} joined your PC!` }),
      })),
      { id: 'continue', label: offers.length ? 'Skip' : 'Continue', enabled: true, apply: (r) => ({ run: r, message: '' }) },
    ],
  };
}

export function encounterFor(run: RunState, node: RunNode): Encounter | null {
  switch (node.kind) {
    case 'event':
      return eventEncounter(run, node);
    case 'shop':
      return shopEncounter(run, node);
    case 'rest':
      return restEncounter(run);
    case 'tutor':
      return tutorEncounter(run, node.floor);
    default:
      return null;
  }
}

/** Level shown in the UI for a PC entry. */
export const pcLevel = (xp: number) => levelOf(xp);
