import type { Encounter } from './encounters';
import { MOVES, movesOf, type MoveId } from './moves';
import { memberMoveSlots, type BoxEntry } from './pc';
import { EVOLUTIONS, speciesOf } from './species';
import { talentOffers, TALENTS, type TalentId } from './talents';
import type { RunState } from './run';
import { levelOf } from './xp';

/**
 * Level-ups between battles: at each new level (up to 3), a Pokémon that can evolve evolves
 * (Eevee picks its evolution), otherwise it learns a talent chosen among two.
 */

export type LevelUp =
  | { readonly species: string; readonly level: number; readonly kind: 'evolve'; readonly into: readonly string[] }
  | {
      readonly species: string;
      readonly level: number;
      readonly kind: 'talent';
      readonly options: readonly TalentId[];
      /** Next move it could learn instead of a talent, if any is left. */
      readonly learn?: string;
    };

/** The next level-up waiting for a reward, if any. */
export function pendingLevelUp(run: RunState): LevelUp | null {
  for (const p of run.pc) {
    const rewarded = p.level ?? 1;
    if (levelOf(p.xp) <= rewarded) continue;
    const level = rewarded + 1;
    const into = EVOLUTIONS[p.species];
    if (into?.length) return { species: p.species, level, kind: 'evolve', into };
    const options = talentOffers(p.species, p.talents ?? [], run.seed * 13 + level * 7 + p.species.length);
    const learn = nextMove(p);
    return { species: p.species, level, kind: 'talent', options, ...(learn ? { learn } : {}) };
  }
  return null;
}

const updateEntry = (run: RunState, species: string, patch: (p: RunState['pc'][number]) => RunState['pc'][number]): RunState => ({
  ...run,
  pc: run.pc.map((p) => (p.species === species ? patch(p) : p)),
});

/** Next locked move of a PC entry, if any. */
export function nextMove(entry: BoxEntry): string | undefined {
  return movesOf(entry.species)[memberMoveSlots(entry)]?.id;
}

/** Evolving also teaches the next move of the evolved form's list. */
export function evolve(run: RunState, species: string, into: string, level: number): RunState {
  return updateEntry(run, species, (p) => ({ ...p, species: into, level, moves: Math.min(movesOf(into).length, memberMoveSlots(p) + 1) }));
}

export function learnMove(run: RunState, species: string, level?: number): RunState {
  return updateEntry(run, species, (p) => ({
    ...p,
    ...(level ? { level } : {}),
    moves: Math.min(movesOf(p.species).length, memberMoveSlots(p) + 1),
  }));
}

export function learnTalent(run: RunState, species: string, talent: TalentId | null, level: number): RunState {
  return updateEntry(run, species, (p) => ({ ...p, level, talents: talent ? [...(p.talents ?? []), talent] : p.talents ?? [] }));
}

export function levelUpEncounter(up: LevelUp): Encounter {
  const name = speciesOf(up.species).name;
  if (up.kind === 'evolve') {
    const choose = up.into.length > 1;
    return {
      title: `${name} reached level ${up.level}!`,
      text: choose ? `${name} is ready to evolve. Which form will it take? It will also learn a new move.` : `What? ${name} is evolving! It will also learn a new move.`,
      species: up.species,
      choices: up.into.map((to) => ({
        id: `evolve-${to}`,
        label: `Evolve into ${speciesOf(to).name}`,
        detail: speciesOf(to).types.map((t) => t.toUpperCase()).join(' / '),
        species: to,
        enabled: true,
        apply: (r: RunState) => ({ run: evolve(r, up.species, to, up.level), message: `${name} evolved into ${speciesOf(to).name}!` }),
      })),
    };
  }
  const learnChoice = up.learn
    ? [{
        id: `learn-${up.learn}`,
        label: `Learn ${MOVES[up.learn as MoveId].name}`,
        detail: MOVES[up.learn as MoveId].description,
        enabled: true,
        apply: (r: RunState) => ({ run: learnMove(r, up.species, up.level), message: `${name} learned ${MOVES[up.learn as MoveId].name}!` }),
      }]
    : [];
  if (up.options.length === 0 && learnChoice.length === 0) {
    return {
      title: `${name} reached level ${up.level}!`,
      text: `${name} grew tougher (+1 max HP).`,
      species: up.species,
      choices: [{ id: 'ok', label: 'Great!', enabled: true, apply: (r: RunState) => ({ run: learnTalent(r, up.species, null, up.level), message: '' }) }],
    };
  }
  return {
    title: `${name} reached level ${up.level}!`,
    text: `${name} grew tougher (+1 max HP). Learn a new move, or a talent?`,
    species: up.species,
    choices: [...learnChoice, ...up.options.map((t) => ({
      id: `talent-${t}`,
      label: TALENTS[t].name,
      detail: TALENTS[t].description,
      enabled: true,
      apply: (r: RunState) => ({ run: learnTalent(r, up.species, t, up.level), message: `${name} learned ${TALENTS[t].name}!` }),
    }))],
  };
}
