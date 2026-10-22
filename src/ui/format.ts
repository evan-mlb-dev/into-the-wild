import type Phaser from 'phaser';
import { speciesOf, type MoveDef, type PokeType } from '../engine';
import { STATUS_STYLE } from './statusStyle';
import { textStyle } from './text';

export const displayName = (species: string) => speciesOf(species).name;

export const TYPE_COLORS: Record<PokeType, number> = {
  normal: 0xa8a77a,
  fire: 0xee8130,
  water: 0x6390f0,
  electric: 0xf7d02c,
  grass: 0x7ac74c,
  ice: 0x96d9d6,
  fighting: 0xc22e28,
  poison: 0xa33ea1,
  ground: 0xe2bf65,
  flying: 0xa98ff3,
  psychic: 0xf95587,
  bug: 0xa6b91a,
  rock: 0xb6a136,
  ghost: 0x735797,
  dragon: 0x6f35fc,
  dark: 0x705746,
  steel: 0xb7b7ce,
  fairy: 0xd685ad,
};

const PATTERN_LABEL: Record<MoveDef['pattern'], string> = {
  melee: 'MELEE',
  projectile: 'LINE',
  pull: 'LINE',
  artillery: 'ARC',
  around: 'AROUND',
  dash: 'CHARGE',
  leap: 'LEAP',
  self: 'SELF',
  cross: '4 LINES',
};

export const CATEGORY_LABEL: Record<MoveDef['category'], string> = { physical: 'PHYS', special: 'SPEC' };

/** Short stat line such as "SPEC · LINE · 1 DMG · PUSH". */
export function moveSummary(m: MoveDef): string {
  const push = m.pattern === 'pull' ? 'PULL' : m.slide ? 'SLIDE' : m.toss ? 'THROW' : m.push ? 'PUSH' : '';
  const special = m.shield ? 'SHIELD' : m.swap ? 'SWAP' : m.flip ? 'TURN AROUND' : m.chain ? 'CHAIN' : m.terrain === 'water' ? 'FLOOD' : m.terrain === 'rock' ? 'BOULDER' : m.rampage ? 'KO: AGAIN' : m.buff === 'invulnerable' ? 'NO DAMAGE' : m.buff === 'dance' ? '+1 DMG +1 MOVE' : '';
  const reach = m.range ? `≤${m.range}` : '';
  const tag = (x: NonNullable<MoveDef['inflict']>) => `${STATUS_STYLE[x.status].short}${x.turns > 1 ? ` ${x.turns}` : ''}`;
  const status = [m.inflict, m.also].filter((x): x is NonNullable<MoveDef['inflict']> => !!x).map(tag).join(' ');
  const dmg = m.damage > 0 ? (m.pierce ? `${m.damage}+${m.pierce} DMG` : `${m.damage} DMG`) : '';
  const recoil = m.recoil ? (m.recoil >= 10 ? 'USER FAINTS' : `RECOIL ${m.recoil}`) : '';
  return [CATEGORY_LABEL[m.category], [PATTERN_LABEL[m.pattern], reach].filter(Boolean).join(' '), dmg, push, special, status, recoil]
    .filter(Boolean)
    .join(' · ');
}

/** Small colored type badge with the full type name. Returns its width plus spacing. */
export function drawTypeBadge(scene: Phaser.Scene, container: Phaser.GameObjects.Container, x: number, y: number, type: PokeType): number {
  const w = 24;
  const h = 7;
  const g = scene.add.graphics();
  g.fillStyle(0x0b0d12).fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle(TYPE_COLORS[type]).fillRect(x, y, w, h);
  const t = scene.add
    .text(x + w / 2, y + h / 2, type.toUpperCase(), textStyle(5, '#ffffff', { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 1.2 }))
    .setOrigin(0.5);
  // Long names (ELECTRIC, PSYCHIC) are squeezed to fit the badge.
  if (t.width > w - 2) t.setScale((w - 2) / t.width, 1);
  container.add([g, t]);
  return w + 3;
}

export const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
