import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import type { BoxEntry } from '../src/engine';
import { simulateBattle, type BattleLog } from './simulator';

/**
 * Focused balance check for one squad. Run:
 *   SQUAD=machop,squirtle,cubone OUT=sim/team.md npx vitest run -c vitest.sim.config.ts sim/team.sim.ts
 */
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (x: number) => `${(100 * x).toFixed(0)}%`;

it('team report', () => {
  const species = (process.env.SQUAD ?? 'machop,squirtle,cubone').split(',');
  const out = process.env.OUT ?? 'sim/team.md';
  const lines = [`# ${species.join(' + ')}`, '', '| Stage | Difficulty | Win% | Trust lost | Squad KOs | Turns | Dmg dealt per Pokémon |', '|---|---|---|---|---|---|---|'];
  const stages: [string, number, number][] = [
    ['Lv1, 1 move', 0, 1],
    ['Lv2, 2 moves', 25, 2],
  ];
  for (const [stage, xp, moves] of stages) {
    for (const difficulty of [0, 3, 6]) {
      const squad: BoxEntry[] = species.map((s) => ({ species: s, xp, moves }));
      const logs: BattleLog[] = [];
      for (let k = 0; k < 120; k++) logs.push(simulateBattle({ seed: 31000 + k * 7, squad, options: { difficulty } }));
      const per = species.map((sp) => avg(logs.map((l) => Object.values(l.units).find((u) => u.species === sp)?.damageDealt ?? 0)).toFixed(1));
      lines.push(
        `| ${stage} | ${difficulty} | ${pct(avg(logs.map((l) => (l.won ? 1 : 0))))} | ${avg(logs.map((l) => l.trustLost)).toFixed(2)} | ${avg(logs.map((l) => l.squadKOs)).toFixed(2)} | ${avg(logs.map((l) => l.turns)).toFixed(1)} | ${species.map((s, i) => `${s} ${per[i]}`).join(' · ')} |`,
      );
    }
  }
  writeFileSync(out, lines.join('\n') + '\n');
});
