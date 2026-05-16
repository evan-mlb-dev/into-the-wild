import Phaser from 'phaser';
import type { Unit } from '../engine';
import { portraitKey } from '../render/pmdSprites';
import { displayName } from './format';
import { HealthBar } from './HealthBar';

/**
 * Left-side squad panel in the style of Into the Breach: one card per player unit
 * with its portrait, name, movement and health bar. Clicking a card selects the unit.
 */

const ROW_W = 116;
const ROW_H = 50;
const ROW_GAP = 4;
const PORTRAIT = 40;

const COLORS = {
  bg: 0x141a26,
  bgHover: 0x1d2536,
  border: 0x46546e,
  borderHover: 0x8fb4ff,
  borderSelected: 0xffe066,
  portraitOutline: 0x0b0d12,
  portraitFrame: 0x5d6b85,
};

const TEXT_STYLE = { fontFamily: 'monospace', fontSize: '8px', color: '#e6ebf2' };
const SUB_STYLE = { fontFamily: 'monospace', fontSize: '7px', color: '#8a95a8' };

interface Card {
  readonly frame: Phaser.GameObjects.Graphics;
  readonly portrait: Phaser.GameObjects.Image;
  readonly name: Phaser.GameObjects.Text;
  readonly status: Phaser.GameObjects.Text;
  readonly bar: HealthBar;
  readonly zone: Phaser.GameObjects.Zone;
  hovered: boolean;
  ko: boolean;
}


export class SquadPanel extends Phaser.GameObjects.Container {
  private readonly cards = new Map<string, Card>();
  private selectedId: string | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, units: readonly Unit[], onSelect: (id: string) => void) {
    super(scene, x, y);
    scene.add.existing(this);
    units.forEach((u, i) => this.addCard(u, i * (ROW_H + ROW_GAP), onSelect));
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    for (const [cid, card] of this.cards) this.drawFrame(cid, card);
  }

  /** Short status under the name, e.g. "MOVE 3" or "DONE". Ignored once KO. */
  setStatus(id: string, text: string): void {
    const card = this.cards.get(id);
    if (card && !card.ko) card.status.setText(text);
  }

  /** Previews HP after a planned move (lost segments blink); null clears it. */
  setPreview(id: string, hp: number | null): void {
    this.cards.get(id)?.bar.setPreview(hp);
  }

  setHp(id: string, hp: number): void {
    const card = this.cards.get(id);
    if (!card) return;
    card.bar.setHp(hp);
    if (hp <= 0 && !card.ko) {
      card.ko = true;
      card.portrait.setTint(0x50555f);
      card.name.setColor('#6c7484');
      card.status.setText('KO').setColor('#e0574a');
      this.drawFrame(id, card);
    }
  }

  private addCard(u: Unit, top: number, onSelect: (id: string) => void): void {
    const frame = this.scene.add.graphics();
    const portrait = this.scene.add.image(5, top + 5, portraitKey(u.species)).setOrigin(0);
    const name = this.scene.add.text(52, top + 6, displayName(u.species), TEXT_STYLE);
    const status = this.scene.add.text(52, top + 17, `MOVE ${u.movement}`, SUB_STYLE);
    const bar = new HealthBar(this.scene, u.hp, u.maxHp);
    bar.setPosition(52 + Math.floor(bar.barWidth / 2), top + ROW_H - 6);
    const zone = this.scene.add.zone(0, top, ROW_W, ROW_H).setOrigin(0).setInteractive({ useHandCursor: true });

    const card: Card = { frame, portrait, name, status, bar, zone, hovered: false, ko: false };
    this.cards.set(u.id, card);
    this.add([frame, portrait, name, status, bar, zone]);
    this.drawFrame(u.id, card);

    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      card.hovered = true;
      this.drawFrame(u.id, card);
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      card.hovered = false;
      this.drawFrame(u.id, card);
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      if (!card.ko) onSelect(u.id);
    });
  }

  private drawFrame(id: string, card: Card): void {
    const top = card.zone.y;
    const g = card.frame;
    const selected = id === this.selectedId;
    const active = card.hovered && !card.ko;
    const border = selected ? COLORS.borderSelected : active ? COLORS.borderHover : COLORS.border;

    g.clear();
    g.fillStyle(COLORS.portraitOutline).fillRect(-1, top - 1, ROW_W + 2, ROW_H + 2);
    g.fillStyle(border).fillRect(0, top, ROW_W, ROW_H);
    g.fillStyle(active ? COLORS.bgHover : COLORS.bg).fillRect(selected ? 2 : 1, top + (selected ? 2 : 1), ROW_W - (selected ? 4 : 2), ROW_H - (selected ? 4 : 2));
    // Portrait frame.
    g.fillStyle(COLORS.portraitOutline).fillRect(3, top + 3, PORTRAIT + 4, PORTRAIT + 4);
    g.fillStyle(COLORS.portraitFrame).fillRect(4, top + 4, PORTRAIT + 2, PORTRAIT + 2);
  }
}
