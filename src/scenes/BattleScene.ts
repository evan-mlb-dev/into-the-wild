import Phaser from 'phaser';
import {
  applyEffects,
  canAct,
  createDemoState,
  dealDamage,
  findPath,
  getUnit,
  isValidTarget,
  lineDirection,
  MOVES,
  moveUnit,
  movesOf,
  reachableTiles,
  resolveMove,
  samePos,
  startTurn,
  step,
  tileAt,
  unitAt,
  useMove,
  validTargets,
  type BattleEvent,
  type Direction,
  type Effect,
  type GameState,
  type MoveId,
  type Position,
  type Unit,
} from '../engine';
import { drawBoard } from '../render/board';
import {
  depthOf,
  diamond,
  directionBetween,
  pickTile,
  surfaceAt,
  TILE_H,
  TILE_W,
  type IsoOrigin,
  type ScreenPoint,
} from '../render/iso';
import { getManifest, playAnim, type PmdAnim } from '../render/pmdSprites';
import { Button } from '../ui/Button';
import { TYPE_COLORS } from '../ui/format';
import { HealthBar } from '../ui/HealthBar';
import { MovesPanel } from '../ui/MovesPanel';
import { SquadPanel } from '../ui/SquadPanel';

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

const ORIGIN: IsoOrigin = { x: GAME_WIDTH / 2, y: 48 };
const STEP_MS = 170;
/** Px of the sprite hidden under the water surface. */
const SUBMERGE = 6;
/** Depth of UI drawn above the board and units. */
const UI_DEPTH = 900;
/** Height above the ground where projectiles fly. */
const SHOT_HEIGHT = 12;

interface UnitView {
  readonly container: Phaser.GameObjects.Container;
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly bar: HealthBar;
  /** Bar position above the ground point (negative = up), from the sprite's head height. */
  readonly barOffset: number;
  readonly shadow: Phaser.GameObjects.Ellipse;
  readonly ripple: Phaser.GameObjects.Ellipse;
  readonly species: string;
  facing: Direction;
  inWater: boolean;
}

/** Renders the engine state on an isometric board. Reads engine state, never mutates it. */
export class BattleScene extends Phaser.Scene {
  private state!: GameState;
  private selectedId: string | null = null;
  /** Move being aimed by the selected unit. */
  private armedMove: MoveId | null = null;
  private hovered: Position | null = null;
  private busy = false;
  private overlay!: Phaser.GameObjects.Graphics;
  private arrows!: Phaser.GameObjects.Graphics;
  private squad!: SquadPanel;
  private movesPanel!: MovesPanel;
  private readonly views = new Map<string, UnitView>();

  constructor() {
    super('battle');
  }

  create(): void {
    this.state = createDemoState();
    drawBoard(this, this.state, ORIGIN);
    this.overlay = this.add.graphics().setDepth(1);
    this.arrows = this.add.graphics().setDepth(UI_DEPTH - 5);
    for (const u of this.state.units) this.spawnUnit(u);

    new Button(this, 8, 8, 116, 18, 'END TURN', () => this.endTurn()).setDepth(UI_DEPTH + 10);
    const players = this.state.units.filter((u) => u.side === 'player');
    this.squad = new SquadPanel(this, 8, 34, players, (id) => {
      if (!this.busy) this.select(id === this.selectedId ? null : id);
    }).setDepth(UI_DEPTH + 10);
    this.movesPanel = new MovesPanel(this, 8, 206, (id) => this.arm(id)).setDepth(UI_DEPTH + 10);

    this.add
      .text(8, GAME_HEIGHT - 12, 'Select a Pokémon · move, then pick a move (1-3) and a target · Esc/right-click: cancel · D: debug damage', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#8a95a8',
      })
      .setDepth(UI_DEPTH);

