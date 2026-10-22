import Phaser from 'phaser';
import { ARCHETYPES, knownMoves, PASSIVES, passiveOf, speciesOf, STATUS_IDS, STATUS_NAMES, TALENTS, type Unit } from '../engine';
import { STATUS_STYLE } from './statusStyle';
import { CATEGORY_LABEL, displayName, drawTypeBadge, hex, moveSummary, TYPE_COLORS } from './format';
import { textStyle } from './text';

/**
 * Bottom-right info card for the hovered (or selected) unit: types, HP, defenses and moves.
 * Lets the player read matchups before attacking, like Into the Breach's unit tooltip.
 */

const W = 160;
const NAME = textStyle(8, '#e6ebf2', { fontStyle: 'bold' });
const SUB = textStyle(7, '#9aa5b8');

export class UnitInfo extends Phaser.GameObjects.Container {
  private shownId: string | null = null;
  private shownKey = '';
  private shownNote: string | undefined;

  constructor(
    scene: Phaser.Scene,
    private readonly right: number,
    private readonly bottom: number,
  ) {
    super(scene, 0, 0);
    scene.add.existing(this);
  }

  /** `note` adds a highlighted line under the name (e.g. for an announced spawn). */
  show(unit: Unit | null, note?: string): void {
    const key = unit ? `${unit.hp}|${JSON.stringify(unit.status ?? {})}|${unit.moveSlots ?? ''}|${unit.exitUsed ?? ''}|${unit.shielded ?? ''}|${unit.invulnerable ?? ''}|${unit.charged ?? ''}|${unit.rage ?? ''}` : '';
    if (unit?.id === this.shownId && key === this.shownKey && note === this.shownNote) return;
    this.shownKey = key;
    this.shownNote = note;
    this.shownId = unit?.id ?? null;
    this.removeAll(true);
    this.setVisible(unit !== null);
    if (!unit) return;

    const def = speciesOf(unit.species);
    const bg = this.scene.add.graphics();
    this.add(bg);
    let y = 6;
    this.add(this.scene.add.text(6, y, `${unit.alpha ? 'Alpha ' : ''}${displayName(unit.species)}`, unit.alpha ? { ...NAME, color: '#ffc83d' } : NAME));
    this.add(
      this.scene.add
        .text(W - 6, y, `HP ${unit.hp}/${unit.maxHp}`, { ...SUB, color: unit.side === 'player' ? '#6fb7ff' : '#ff6a5c' })
        .setOrigin(1, 0),
    );
    y += 12;
    if (note) {
      const t = this.scene.add.text(6, y, note, { ...SUB, color: '#c79bff', wordWrap: { width: W - 12 } });
      this.add(t);
      y += t.height + 3;
    }
    let x = 6;
    for (const t of def.types) x += drawTypeBadge(this.scene, this, x, y, t);
    y += 12;
    const arch = ARCHETYPES[def.archetype];
    const archText = this.scene.add.text(6, y, arch.name.toUpperCase(), { ...SUB, color: '#c79bff', fontStyle: 'bold' });
    this.add(archText);
    y += archText.height + 2;
    // Temporary boons.
    const boons = [unit.shielded && 'SHIELDED · next hit cancelled', unit.invulnerable && 'ACID ARMOR · takes no damage', unit.charged && 'POWERED UP · +1 damage next attack', (unit.rage ?? 0) > 0 && `RAGE (${unit.rage}) · immune to statuses`].filter(Boolean) as string[];
    for (const b of boons) {
      this.add(this.scene.add.text(6, y, b, { ...SUB, color: '#bfe8ff' }));
      y += 10;
    }
    for (const id of STATUS_IDS) {
      const n = unit.status?.[id] ?? 0;
      if (n <= 0) continue;
      this.add(this.scene.add.text(6, y, `${STATUS_NAMES[id]} (${n}) · ${STATUS_STYLE[id].effect}`, { ...SUB, color: STATUS_STYLE[id].css }));
      y += 10;
    }
    // Passives, drawn like the moves: a colored bar, the name, a PASSIVE tag and what it does.
    const passive = (name: string, desc: string, color: number) => {
      const swatch = this.scene.add.graphics();
      const label = this.scene.add.text(12, y, name, NAME);
      const tag = this.scene.add.text(W - 6, y, 'PASSIVE', { ...SUB, color: hex(color) }).setOrigin(1, 0);
      const sub = this.scene.add.text(12, y + 9, desc, { ...SUB, wordWrap: { width: W - 18 } });
      swatch.fillStyle(color).fillRect(6, y + 1, 3, 6 + sub.height);
      this.add([swatch, label, tag, sub]);
      y += 11 + sub.height;
    };
    y += 2;
    const own = passiveOf(unit.species);
    if (own) passive(PASSIVES[own].name + (own === 'emergency-exit' && unit.exitUsed ? ' (used)' : ''), PASSIVES[own].description, 0x6fe0c0);
    if (unit.alpha) passive('Alpha', '+1 HP, +1 damage on every move', 0xffc83d);
    if (def.armor) passive('Armor', '-1 damage from physical moves', 0xc3c8d2);
    if (def.barrier) passive('Barrier', '-1 damage from special moves', 0xb9a3ff);
    for (const id of unit.talents ?? []) passive(TALENTS[id].name, TALENTS[id].description, 0x9fd0ff);
    y += 2;
    // Only the moves it knows (locked ones stay hidden).
    for (const m of knownMoves(unit)) {
      const swatch = this.scene.add.graphics();
      swatch.fillStyle(TYPE_COLORS[m.type]).fillRect(6, y + 1, 3, 15);
      const name = this.scene.add.text(12, y, m.name, NAME);
      const type = this.scene.add
        .text(W - 6, y, `${m.type.toUpperCase()} ${CATEGORY_LABEL[m.category]}`, { ...SUB, color: hex(TYPE_COLORS[m.type]) })
        .setOrigin(1, 0);
      const sub = this.scene.add.text(12, y + 9, moveSummary(m), SUB);
      this.add([swatch, name, type, sub]);
      y += 20;
    }
    const h = y + 2;

    bg.fillStyle(0x0b0d12).fillRect(-1, -1, W + 2, h + 2);
    bg.fillStyle(0x46546e).fillRect(0, 0, W, h);
    bg.fillStyle(0x141a26).fillRect(1, 1, W - 2, h - 2);
    this.setPosition(this.right - W, this.bottom - h);
  }
}
