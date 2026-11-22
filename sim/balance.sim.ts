import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { EVOLUTIONS, PLAYABLE_SPECIES, speciesOf, type BoxEntry, type TalentId } from '../src/engine';
import { simulateBattle, type BattleLog } from './simulator';

/**
 * Balance report. Run: npx vitest run -c vitest.sim.config.ts sim/balance.sim.ts
 * Writes sim/report.md and sim/report.json.
 */

const combos = <T>(items: readonly T[], k: number): T[][] => {
  if (k === 0) return [[]];
  return items.flatMap((x, i) => combos(items.slice(i + 1), k - 1).map((c) => [x, ...c]));
};
const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const f1 = (x: number) => x.toFixed(2);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const entry = (species: string, xp = 0, talents: TalentId[] = [], moves = 1): BoxEntry => ({ species, xp, moves, ...(talents.length ? { talents } : {}) });

interface Agg {
  battles: number;
  wins: number;
  dmg: number[];
  kills: number[];
  taken: number[];
  fainted: number;
}

function aggregateBySpecies(logs: BattleLog[]): Map<string, Agg> {
  const by = new Map<string, Agg>();
  for (const log of logs) {
    for (const u of Object.values(log.units)) {
      const a = by.get(u.species) ?? { battles: 0, wins: 0, dmg: [], kills: [], taken: [], fainted: 0 };
      a.battles++;
      if (log.won) a.wins++;
      a.dmg.push(u.damageDealt);
      a.kills.push(u.kills);
      a.taken.push(u.damageTaken);
      if (u.fainted) a.fainted++;
      by.set(u.species, a);
    }
  }
  return by;
}

function speciesTable(logs: BattleLog[], title: string): string {
  const by = aggregateBySpecies(logs);
  const overall = avg(logs.map((l) => (l.won ? 1 : 0)));
  const rows = [...by.entries()]
    .map(([sp, a]) => {
      const without = logs.filter((l) => !Object.values(l.units).some((u) => u.species === sp));
      const wrWith = a.wins / a.battles;
      const wrWithout = avg(without.map((l) => (l.won ? 1 : 0)));
      return { sp, a, wrWith, delta: wrWith - wrWithout };
    })
    .sort((x, y) => avg(y.a.dmg) - avg(x.a.dmg));
  const lines = [
    `### ${title}`,
    `${logs.length} battles · overall win rate ${pct(overall)} · avg trust lost ${f1(avg(logs.map((l) => l.trustLost)))} · avg squad KOs ${f1(avg(logs.map((l) => l.squadKOs)))}`,
    '',
    '| Species | Archetype | Win% with | Δ win% vs without | Dmg dealt/battle | Kills/battle | Dmg taken/battle | Faint rate |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map(
      ({ sp, a, wrWith, delta }) =>
        `| ${speciesOf(sp).name} | ${speciesOf(sp).archetype} | ${pct(wrWith)} | ${delta >= 0 ? '+' : ''}${pct(delta)} | ${f1(avg(a.dmg))} | ${f1(avg(a.kills))} | ${f1(avg(a.taken))} | ${pct(a.fainted / a.battles)} |`,
    ),
    '',
  ];
  return lines.join('\n');
}

function movesTable(logs: BattleLog[], title: string): string {
  const moves = new Map<string, { uses: number; damage: number; kills: number }>();
  for (const l of logs) for (const [id, m] of Object.entries(l.moves)) {
    const t = moves.get(id) ?? { uses: 0, damage: 0, kills: 0 };
    t.uses += m.uses;
    t.damage += m.damage;
    t.kills += m.kills;
    moves.set(id, t);
  }
  const rows = [...moves.entries()].sort((a, b) => b[1].damage / b[1].uses - a[1].damage / a[1].uses);
  return [
    `### ${title}`,
    '| Move | Uses | Avg damage/use | Kills/use |',
    '|---|---|---|---|',
    ...rows.map(([id, m]) => `| ${id} | ${m.uses} | ${f1(m.damage / m.uses)} | ${f1(m.kills / m.uses)} |`),
    '',
  ].join('\n');
}