    this.input.mouse?.disableContextMenu();
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      this.hovered = pickTile(this.state, ORIGIN, p) ?? null;
      this.drawOverlay();
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (p.rightButtonDown()) return this.cancel();
      if (over.length > 0) return; // Click handled by the HUD.
      const pos = pickTile(this.state, ORIGIN, p);
      if (pos) this.onTileClicked(pos);
    });
    const kb = this.input.keyboard;
    kb?.on('keydown-ONE', () => this.movesPanel.pick(0));
    kb?.on('keydown-TWO', () => this.movesPanel.pick(1));
    kb?.on('keydown-THREE', () => this.movesPanel.pick(2));
    kb?.on('keydown-ESC', () => this.cancel());
    kb?.on('keydown-D', () => this.damageHovered());
  }

  override update(): void {
    for (const view of this.views.values()) {
      view.bar.follow(view.container.x, view.container.y + view.barOffset);
    }
  }

  // ---------------------------------------------------------------- units

  private spawnUnit(u: Unit): void {
    const p = surfaceAt(this.state, ORIGIN, u.pos);
    const ring = this.add
      .ellipse(0, 0, TILE_W * 0.55, TILE_H * 0.5)
      .setStrokeStyle(1.5, u.side === 'player' ? 0x6fb7ff : 0xff6a5c, 0.9);
    const shadow = this.add.ellipse(0, 0, TILE_W * 0.38, TILE_H * 0.3, 0x000000, 0.35);
    const ripple = this.add.ellipse(0, -SUBMERGE + 1, TILE_W * 0.42, TILE_H * 0.32).setStrokeStyle(1, 0xd6ecfa, 0.8);
    const sprite = this.add.sprite(0, 0, '__DEFAULT');
    const container = this.add.container(p.x, p.y, [shadow, ring, sprite, ripple]).setDepth(depthOf(u.pos, 5));
    const bar = new HealthBar(this, u.hp, u.maxHp).setDepth(UI_DEPTH);
    const anims = getManifest(this, u.species).anims;
    const head = Math.min(anims.Idle?.headY ?? -24, anims.Walk?.headY ?? -24);
    this.tweens.add({ targets: ripple, scaleX: 1.15, scaleY: 1.15, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });

    const view: UnitView = {
      container,
      sprite,
      bar,
      barOffset: head - 3,
      shadow,
      ripple,
      species: u.species,
      facing: u.side === 'player' ? 'up' : 'down',
      inWater: false,
    };
    this.views.set(u.id, view);
    this.setInWater(view, this.isWater(u.pos));
    this.animate(view, 'Idle');
    // Desync idle loops so the team doesn't breathe in unison.
    sprite.anims.setProgress(Math.random());
    bar.follow(p.x, p.y + head - 3);
  }

  private isWater(pos: Position): boolean {
    return tileAt(this.state, pos)?.terrain === 'water';
  }

  private animate(view: UnitView, anim: PmdAnim): PmdAnim {
    return playAnim(view.sprite, view.species, anim, view.facing, view.inWater ? SUBMERGE : 0);
  }

  /** Plays a one-shot animation, then goes back to Idle. */
  private animateOnce(view: UnitView, anim: PmdAnim): void {
    if (this.animate(view, anim) === 'Idle') return;
    view.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.animate(view, 'Idle'));
  }

  /** Swaps the ground shadow for a ripple and hides the feet under the surface. */
  private setInWater(view: UnitView, inWater: boolean): void {
    view.inWater = inWater;
    view.shadow.setVisible(!inWater);
    view.ripple.setVisible(inWater);
    const anim = view.sprite.anims.currentAnim;
    if (anim) this.animate(view, anim.key.split(':')[2] as PmdAnim);
  }

  /** Dims units that are done for the turn and refreshes their squad status. */
  private refreshUnitStates(): void {
    for (const u of this.state.units) {
      if (u.hp <= 0) continue;
      this.views.get(u.id)?.sprite.setTint(u.acted ? 0x8c8c8c : 0xffffff);
      if (u.side === 'player') this.squad.setStatus(u.id, u.acted ? 'DONE' : u.moved ? 'MOVED' : `MOVE ${u.movement}`);
    }
  }

  // ---------------------------------------------------------------- selection & input

  private select(id: string | null): void {
    this.selectedId = id;
    this.armedMove = null;
    this.squad.setSelected(id);
    const unit = id ? getUnit(this.state, id) : null;
    this.movesPanel.show(unit?.species ?? null, unit ? movesOf(unit.species) : [], unit ? canAct(this.state, unit.id) : false);
    this.drawOverlay();
  }

  private arm(id: MoveId): void {
    if (this.busy || !this.selectedId || !canAct(this.state, this.selectedId)) return;
    this.armedMove = this.armedMove === id ? null : id;
    this.movesPanel.setArmed(this.armedMove);
    this.drawOverlay();
  }

  private cancel(): void {
    if (this.busy) return;
    if (this.armedMove) {
      this.armedMove = null;
      this.movesPanel.setArmed(null);
      this.drawOverlay();
    } else {
      this.select(null);
    }
  }

  private onTileClicked(pos: Position): void {
    if (this.busy) return;
    if (this.selectedId && this.armedMove) {
      if (isValidTarget(this.state, this.selectedId, this.armedMove, pos)) {
        void this.runMove(this.selectedId, this.armedMove, pos);
      } else {
        this.cancel();
      }
      return;
    }
    const clicked = unitAt(this.state, pos);
    if (clicked?.side === 'player') {
      this.select(clicked.id === this.selectedId ? null : clicked.id);
    } else if (this.selectedId) {
      const path = findPath(this.state, this.selectedId, pos);
      if (path) this.walk(this.selectedId, path);
      else this.select(null);
    }
  }

  private endTurn(): void {
    if (this.busy) return;
    this.state = startTurn(this.state, 'player');
    this.refreshUnitStates();
    this.select(null);
  }

  // ---------------------------------------------------------------- movement

  private walk(unitId: string, path: Position[]): void {
    const view = this.views.get(unitId);
    const unit = getUnit(this.state, unitId);
    if (!view) return;
    this.state = moveUnit(this.state, unitId, path[path.length - 1]!);
    this.busy = true;
    this.drawOverlay();

    let prev = unit.pos;
    const tweens = path.map((to) => {
      const from = prev;
      prev = to;
      const target = surfaceAt(this.state, ORIGIN, to);
      const intoWater = this.isWater(to);
      return {
        x: target.x,
        y: target.y,
        duration: STEP_MS,
        onStart: () => {
          view.facing = directionBetween(from, to);
          // Climbing out: show the feet as soon as the step starts.
          if (!intoWater) view.inWater = false;
          this.setInWater(view, view.inWater);
          this.animate(view, 'Walk');
          // Depth of the front-most of the two tiles while crossing between them.
          view.container.setDepth(Math.max(depthOf(from, 5), depthOf(to, 5)));
        },
        // Wading in: sink once the step lands in the water.
        onComplete: () => {
          if (intoWater) this.setInWater(view, true);
        },
      };
    });

    this.tweens.chain({
      targets: view.container,
      tweens,
      onComplete: () => {
        view.container.setDepth(depthOf(prev, 5));
        this.animate(view, 'Idle');
        this.busy = false;
        this.refreshUnitStates();
        // Stay selected so the player can attack right after moving.
        this.select(unitId);
      },
    });
  }

  // ---------------------------------------------------------------- attacks

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => this.tweens.add({ ...config, onComplete: () => resolve() }));
  }

  private async runMove(unitId: string, moveId: MoveId, target: Position): Promise<void> {
    const move = MOVES[moveId];
    const user = getUnit(this.state, unitId);
    const view = this.views.get(unitId);
    if (!view) return;
    const result = useMove(this.state, unitId, moveId, target);
    this.busy = true;
    this.clearPreview();
    this.armedMove = null;
    this.movesPanel.setArmed(null);
    this.drawOverlay();

    view.facing = lineDirection(user.pos, target) ?? view.facing;
    this.animateOnce(view, 'Attack');
    await this.wait(220);

    // Visual for ranged moves: a type-colored shot to the tile that gets hit.
    const hitTile = result.effects[0]?.at ?? target;
    if (move.pattern === 'projectile' || move.pattern === 'pull') {
      await this.shoot(user.pos, hitTile, TYPE_COLORS[move.type], false);
    } else if (move.pattern === 'artillery') {
      await this.shoot(user.pos, target, TYPE_COLORS[move.type], true);
    }

    this.state = result.state;
    for (const event of result.events) await this.playEvent(event);

    for (const u of this.state.units) {
      const v = this.views.get(u.id);
      if (u.hp <= 0 && v) this.knockOut(u.id, v);
    }
    await this.wait(150);
    this.busy = false;
    this.refreshUnitStates();
    this.select(null);
  }

  private async shoot(from: Position, to: Position, color: number, arc: boolean): Promise<void> {
    const a = surfaceAt(this.state, ORIGIN, from);
    const b = surfaceAt(this.state, ORIGIN, to);
    const dist = Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
    const ball = this.add.circle(a.x, a.y - SHOT_HEIGHT, 3, color).setStrokeStyle(1, 0xffffff).setDepth(UI_DEPTH - 1);
    const t = { v: 0 };
    await this.tween({
      targets: t,
      v: 1,
      duration: arc ? 380 : 50 * dist + 60,
      ease: arc ? 'Sine.easeInOut' : 'Linear',
      onUpdate: () => {
        const lift = arc ? Math.sin(t.v * Math.PI) * 40 : 0;
        ball.setPosition(a.x + (b.x - a.x) * t.v, a.y + (b.y - a.y) * t.v - SHOT_HEIGHT - lift);
      },
    });
    ball.destroy();
    const burst = this.add.circle(b.x, b.y - SHOT_HEIGHT / 2, 4, color, 0.8).setDepth(UI_DEPTH - 1);
    void this.tween({ targets: burst, scale: 3, alpha: 0, duration: 220 }).then(() => burst.destroy());
  }

  private hurt(unitId: string, hp: number, amount: number): void {
    const view = this.views.get(unitId);
    if (!view) return;
    view.bar.setHp(hp);
    this.squad.setHp(unitId, hp);
    this.animateOnce(view, 'Hurt');
    const label = this.add
      .text(view.container.x, view.container.y + view.barOffset - 6, `-${amount}`, {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#ff6a5c',
        stroke: '#0b0d12',
        strokeThickness: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH + 1);
    void this.tween({ targets: label, y: label.y - 12, alpha: 0, delay: 250, duration: 450 }).then(() => label.destroy());
  }

  private async playEvent(e: BattleEvent): Promise<void> {
    const view = this.views.get(e.unitId);
    if (!view) return;
    switch (e.kind) {
      case 'damage':
        this.hurt(e.unitId, e.hp, e.amount);
        await this.wait(260);
        return;
      case 'push': {
        const to = surfaceAt(this.state, ORIGIN, e.to);
        view.container.setDepth(Math.max(depthOf(e.from, 5), depthOf(e.to, 5)));
        if (!this.isWater(e.to)) this.setInWater(view, false);
        await this.tween({ targets: view.container, x: to.x, y: to.y, duration: 140, ease: 'Quad.easeOut' });
        view.container.setDepth(depthOf(e.to, 5));
        this.setInWater(view, this.isWater(e.to));
        return;
      }
      case 'bump': {
        // Lurch toward the obstacle and back, then both sides take the bump damage.
        const here = surfaceAt(this.state, ORIGIN, e.at);
        const there = surfaceAt(this.state, ORIGIN, step(e.at, e.dir));
        await this.tween({
          targets: view.container,
          x: here.x + (there.x - here.x) * 0.3,
          y: here.y + (there.y - here.y) * 0.3,
          duration: 80,
          yoyo: true,
        });
        this.cameras.main.shake(120, 0.004);
        this.hurt(e.unitId, e.hp, 1);
        if (e.other) this.hurt(e.other.unitId, e.other.hp, 1);
        await this.wait(260);
        return;
      }
    }
  }

  private knockOut(unitId: string, view: UnitView): void {
    if (this.selectedId === unitId) this.select(null);
    this.views.delete(unitId);
    const fall = this.animate(view, 'Faint') === 'Idle' ? this.animate(view, 'Hurt') : 'Faint';
    view.sprite.anims.stopAfterRepeat(0);
    this.tweens.add({
      targets: [view.container, view.bar],
      alpha: 0,
      delay: fall === 'Faint' ? 500 : 300,
      duration: 400,
      onComplete: () => {
        view.container.destroy();
        view.bar.destroy();
      },
    });
  }

  /** Debug: deals 1 damage to the unit under the cursor. */
  private damageHovered(): void {
    const target = this.hovered && unitAt(this.state, this.hovered);
    const view = target && this.views.get(target.id);
    if (!target || !view || this.busy) return;
    this.state = dealDamage(this.state, target.id, 1);
    const hp = getUnit(this.state, target.id).hp;
    this.hurt(target.id, hp, 1);
    if (hp <= 0) this.knockOut(target.id, view);
    this.drawOverlay();
  }

  // ---------------------------------------------------------------- overlay & preview

  /** Sets (or clears, with an empty map) the blinking HP preview on every bar. */
  private applyHpPreview(hpAfter: ReadonlyMap<string, number>): void {
    for (const [id, view] of this.views) {
      const hp = hpAfter.get(id) ?? null;
      view.bar.setPreview(hp);
      this.squad.setPreview(id, hp);
    }
  }

  private clearPreview(): void {
    this.arrows.clear();
    this.applyHpPreview(new Map());
  }

  /** Shows what the armed move would do on the hovered tile: hit tiles and push arrows. Returns HP after. */
  private drawPreview(effects: Effect[]): Map<string, number> {
    const { state: after, events } = applyEffects(this.state, effects);
    for (const e of effects) {
      if (e.kind === 'damage') this.fillTile(this.overlay, e.at, 0xff5a4a, 0.4);
      else this.strokeTile(this.overlay, e.at, 0xffa040, 0.9);
    }
    for (const e of events) {
      if (e.kind === 'push') this.drawArrow(e.from, e.to, 0xffffff, false);
      if (e.kind === 'bump') this.drawArrow(e.at, step(e.at, e.dir), 0xff5a4a, true);
    }
    return new Map(after.units.map((u) => [u.id, u.hp]));
  }

  private drawArrow(from: Position, to: Position, color: number, blocked: boolean): void {
    const g = this.arrows;
    const a = surfaceAt(this.state, ORIGIN, from);
    const flatTo = surfaceAt(this.state, ORIGIN, to);
    const b: ScreenPoint = blocked ? { x: a.x + (flatTo.x - a.x) * 0.55, y: a.y + (flatTo.y - a.y) * 0.55 } : flatTo;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const head = (len: number, spread: number) => ({ x: b.x - Math.cos(angle + spread) * len, y: b.y - Math.sin(angle + spread) * len });
    const tri = [b, head(6, 0.6), head(6, -0.6)].map((p) => new Phaser.Math.Vector2(p.x, p.y));

    g.lineStyle(4, 0x0b0d12).lineBetween(a.x, a.y, b.x, b.y);
    g.fillStyle(0x0b0d12).fillTriangle(tri[0]!.x, tri[0]!.y + 1, tri[1]!.x, tri[1]!.y + 1, tri[2]!.x, tri[2]!.y + 1);
    g.lineStyle(2, color).lineBetween(a.x, a.y, b.x - Math.cos(angle) * 3, b.y - Math.sin(angle) * 3);
    g.fillStyle(color).fillPoints(tri, true);
    if (blocked) {
      g.lineStyle(2, 0xff5a4a).lineBetween(b.x - 3, b.y - 3, b.x + 3, b.y + 3).lineBetween(b.x - 3, b.y + 3, b.x + 3, b.y - 3);
    }
  }

  private fillTile(g: Phaser.GameObjects.Graphics, pos: Position, color: number, alpha: number): void {
    g.fillStyle(color, alpha).fillPoints(this.diamondPoints(pos), true);
  }

  private strokeTile(g: Phaser.GameObjects.Graphics, pos: Position, color: number, alpha = 1): void {
    g.lineStyle(1, color, alpha).strokePoints(this.diamondPoints(pos), true);
  }

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    this.arrows.clear();
    let hpAfter = new Map<string, number>();
    if (this.busy) return this.applyHpPreview(hpAfter);

    if (this.selectedId && this.armedMove) {
      const targets = validTargets(this.state, this.selectedId, this.armedMove);
      for (const p of targets) {
        this.fillTile(g, p, 0xffa040, 0.18);
        this.strokeTile(g, p, 0xffc070, 0.5);
      }
      if (this.hovered && targets.some((p) => samePos(p, this.hovered!))) {
        hpAfter = this.drawPreview(resolveMove(this.state, this.selectedId, this.armedMove, this.hovered));
      }
      this.strokeTile(g, getUnit(this.state, this.selectedId).pos, 0xffe066);
    } else if (this.selectedId) {
      for (const p of reachableTiles(this.state, this.selectedId)) {
        this.fillTile(g, p, 0x9fd4ff, 0.28);
        this.strokeTile(g, p, 0xcfe9ff, 0.6);
      }
      const path = this.hovered && findPath(this.state, this.selectedId, this.hovered);
      for (const p of path ?? []) this.fillTile(g, p, 0xffffff, 0.25);
      this.strokeTile(g, getUnit(this.state, this.selectedId).pos, 0xffe066);
    }
    if (this.hovered) this.strokeTile(g, this.hovered, 0xffffff, 0.9);
    // Only changed previews restart their blink, so moving the mouse doesn't reset it.
    this.applyHpPreview(hpAfter);
  }

  private diamondPoints(pos: Position): Phaser.Math.Vector2[] {
    return diamond(surfaceAt(this.state, ORIGIN, pos)).map((p) => new Phaser.Math.Vector2(p.x, p.y));
  }
}
