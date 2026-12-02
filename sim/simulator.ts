/**
 * Headless battle simulator for balance testing. Mirrors the real turn flow of BattleScene:
 * opening enemy phase, then [player turn -> player statuses -> enemy intents -> spawns
 * (hurried when the board is empty) -> announcements -> wild planning -> wild statuses].
 *
 * The player side is driven by a greedy AI that reads the telegraphed attacks: for each
 * Pokémon it tries every destination x move x target, simulates the action and then the
 * enemy intents, and keeps the option with the best "damage dealt minus damage suffered".
 */
import {
  advanceSpawns,
  announceSpawns,
  endOfTurnStatuses,
  generateMission,
  getUnit,
  hurryReinforcements,
  missionOutcome,
  moveUnit,
  knownMoves,
  canAct,
  nextTurn,
  planTurn,
  reachableTiles,
  resolveEvent,
  resolveIntent,
  startTurn,
  useMove,
  validTargets,
  type BattleEvent,
  type BoxEntry,
  type GameState,
  type MissionOptions,
  type MoveId,
  type Unit,
} from '../src/engine';

const alive = (s: GameState, side: 'player' | 'wild') => s.units.filter((u) => u.side === side && u.hp > 0);
const hpOf = (s: GameState, side: 'player' | 'wild') => alive(s, side).reduce((t, u) => t + u.hp, 0);
const koOf = (s: GameState, side: 'player' | 'wild') => s.units.filter((u) => u.side === side && u.hp <= 0).length;
const buildingHp = (s: GameState) => (s.structures ?? []).reduce((t, b) => t + b.hp, 0);

/** Damage the telegraphed attacks would do to the village and the squad if resolved now. */
function intentLoss(s: GameState): number {
  let st = s;
  let loss = 0;
  for (const intent of s.intents ?? []) {
    const r = resolveIntent(st, intent);
    if (!r) continue;
    loss += 25 * (buildingHp(st) - buildingHp(r.state)) + 10 * (hpOf(st, 'player') - hpOf(r.state, 'player')) + 30 * (koOf(r.state, 'player') - koOf(st, 'player'));
    st = r.state;
  }
  return loss;
}

/** Value of an action's direct outcome for the player. */
function actionGain(before: GameState, after: GameState): number {
  return (
    10 * (hpOf(before, 'wild') - hpOf(after, 'wild')) +
    15 * (koOf(after, 'wild') - koOf(before, 'wild')) -
    25 * (buildingHp(before) - buildingHp(after)) -
    12 * (hpOf(before, 'player') - hpOf(after, 'player')) -
    30 * (koOf(after, 'player') - koOf(before, 'player'))
  );
}

export interface UnitStats {
  species: string;
  damageDealt: number;
  kills: number;
  damageTaken: number;
  fainted: boolean;
  actions: number;
}

export interface HitLog {
  attacker: string;
  defender: string;
  move: string;
  amount: number;
  effectiveness: string;
}

export interface BattleLog {
  won: boolean;
  turns: number;
  trustLost: number;
  buildingsLost: number;
  squadKOs: number;
  units: Record<string, UnitStats>;
  /** Damage dealt by each wild species: to the squad, and to buildings. */
  wild: Record<string, { toSquad: number; toBuildings: number; appearances: number; killed: number }>;
  hits: HitLog[];
  /** Per move used by the squad: uses, total damage to wild Pokémon, kills. */
  moves: Record<string, { uses: number; damage: number; kills: number }>;
  /** State at the end of the battle (XP earned, trust left...), for run simulations. */
  final?: GameState;
}

function recordEvents(log: BattleLog, s: GameState, attackerId: string, moveId: string, events: readonly BattleEvent[]) {
  const attacker = s.units.find((u) => u.id === attackerId)!;
  for (const e of events) {
    if (e.kind === 'damage' || e.kind === 'bump') {
      const amount = e.kind === 'damage' ? e.amount : 1;
      const victim = s.units.find((u) => u.id === e.unitId)!;
      if (attacker.side === 'player' && victim.side === 'wild') {
        log.units[attackerId]!.damageDealt += amount;
        if (e.hp <= 0) log.units[attackerId]!.kills++;
      }
      if (victim.side === 'player') {
        log.units[victim.id]!.damageTaken += amount;
        if (attacker.side === 'wild') log.wild[attacker.species]!.toSquad += amount;
      }
      if (e.kind === 'damage') {
        log.hits.push({ attacker: attacker.species, defender: victim.species, move: moveId, amount: e.amount, effectiveness: e.effectiveness });
      }
    }
    if (e.kind === 'structure' && attacker.side === 'wild') log.wild[attacker.species]!.toBuildings += e.amount;
    if (e.kind === 'bump' && e.structure && attacker.side === 'wild') log.wild[attacker.species]!.toBuildings += 1;
  }
}

function ensureWild(log: BattleLog, s: GameState) {
  for (const u of s.units) {
    if (u.side !== 'wild') continue;
    log.wild[u.species] ??= { toSquad: 0, toBuildings: 0, appearances: 0, killed: 0 };
  }
}