function matchupTable(logs: BattleLog[]): string {
  const by = new Map<string, Map<string, { n: number; dmg: number }>>();
  for (const l of logs) for (const h of l.hits) {
    if (!PLAYABLE_SPECIES.includes(h.attacker as never)) continue;
    const row = by.get(h.attacker) ?? new Map();
    const c = row.get(h.defender) ?? { n: 0, dmg: 0 };
    c.n++;
    c.dmg += h.amount;
    row.set(h.defender, c);
    by.set(h.attacker, row);
  }
  const defenders = ['rattata', 'spearow', 'ekans', 'geodude', 'oddish', 'paras', 'zubat', 'mankey'];
  return [
    '### Average damage per hit, partner vs wild species',
    `| Partner | ${defenders.map((d) => speciesOf(d).name).join(' | ')} |`,
    `|---|${defenders.map(() => '---').join('|')}|`,
    ...[...by.entries()].map(([a, row]) => `| ${speciesOf(a).name} | ${defenders.map((d) => (row.get(d) ? f1(row.get(d)!.dmg / row.get(d)!.n) : '—')).join(' | ')} |`),
    '',
  ].join('\n');
}

function wildTable(logs: BattleLog[]): string {
  const by = new Map<string, { app: number; squad: number; bld: number; killed: number }>();
  for (const l of logs) for (const [sp, w] of Object.entries(l.wild)) {
    const t = by.get(sp) ?? { app: 0, squad: 0, bld: 0, killed: 0 };
    t.app += w.appearances;
    t.squad += w.toSquad;
    t.bld += w.toBuildings;
    t.killed += w.killed;
    by.set(sp, t);
  }
  return [
    '### Wild Pokémon threat (per appearance)',
    '| Species | Archetype | Threat cost | Appearances | Dmg to squad | Dmg to buildings | Killed by squad |',
    '|---|---|---|---|---|---|---|',
    ...[...by.entries()].map(
      ([sp, t]) => `| ${speciesOf(sp).name} | ${speciesOf(sp).archetype} | ${speciesOf(sp).threat} | ${t.app} | ${f1(t.squad / t.app)} | ${f1(t.bld / t.app)} | ${pct(t.killed / t.app)} |`,
    ),
    '',
  ].join('\n');
}

const summary = (logs: BattleLog[]) => ({
  battles: logs.length,
  winRate: avg(logs.map((l) => (l.won ? 1 : 0))),
  trustLost: avg(logs.map((l) => l.trustLost)),
  squadKOs: avg(logs.map((l) => l.squadKOs)),
  turns: avg(logs.map((l) => l.turns)),
});

