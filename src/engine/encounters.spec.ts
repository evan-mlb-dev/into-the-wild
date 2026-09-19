import { describe, expect, it } from 'vitest';
import { encounterFor, eventEncounter, restEncounter, rewardEncounter, shopEncounter, tutorEncounter } from './encounters';
import { createRun, type RunNode, type RunState } from './run';

const node = (kind: RunNode['kind'], seed = 11, floor = 3): RunNode => ({ id: `n-${kind}-${seed}`, floor, col: 0, kind, next: [], seed });
const pick = (run: RunState, enc: ReturnType<typeof restEncounter>, id: string) => enc.choices.find((c) => c.id === id)!.apply(run);

describe('encounters', () => {
  const run = createRun(3);

  it('Pokémon Center restores trust (capped) or trains everyone', () => {
    const low = { ...run, trust: 2 };
    expect(pick(low, restEncounter(low), 'rest').run.trust).toBe(4);
    const full = { ...run, trust: run.maxTrust };
    expect(restEncounter(full).choices.find((c) => c.id === 'rest')!.enabled).toBe(false);
    expect(pick(run, restEncounter(run), 'train').run.pc.every((p) => p.xp === 5)).toBe(true);
  });

  it('shop items cost money, can be bought once, and stay open', () => {
    const rich = { ...run, money: 1000, trust: 3 };
    const n = node('shop');
    const enc = shopEncounter(rich, n);
    const trust = enc.choices.find((c) => c.id === 'trust')!;
    const result = trust.apply(rich);
    expect(result.again).toBe(true);
    expect(result.run.trust).toBe(4);
    expect(result.run.money).toBe(1000 - trust.cost!);
    expect(shopEncounter(result.run, n).choices.find((c) => c.id === 'trust')!.enabled).toBe(false);
    const recruits = enc.choices.filter((c) => c.id.startsWith('recruit-'));
    expect(recruits.length).toBeGreaterThan(0);
    expect(recruits[0]!.apply(rich).run.pc).toHaveLength(rich.pc.length + 1);
  });

  it('Rare Candy goes to the Pokémon of your choice', () => {
    const rich = { ...run, money: 1000 };
    const n = node('shop');
    const candy = shopEncounter(rich, n).choices.find((c) => c.id === 'candy')!;
    expect(candy.target?.options).toEqual(rich.pc.map((p) => p.species));
    const target = rich.pc[2]!.species;
    const result = candy.target!.apply(rich, target);
    expect(result.run.pc.find((p) => p.species === target)!.xp).toBe(10);
    expect(result.run.pc.filter((p) => p.species !== target).every((p) => p.xp === 0)).toBe(true);
    expect(result.run.money).toBe(1000 - candy.cost!);
    expect(shopEncounter(result.run, n).choices.find((c) => c.id === 'candy')!.enabled).toBe(false);
  });

  it('the Move Tutor sells lessons, as many as you can pay for', () => {
    const teach = tutorEncounter(run).choices.find((c) => c.id === 'teach')!;
    expect(teach.enabled).toBe(true);
    expect(teach.target?.detail?.('squirtle')).toBe('Learns Whirlpool');
    const first = teach.target!.apply(run, 'squirtle');
    expect(first.run.pc.find((p) => p.species === 'squirtle')?.moves).toBe(2);
    expect(first.run.money).toBe(run.money - teach.cost!);
    expect(first.again).toBe(true);
    // The tutor stays open for another lesson, until the money runs out.
    const again = tutorEncounter(first.run).choices.find((c) => c.id === 'teach')!;
    expect(again.enabled).toBe(first.run.money >= again.cost!);
    expect(tutorEncounter({ ...run, money: 0 }).choices.find((c) => c.id === 'teach')!.enabled).toBe(false);
    expect(encounterFor(run, node('tutor'))?.title).toBe('Move Tutor');
  });

  it('cannot buy what you cannot afford', () => {
    const broke = { ...run, money: 0 };
    expect(shopEncounter(broke, node('shop')).choices.filter((c) => c.cost).every((c) => !c.enabled)).toBe(true);
  });

  it('events are deterministic per node and always offer a way out', () => {
    for (let seed = 0; seed < 30; seed++) {
      const a = eventEncounter(run, node('event', seed));
      expect(a.title).toBe(eventEncounter(run, node('event', seed)).title);
      expect(a.choices.some((c) => c.enabled)).toBe(true);
    }
  });

  it('rewards offer the recruits plus a way to skip', () => {
    const enc = rewardEncounter(80, ['rattata', 'ekans'], node('elite'));
    expect(enc.choices.map((c) => c.id)).toEqual(['recruit-rattata', 'recruit-ekans', 'continue']);
  });

  it('battle nodes have no encounter', () => {
    expect(encounterFor(run, node('battle'))).toBeNull();
    expect(encounterFor(run, node('shop'))?.title).toBe('Poké Mart');
  });
});