/** One player turn driven by the greedy, telegraph-aware AI. */
function playerTurn(state: GameState, log: BattleLog): GameState {
  let s = state;
  for (const unit of alive(s, 'player')) {
    const current = getUnit(s, unit.id);
    if (current.hp <= 0) continue;
    let best = { score: -intentLoss(s), state: s, moveId: '', events: [] as readonly BattleEvent[] };
    const destinations = [current.pos, ...reachableTiles(s, unit.id)];
    for (const dest of destinations) {
      const moved = dest === current.pos ? s : moveUnit(s, unit.id, dest);
      const stay = -intentLoss(moved);
      if (stay > best.score) best = { score: stay, state: moved, moveId: '', events: [] };
      for (const move of canAct(s, unit.id) ? knownMoves(current) : []) {
        for (const target of validTargets(moved, unit.id, move.id as MoveId)) {
          const r = useMove(moved, unit.id, move.id as MoveId, target);
          const score = actionGain(moved, r.state) - intentLoss(r.state);
          if (score > best.score) best = { score, state: r.state, moveId: move.id, events: r.events };
        }
      }
    }
    if (best.moveId) {
      const before = { dmg: log.units[unit.id]!.damageDealt, kills: log.units[unit.id]!.kills };
      recordEvents(log, s, unit.id, best.moveId, best.events);
      log.units[unit.id]!.actions++;
      const m = (log.moves[best.moveId] ??= { uses: 0, damage: 0, kills: 0 });
      m.uses++;
      m.damage += log.units[unit.id]!.damageDealt - before.dmg;
      m.kills += log.units[unit.id]!.kills - before.kills;
    }
    s = best.state;
    if (missionOutcome(s)) return s;
  }
  return s;
}

/** Enemy phase exactly as BattleScene runs it. Returns the state ready for the player's turn. */
function enemyPhase(state: GameState, log: BattleLog, initial: boolean): { state: GameState; over: boolean } {
  let s = state;
  if (!initial) {
    // The environment strikes first, then the telegraphed attacks.
    if (s.event) s = resolveEvent(s).state;
    if (missionOutcome(s)) return { state: s, over: true };
    for (const intent of s.intents ?? []) {
      const r = resolveIntent(s, intent);
      if (!r) continue;
      recordEvents(log, s, intent.unitId, intent.moveId, r.events);
      s = r.state;
    }
    s = { ...s, intents: [] };
    if (missionOutcome(s, true)) return { state: s, over: true };
  }
  s = advanceSpawns(s).state;
  if (missionOutcome(s)) return { state: s, over: true };
  const hurried = hurryReinforcements(s);
  if (hurried !== s) s = advanceSpawns(hurried).state;
  if (missionOutcome(s)) return { state: s, over: true };
  ensureWild(log, s);
  s = announceSpawns(s).state;
  s = planTurn(s, 'wild').state;
  s = endOfTurnStatuses(s, 'wild').state;
  if (missionOutcome(s)) return { state: s, over: true };
  return { state: startTurn(nextTurn(s), 'player'), over: false };
}

export interface BattleSetup {
  seed: number;
  squad: readonly BoxEntry[];
  options: MissionOptions;
  /** Safety cap (boss fights have no turn limit). */
  maxTurns?: number;
  /** Override squad units after generation (e.g. to apply talents/levels). */
  tweakSquad?: (u: Unit) => Unit;
}

export function simulateBattle(setup: BattleSetup): BattleLog {
  let s = generateMission(setup.seed, setup.squad, setup.options);
  if (setup.tweakSquad) s = { ...s, units: s.units.map((u) => (u.side === 'player' ? setup.tweakSquad!(u) : u)) };
  const log: BattleLog = { won: false, turns: 0, trustLost: 0, buildingsLost: 0, squadKOs: 0, units: {}, wild: {}, hits: [], moves: {} };
  for (const u of s.units) if (u.side === 'player') log.units[u.id] = { species: u.species, damageDealt: 0, kills: 0, damageTaken: 0, fainted: false, actions: 0 };
  const startTrust = s.trust ?? 0;
  const startBuildings = (s.structures ?? []).filter((b) => b.hp > 0).length;
  const seenWild = new Set<string>();
  const countWild = (st: GameState) => {
    for (const u of st.units) if (u.side === 'wild' && !seenWild.has(u.id)) {
      seenWild.add(u.id);
      ensureWild(log, st);
      log.wild[u.species]!.appearances++;
    }
  };

  let phase = enemyPhase(s, log, true);
  s = phase.state;
  countWild(s);
  const cap = setup.maxTurns ?? 12;
  while (!phase.over && log.turns < cap) {
    log.turns++;
    s = playerTurn(s, log);
    if (missionOutcome(s)) break;
    s = endOfTurnStatuses(s, 'player').state;
    if (missionOutcome(s)) break;
    phase = enemyPhase(s, log, false);
    s = phase.state;
    countWild(s);
  }
  const outcome = missionOutcome(s, true);
  log.won = outcome === 'victory';
  log.trustLost = startTrust - (s.trust ?? 0);
  log.buildingsLost = startBuildings - (s.structures ?? []).filter((b) => b.hp > 0).length;
  for (const u of s.units) {
    if (u.side === 'player' && u.hp <= 0) {
      log.units[u.id]!.fainted = true;
      log.squadKOs++;
    }
    if (u.side === 'wild' && u.hp <= 0) log.wild[u.species]!.killed++;
  }
  log.final = s;
  return log;
}