it('balance report', () => {
  const sections: string[] = ['# Into the Wild — balance simulation', ''];
  const json: Record<string, unknown> = {};
  const t0 = Date.now();

  // A. Base partners, every squad of 3, at three difficulties.
  const base = [...PLAYABLE_SPECIES];
  const squads = combos(base, 3);
  for (const difficulty of [0, 4, 8]) {
    const logs: BattleLog[] = [];
    squads.forEach((sq, i) => {
      for (let k = 0; k < 6; k++) logs.push(simulateBattle({ seed: 1000 + i * 31 + k * 7 + difficulty, squad: sq.map((s) => entry(s)), options: { difficulty } }));
    });
    sections.push(speciesTable(logs, `A. Base partners (level 1), difficulty ${difficulty}`));
    if (difficulty === 4) {
      sections.push(movesTable(logs, 'A. Moves used by base partners (difficulty 4)'));
      sections.push(matchupTable(logs));
      sections.push(wildTable(logs));
    }
    json[`base_d${difficulty}`] = summary(logs);
  }

  // E. Mid-route (level 2, 2 moves): each line at its level-2 form (Eevee's three branches apart).
  const midForms = base.flatMap((s) => EVOLUTIONS[s] ?? [s]);
  const midLogs: BattleLog[] = [];
  combos(midForms, 3).forEach((sq, i) => {
    for (let k = 0; k < 2; k++) midLogs.push(simulateBattle({ seed: 3000 + i * 13 + k, squad: sq.map((s) => entry(s, 25, [], 2)), options: { difficulty: 5 } }));
  });
  sections.push(speciesTable(midLogs, 'E. Level-2 forms (2 moves), difficulty 5'));
  sections.push(movesTable(midLogs, 'E. Moves used at level 2'));
  json.mid_d5 = summary(midLogs);

  // B. Fully evolved partners (level 3), late-route difficulty.
  const finals = Object.keys(EVOLUTIONS).flatMap((s) => EVOLUTIONS[s]!).filter((s) => !EVOLUTIONS[s]);
  const finalSquads = combos(finals, 3);
  const finalLogs: BattleLog[] = [];
  finalSquads.forEach((sq, i) => {
    for (let k = 0; k < 2; k++) finalLogs.push(simulateBattle({ seed: 5000 + i * 17 + k, squad: sq.map((s) => entry(s, 60, [], 3)), options: { difficulty: 9 } }));
  });
  sections.push(speciesTable(finalLogs, 'B. Final evolutions (level 3), difficulty 9'));
  sections.push(movesTable(finalLogs, 'B. Moves used by final evolutions'));
  json.finals_d9 = summary(finalLogs);

  // C. Talents on a reference squad (all three members get the talent).
  const ref = ['machop', 'squirtle', 'bulbasaur'];
  const talents: (TalentId | null)[] = [null, 'sturdy', 'quick-feet', 'power', 'thick-skin', 'swift-swim'];
  // Level 2 reference squad with two moves each.
  const talentRows: string[] = ['### C. Talents (Machop + Squirtle + Bulbasaur, difficulty 5, 120 battles each)', '| Talent | Win% | Trust lost | Squad KOs | Dmg dealt (squad) |', '|---|---|---|---|---|'];
  for (const t of talents) {
    const logs: BattleLog[] = [];
    for (let k = 0; k < 120; k++) logs.push(simulateBattle({ seed: 9000 + k, squad: ref.map((s) => entry(s, 25, t ? [t] : [], 2)), options: { difficulty: 5 } }));
    const s = summary(logs);
    const dmg = avg(logs.map((l) => Object.values(l.units).reduce((a, u) => a + u.damageDealt, 0)));
    talentRows.push(`| ${t ?? '(none)'} | ${pct(s.winRate)} | ${f1(s.trustLost)} | ${f1(s.squadKOs)} | ${f1(dmg)} |`);
    json[`talent_${t ?? 'none'}`] = { ...s, dmg };
  }
  sections.push(talentRows.join('\n') + '\n');

  // D. Boss fights with a realistic squad for that point of the route.
  const bossRows: string[] = ['### D. Boss fights (40 battles each)', '| Fight | Squad | Win% | Trust lost | Squad KOs | Turns |', '|---|---|---|---|---|---|'];
  const bossCases: [string, string[], number, number][] = [
    ['golem', ['machoke', 'wartortle', 'ivysaur'], 30, 4],
    ['golem', ['machop', 'squirtle', 'bulbasaur'], 10, 4],
    ['gyarados', ['machamp', 'blastoise', 'venusaur'], 60, 8],
    ['gyarados', ['machoke', 'wartortle', 'ivysaur'], 40, 8],
    ['mewtwo', ['machamp', 'blastoise', 'venusaur'], 60, 10],
    ['mewtwo', ['raichu', 'arcanine', 'alakazam'], 60, 10],
  ];
  for (const [boss, squad, xp, difficulty] of bossCases) {
    const logs: BattleLog[] = [];
    for (let k = 0; k < 40; k++) logs.push(simulateBattle({ seed: 20000 + k, squad: squad.map((s) => entry(s, xp, [], xp >= 60 ? 3 : xp >= 25 ? 2 : 1)), options: { difficulty, boss }, maxTurns: 15 }));
    const s = summary(logs);
    bossRows.push(`| ${speciesOf(boss).name} (diff ${difficulty}) | ${squad.map((x) => speciesOf(x).name).join(', ')} (xp ${xp}) | ${pct(s.winRate)} | ${f1(s.trustLost)} | ${f1(s.squadKOs)} | ${f1(s.turns)} |`);
    json[`boss_${boss}_${squad.join('-')}`] = s;
  }
  sections.push(bossRows.join('\n') + '\n');

  sections.push(`_Generated in ${((Date.now() - t0) / 1000).toFixed(0)} s._`);
  writeFileSync('sim/report.md', sections.join('\n'));
  writeFileSync('sim/report.json', JSON.stringify(json, null, 2));
});
