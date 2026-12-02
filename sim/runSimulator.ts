/**
 * Headless run simulator: plays a whole route, from the 3 starters to the legendary, with the
 * real rules carried over from one node to the next (XP, level-ups and evolutions, permadeath,
 * region trust, money, shops, Move Tutors, events, recruits).
 *
 * Decisions are simple heuristics (a reasonable but not optimal player):
 * - path: rest when the region's trust is low, Move Tutor when it can afford a lesson,
 *   elites once the squad is level 2, otherwise battles first;
 * - squad: the 3 Pokémon of the PC with the most XP;
 * - level-ups: evolve (first option), else learn the next move, else the first talent;
 * - shops: repair the village if hurt, then a lesson, then Rare Candy for the weakest member;
 * - events: the first available choice that isn't "leave"; recruits are always accepted.
 */
import {
  applyBattle,
  availableNodes,
  chooseStarters,
  continueToRegion,
  createRun,
  nextRegion,
  encounterFor,
  enterNode,
  evolve,
  isBattleNode,
  learnMove,
  learnTalent,
  levelOf,
  missionOptions,
  nextMove,
  pendingLevelUp,
  recruit,
  tutorPrice,
  type Choice,
  type RunNode,
  type RunState,
} from '../src/engine';
import { simulateBattle } from './simulator';

export interface FloorSnapshot {
  readonly region: string;
  readonly floor: number;
  /** Average level and XP of the 3 strongest Pokémon of the PC when leaving the floor. */
  readonly level: number;
  readonly xp: number;
  readonly trust: number;
  readonly money: number;
  readonly pcSize: number;
}

export interface RunLog {
  readonly starters: readonly string[];
  readonly won: boolean;
  /** Floor of the node where the run ended (the legendary's floor when won). */
  readonly endFloor: number;
  readonly endRegion: string;
  readonly endKind: RunNode['kind'] | null;
  readonly cause: 'won' | 'defeat' | 'trust' | 'wiped' | 'stuck';
  readonly floors: FloorSnapshot[];
  readonly battles: number;
  readonly fainted: number;
  /** Final squad species (evolved forms). */
  readonly finalSquad: readonly string[];
  /** Regions whose legendary was beaten during the run. */
  readonly cleared: readonly string[];
}

const strongest = (run: RunState) => [...run.pc].sort((a, b) => b.xp - a.xp).slice(0, 3);

/** Applies every pending level-up with a simple policy. */
function levelUps(run: RunState): RunState {
  let r = run;
  for (let guard = 0; guard < 20; guard++) {
    const up = pendingLevelUp(r);
    if (!up) return r;
    if (up.kind === 'evolve') r = evolve(r, up.species, up.into[0]!, up.level);
    else if (up.learn) r = learnMove(r, up.species, up.level);
    else r = learnTalent(r, up.species, up.options[0] ?? null, up.level);
  }
  return r;
}

/** Picks a choice (and its target) and applies it, repeating while the encounter stays open. */
function playEncounter(run: RunState, node: RunNode): RunState {
  let r = run;
  for (let guard = 0; guard < 10; guard++) {
    const enc = encounterFor(r, node);
    if (!enc) return r;
    const choice = pickChoice(r, node, enc.choices);
    if (!choice) return r;
    const squad = strongest(r).map((p) => p.species);
    const result = choice.target
      ? choice.target.apply(r, choice.target.options.find((s) => squad.includes(s)) ?? choice.target.options[0]!)
      : choice.apply(r);
    r = result.run;
    if (!result.again) return r;
  }
  return r;
}

function pickChoice(run: RunState, node: RunNode, choices: readonly Choice[]): Choice | undefined {
  const usable = choices.filter((c) => c.enabled && c.id !== 'leave' && (!c.target || c.target.options.length > 0));
  const by = (id: string) => usable.find((c) => c.id === id || c.id.startsWith(id));
  switch (node.kind) {
    case 'rest':
      return run.trust < run.maxTrust ? by('rest') : by('train');
    case 'tutor':
      return by('teach');
    case 'shop':
      return (run.trust < run.maxTrust - 1 ? by('trust') : undefined) ?? by('tutor') ?? by('candy');
    default:
      return usable[0];
  }
}

/** How much the heuristic player wants to go to a node. */
function nodeScore(run: RunState, node: RunNode): number {
  const level = strongest(run).reduce((t, p) => t + levelOf(p.xp), 0) / 3;
  const students = run.pc.some((p) => nextMove(p));
  switch (node.kind) {
    case 'rest':
      return run.trust <= run.maxTrust - 2 ? 10 : 2;
    case 'tutor':
      return students && run.money >= tutorPrice(node.floor) ? 7 : 1;
    case 'shop':
      return run.money >= 120 ? 4 : 1;
    case 'elite':
      return level >= 2 ? 6 : 1;
    case 'battle':
      return 5;
    case 'event':
      return 3;
    default:
      return 5;
  }
}

export function simulateRun(seed: number, starters: readonly string[]): RunLog {
  let run = chooseStarters(createRun(seed), starters);
  const floors: FloorSnapshot[] = [];
  let battles = 0;
  let fainted = 0;
  let last: RunNode | null = null;
  let cause: RunLog['cause'] = 'stuck';

  const cleared: string[] = [];
  for (let step = 0; step < 80 && run.status !== 'lost'; step++) {
    // Beat a legendary: carry on into the next region if there is one.
    if (run.status === 'won') {
      cleared.push(run.region);
      const next = nextRegion(run.region);
      if (!next) break;
      run = continueToRegion(run, next);
    }
    const options = availableNodes(run);
    if (!options.length) break;
    const node = [...options].sort((a, b) => nodeScore(run, b) - nodeScore(run, a))[0]!;
    run = enterNode(run, node.id);
    last = node;

    if (isBattleNode(node)) {
      battles++;
      const squad = strongest(run);
      const log = simulateBattle({
        seed: node.seed,
        squad,
        options: missionOptions(run, node),
        maxTurns: node.kind === 'boss' || node.kind === 'legendary' ? 15 : 12,
      });
      const result = applyBattle(run, node, log.final!, log.won);
      fainted += result.fainted.length;
      run = result.run;
      for (const s of result.offers) run = recruit(run, s);
      if (run.status === 'lost') {
        cause = !log.won ? 'defeat' : run.trust <= 0 ? 'trust' : 'wiped';
        if (run.pc.length === 0) cause = 'wiped';
        else if (run.trust <= 0) cause = 'trust';
      }
    } else {
      run = playEncounter(run, node);
    }
    run = levelUps(run);

    const top = strongest(run);
    floors.push({
      region: run.region,
      floor: node.floor,
      level: top.reduce((t, p) => t + levelOf(p.xp), 0) / Math.max(1, top.length),
      xp: top.reduce((t, p) => t + p.xp, 0) / Math.max(1, top.length),
      trust: run.trust,
      money: run.money,
      pcSize: run.pc.length,
    });
  }
  if (run.status === 'won' && !cleared.includes(run.region)) cleared.push(run.region);
  if (cleared.length) cause = run.status === 'lost' ? cause : 'won';
  return {
    starters,
    cleared,
    won: cleared.includes('kanto'),
    endFloor: last?.floor ?? 0,
    endRegion: run.region,
    endKind: last?.kind ?? null,
    cause,
    floors,
    battles,
    fainted,
    finalSquad: strongest(run).map((p) => p.species),
  };
}
