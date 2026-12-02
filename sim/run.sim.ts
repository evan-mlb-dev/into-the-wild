import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { FLOORS, START_PC, speciesOf } from '../src/engine';
import { simulateRun, type RunLog } from './runSimulator';

/**
 * Full-run report. Run: npx vitest run -c vitest.sim.config.ts sim/run.sim.ts
 * Every trio of starters plays RUNS routes from the first floor to the legendary.
 * Writes sim/run-report.md.
 */
const RUNS = Number(process.env.RUNS ?? 12);

const combos = <T>(items: readonly T[], k: number): T[][] =>
  k === 0 ? [[]] : items.flatMap((x, i) => combos(items.slice(i + 1), k - 1).map((c) => [x, ...c]));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const name = (s: string) => speciesOf(s).name;

it('run report', () => {
  const t0 = Date.now();
  const starters = START_PC.map((p) => p.species);
  const trios = combos(starters, 3);
  const logs: RunLog[] = [];
  trios.forEach((trio, i) => {
    for (let k = 0; k < RUNS; k++) logs.push(simulateRun(70000 + i * 101 + k * 7, trio));
  });

  const lines: string[] = ['# Into the Wild — full-run simulation', ''];
  const won = logs.filter((l) => l.won);
  lines.push(
    `${logs.length} runs (${trios.length} starter trios × ${RUNS}) · **runs won: ${pct(won.length / logs.length)}** · ` +
      `avg battles per run ${avg(logs.map((l) => l.battles)).toFixed(1)} · avg Pokémon lost per run ${avg(logs.map((l) => l.fainted)).toFixed(2)}`,
    '',
    `Runs that also beat Johto (carried on with the same team): **${pct(logs.filter((l) => l.cleared.includes('johto')).length / logs.length)}** of all runs, ${pct(logs.filter((l) => l.cleared.includes('johto')).length / Math.max(1, won.length))} of Kanto champions.`,
    '',
  );

  // Where runs end.
  lines.push('## Where runs fail', '', '| Floor | Node | Runs ending here | Share of all runs | Cause: defeat / trust 0 / no Pokémon left |', '|---|---|---|---|---|');
  for (let f = 0; f < FLOORS; f++) {
    const here = logs.filter((l) => !l.won && l.endRegion === 'kanto' && l.endFloor === f);
    if (!here.length) continue;
    const kinds = [...new Set(here.map((l) => l.endKind))].join(', ');
    const by = (c: RunLog['cause']) => here.filter((l) => l.cause === c).length;
    lines.push(`| ${f + 1} | ${kinds} | ${here.length} | ${pct(here.length / logs.length)} | ${by('defeat')} / ${by('trust')} / ${by('wiped')} |`);
  }
  lines.push('');

  // Johto, for the Kanto champions who carried on.
  const inJohto = logs.filter((l) => l.won);
  if (inJohto.length) {
    lines.push('## Johto (Kanto champions carrying on)', '', '| Floor | Runs ending here | Avg level (top 3) | Avg trust |', '|---|---|---|---|');
    for (let f = 0; f < FLOORS; f++) {
      const ended = inJohto.filter((l) => !l.cleared.includes('johto') && l.endRegion === 'johto' && l.endFloor === f).length;
      const snaps = inJohto.map((l) => l.floors.find((s) => s.region === 'johto' && s.floor === f)).filter((s): s is NonNullable<typeof s> => !!s);
      if (!snaps.length && !ended) continue;
      lines.push(`| ${f + 1} | ${ended} | ${avg(snaps.map((s) => s.level)).toFixed(2)} | ${avg(snaps.map((s) => s.trust)).toFixed(1)} |`);
    }
    lines.push('');
  }

  // Progression per floor (runs still alive when leaving the floor).
  lines.push('## Progression per floor (runs still going)', '', '| Floor | Runs reaching it | Avg level (top 3) | Avg XP (top 3) | Avg trust | Avg ₽ | Avg PC size |', '|---|---|---|---|---|---|---|');
  for (let f = 0; f < FLOORS; f++) {
    const snaps = logs.map((l) => l.floors.find((s) => s.region === 'kanto' && s.floor === f)).filter((s): s is NonNullable<typeof s> => !!s);
    if (!snaps.length) continue;
    lines.push(
      `| ${f + 1} | ${pct(snaps.length / logs.length)} | ${avg(snaps.map((s) => s.level)).toFixed(2)} | ${avg(snaps.map((s) => s.xp)).toFixed(1)} | ${avg(snaps.map((s) => s.trust)).toFixed(1)} | ${avg(snaps.map((s) => s.money)).toFixed(0)} | ${avg(snaps.map((s) => s.pcSize)).toFixed(1)} |`,
    );
  }
  lines.push('');

  // Starter trios.
  lines.push('## Win rate by starter trio', '', '| Starters | Runs won | Avg floor reached | Pokémon lost/run |', '|---|---|---|---|');
  const rows = trios
    .map((trio) => {
      const ls = logs.filter((l) => l.starters.join() === trio.join());
      return { trio, win: avg(ls.map((l) => (l.won ? 1 : 0))), floor: avg(ls.map((l) => l.endFloor + 1)), lost: avg(ls.map((l) => l.fainted)) };
    })
    .sort((a, b) => b.win - a.win || b.floor - a.floor);
  for (const r of rows) lines.push(`| ${r.trio.map(name).join(', ')} | ${pct(r.win)} | ${r.floor.toFixed(1)} | ${r.lost.toFixed(2)} |`);
  lines.push('');

  // Each starter across all its trios.
  lines.push('## Each starter (all trios it is part of)', '', '| Starter | Runs won with it | Runs won without it |', '|---|---|---|');
  for (const s of starters) {
    const withIt = logs.filter((l) => l.starters.includes(s));
    const without = logs.filter((l) => !l.starters.includes(s));
    lines.push(`| ${name(s)} | ${pct(avg(withIt.map((l) => (l.won ? 1 : 0))))} | ${pct(avg(without.map((l) => (l.won ? 1 : 0))))} |`);
  }
  lines.push('', `_Generated in ${((Date.now() - t0) / 1000).toFixed(0)} s._`);
  writeFileSync('sim/run-report.md', lines.join('\n'));
});
