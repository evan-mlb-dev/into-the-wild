import Phaser from 'phaser';
import { ARCHETYPES, movesOf, speciesOf, type Unit } from '../engine';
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
  private shownHp = -1;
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
    if (unit?.id === this.shownId && unit?.hp === this.shownHp && note === this.shownNote) return;
    this.shownNote = note;
    this.shownId = unit?.id ?? null;
    this.shownHp = unit?.hp ?? -1;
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
    const archText = this.scene.add.text(6, y, `${arch.name.toUpperCase()} · ${arch.role}`, { ...SUB, color: '#d6dbe6', wordWrap: { width: W - 12 } });
    this.add(archText);
    y += archText.height + 2;
    if (unit.alpha) {
      this.add(this.scene.add.text(6, y, 'ALPHA · +1 HP, +1 damage on every move', { ...SUB, color: '#ffc83d' }));
      y += 10;
    }
    if (def.armor) {
      this.add(this.scene.add.text(6, y, 'ARMOR · -1 dmg from physical moves', { ...SUB, color: '#c3c8d2' }));
      y += 10;
    }
    if (def.barrier) {
      this.add(this.scene.add.text(6, y, 'BARRIER · -1 dmg from special moves', { ...SUB, color: '#b9a3ff' }));
      y += 10;
    }
    y += 2;
    for (const m of movesOf(unit.species)) {
      const swatch = this.scene.add.graphics();
      swatch.fillStyle(TYPE_COLORS[m.type]).fillRect(6, y + 1, 3, 15);
      this.add(swatch);
      this.add(this.scene.add.text(12, y, m.name, NAME));
      this.add(
        this.scene.add
          .text(W - 6, y, `${m.type.toUpperCase()} ${CATEGORY_LABEL[m.category]}`, { ...SUB, color: hex(TYPE_COLORS[m.type]) })
          .setOrigin(1, 0),
      );
      this.add(this.scene.add.text(12, y + 9, moveSummary(m), SUB));
      y += 20;
    }
    const h = y + 2;

    bg.fillStyle(0x0b0d12).fillRect(-1, -1, W + 2, h + 2);
    bg.fillStyle(0x46546e).fillRect(0, 0, W, h);
    bg.fillStyle(0x141a26).fillRect(1, 1, W - 2, h - 2);
    this.setPosition(this.right - W, this.bottom - h);
  }
}
