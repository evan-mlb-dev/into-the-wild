import type { StatusId } from '../engine';

/** Color and short UI texts for each status condition. */
export const STATUS_STYLE: Record<StatusId, { color: number; css: string; short: string; effect: string }> = {
  poison: { color: 0xb15bff, css: '#c77dff', short: 'PSN', effect: '-1 HP at the end of its turn' },
  burn: { color: 0xff7a2f, css: '#ff9a52', short: 'BRN', effect: '-1 HP at the end of its turn' },
  rooted: { color: 0x4f9a3a, css: '#9cf07a', short: 'BIND', effect: 'cannot move' },
  paralyzed: { color: 0xf7d02c, css: '#ffe066', short: 'PAR', effect: 'cannot move' },
  frozen: { color: 0x7fd8ff, css: '#a8e6ff', short: 'FRZ', effect: 'cannot move or attack' },
  flinched: { color: 0xc8cdd8, css: '#e6ebf2', short: 'FLINCH', effect: 'cannot attack' },
  asleep: { color: 0x8a7fd8, css: '#b8aef5', short: 'SLP', effect: 'cannot move or attack' },
};
