import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { levelProgress, speciesOf, type Unit } from '../engine';
import { portraitKey } from '../render/pmdSprites';
import { displayName, drawTypeBadge } from './format';
import { HealthBar } from './HealthBar';
import { textStyle } from './text';

/**
 * Left-side squad panel in the style of Into the Breach: one card per player unit
 * with an XP bar along its left edge, portrait, name, types and health bar.
 * Clicking a card selects the unit.
 */

const ROW_W = 116;
const ROW_H = 54;
const ROW_GAP = 4;
const PORTRAIT = 40;
/** Vertical XP bar hugging the card's left edge. */
const XP_X = 2;
const XP_W = 4;
/** Left of the portrait frame and of the text column. */
const PORTRAIT_X = XP_X + XP_W + 3;
const TEXT_X = PORTRAIT_X + PORTRAIT + 7;
const XP_COLORS = { fill: 0x3d8bff, light: 0x9fd0ff, empty: 0x1a2230, flash: 0xffffff };

const COLORS = {
  bg: 0x141a26,
  bgHover: 0x1d2536,
  border: 0x46546e,
  borderHover: 0x8fb4ff,
  borderSelected: 0xffe066,
  portraitOutline: 0x0b0d12,
  portraitFrame: 0x5d6b85,
};

const TEXT_STYLE = textStyle(9, '#e6ebf2', { fontStyle: 'bold' });
const SUB_STYLE = textStyle(7, '#9aa5b8');

interface Card {
  readonly frame: Phaser.GameObjects.Graphics;
  readonly portrait: Phaser.GameObjects.Image;
  readonly name: Phaser.GameObjects.Text;
  readonly status: Phaser.GameObjects.Text;
  readonly bar: HealthBar;
  readonly xpBar: Phaser.GameObjects.Graphics;
  /** Displayed XP progress (0-1), tweened toward the real value. */
  xpShown: { value: number };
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

  /** Animates the XP bar to the unit's new XP; a level-up fills the bar and flashes before resetting. */
  setXp(id: string, xp: number): void {
    const card = this.cards.get(id);
    if (!card) return;
    const target = levelProgress(xp);
    const redraw = () => this.drawXp(card);
    if (target >= card.xpShown.value) {
      this.scene.tweens.add({ targets: card.xpShown, value: target, duration: 500, ease: 'Quad.easeOut', onUpdate: redraw });
      return;
    }
    // XP only grows, so a lower progress means a level-up: fill up, flash, then grow from 0.
    this.scene.tweens.chain({
      targets: card.xpShown,
      tweens: [
        { value: 1, duration: 300, onUpdate: redraw },
        {
          value: 1,
          duration: 250,
          onStart: () => this.drawXp(card, true),
          onComplete: () => {
            card.xpShown.value = 0;
            redraw();
          },
        },
        { value: target, duration: 400, onUpdate: redraw },
      ],
    });
  }

  /** Short status under the name, e.g. "MOVED" or "DONE". Ignored once KO. */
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
    const portrait = this.scene.add.image(PORTRAIT_X + 2, top + 5, portraitKey(u.species)).setOrigin(0);
    const name = this.scene.add.text(TEXT_X, top + 6, displayName(u.species), TEXT_STYLE);
    const def = speciesOf(u.species);
    const bar = new HealthBar(this.scene, u.hp, u.maxHp, def);
    bar.setPosition(TEXT_X + Math.floor(bar.barWidth / 2), top + ROW_H - 5);
    const status = this.scene.add.text(TEXT_X, top + 29, '', SUB_STYLE);
    const xpBar = this.scene.add.graphics();
    const zone = this.scene.add.zone(0, top, ROW_W, ROW_H).setOrigin(0).setInteractive({ useHandCursor: true });

    const card: Card = {
      frame,
      portrait,
      name,
      status,
      bar,
      xpBar,
      xpShown: { value: levelProgress(u.xp ?? 0) },
      zone,
      hovered: false,
      ko: false,
    };
    this.cards.set(u.id, card);
    this.add([frame, xpBar, portrait, name, status, bar]);
    this.drawXp(card);
    let bx = TEXT_X;
    for (const t of def.types) bx += drawTypeBadge(this.scene, this, bx, top + 19, t);
    this.add(zone);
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
      audio.play(card.ko ? 'deny' : 'select');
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
    g.fillStyle(COLORS.portraitOutline).fillRect(PORTRAIT_X, top + 3, PORTRAIT + 4, PORTRAIT + 4);
    g.fillStyle(COLORS.portraitFrame).fillRect(PORTRAIT_X + 1, top + 4, PORTRAIT + 2, PORTRAIT + 2);
  }

  /** Vertical XP gauge filling from the bottom, with one notch per 2 XP. */
  private drawXp(card: Card, flash = false): void {
    const g = card.xpBar;
    // Same height as the portrait frame, alongside it.
    const top = card.zone.y + 3;
    const h = PORTRAIT + 4;
    const innerH = h - 2;
    const filled = Math.round(innerH * Phaser.Math.Clamp(card.xpShown.value, 0, 1));

    g.clear();
    g.fillStyle(COLORS.portraitOutline).fillRect(XP_X, top, XP_W, h);
    g.fillStyle(XP_COLORS.empty).fillRect(XP_X + 1, top + 1, XP_W - 2, innerH);
    if (filled > 0) {
      g.fillStyle(flash ? XP_COLORS.flash : XP_COLORS.fill).fillRect(XP_X + 1, top + 1 + innerH - filled, XP_W - 2, filled);
      g.fillStyle(flash ? XP_COLORS.flash : XP_COLORS.light).fillRect(XP_X + 1, top + 1 + innerH - filled, 1, filled);
    }
    // Quarter notches.
    g.fillStyle(COLORS.portraitOutline, 0.7);
    for (let i = 1; i < 4; i++) g.fillRect(XP_X + 1, top + 1 + Math.round((innerH * i) / 4), XP_W - 2, 1);
  }
}
