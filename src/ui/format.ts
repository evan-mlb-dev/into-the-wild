import type { MoveDef, PokeType } from '../engine';

export const displayName = (species: string) => species.charAt(0).toUpperCase() + species.slice(1);

export const TYPE_COLORS: Record<PokeType, number> = {
  normal: 0xa8a77a,
  fire: 0xee8130,
  water: 0x6390f0,
  grass: 0x7ac74c,
  flying: 0xa98ff3,
  rock: 0xb6a136,
  ground: 0xe2bf65,
};

const PATTERN_LABEL: Record<MoveDef['pattern'], string> = {
  melee: 'MELEE',
  projectile: 'LINE',
  pull: 'LINE',
  artillery: 'ARC',
  around: 'AROUND',
};

/** Short stat line such as "LINE · 1 DMG · PUSH". */
export function moveSummary(m: MoveDef): string {
  const push = m.pattern === 'pull' ? 'PULL' : m.push ? 'PUSH' : '';
  return [PATTERN_LABEL[m.pattern], m.damage > 0 ? `${m.damage} DMG` : '', push].filter(Boolean).join(' · ');
}

export const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
