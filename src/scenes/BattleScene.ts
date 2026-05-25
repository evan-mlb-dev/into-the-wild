import Phaser from 'phaser';
import {
  applyEffects,
  intentEffects,
  intentTarget,
  planTurn,
  resolveIntent,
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
  speciesOf,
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
  type Intent,
  type MoveId,
  type Position,
  type Unit,
} from '../engine';
import { drawBoard } from '../render/board';
import {
  depthOf,
  directionBetween,
  pickTile,
  surfaceAt,
  TILE_H,
  TILE_W,
  type IsoOrigin,
  visibleSurface,
  type ScreenPoint,
} from '../render/iso';
import { getManifest, playAnim, type PmdAnim } from '../render/pmdSprites';
import { Button } from '../ui/Button';
import { TYPE_COLORS } from '../ui/format';
import { HealthBar } from '../ui/HealthBar';
import { MovesPanel } from '../ui/MovesPanel';
import { SquadPanel } from '../ui/SquadPanel';
import { textStyle } from '../ui/text';
import { UnitInfo } from '../ui/UnitInfo';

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
  private unitInfo!: UnitInfo;
  /** "-2 SUPER"-style labels shown while aiming. */
  private previewLabels: Phaser.GameObjects.Text[] = [];
  private readonly views = new Map<string, UnitView>();
  /** Enemy telegraphs: danger tiles, push arrows and attack order. */
  private intentsG!: Phaser.GameObjects.Graphics;
  private intentLabels: Phaser.GameObjects.GameObject[] = [];
  /** Set once the battle is won or lost. */
  private over = false;

  constructor() {
    super('battle');
  }

  create(): void {
    this.state = createDemoState();
    // Scene restarts reuse this instance: reset per-battle fields.
    this.views.clear();
    this.selectedId = null;
    this.armedMove = null;
    this.hovered = null;
    this.busy = false;
    this.over = false;
    this.previewLabels = [];
    this.intentLabels = [];
    drawBoard(this, this.state, ORIGIN, GAME_WIDTH, GAME_HEIGHT);
    this.overlay = this.add.graphics().setDepth(1);
    this.arrows = this.add.graphics().setDepth(UI_DEPTH - 5);
    this.intentsG = this.add.graphics().setDepth(2);
    for (const u of this.state.units) this.spawnUnit(u);

    new Button(this, 8, 8, 116, 18, 'END TURN', () => this.endTurn()).setDepth(UI_DEPTH + 10);
    const players = this.state.units.filter((u) => u.side === 'player');
    this.squad = new SquadPanel(this, 8, 34, players, (id) => {
      if (!this.busy) this.select(id === this.selectedId ? null : id);
    }).setDepth(UI_DEPTH + 10);
    this.movesPanel = new MovesPanel(this, 8, 218, (id) => this.arm(id)).setDepth(UI_DEPTH + 10);
    this.unitInfo = new UnitInfo(this, GAME_WIDTH - 8, GAME_HEIGHT - 18).setDepth(UI_DEPTH + 10);

    this.add
      .text(
        8,
        GAME_HEIGHT - 12,
        'Select a Pokémon · move, then pick a move (1-3) and a target · Esc/right-click: cancel · hover an enemy to see its attack · D: debug damage',
        textStyle(7, '#8a95a8'),
      )
      .setDepth(UI_DEPTH);

    // The canvas matches the window; the camera zooms the 640x360 scene to fill it, so text
    // (rasterized at high resolution) stays sharp instead of being upscaled as pixels.
    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.fitCamera());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE));

    this.input.mouse?.disableContextMenu();
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      this.hovered = pickTile(this.state, ORIGIN, { x: p.worldX, y: p.worldY }) ?? null;
      this.drawOverlay();
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (p.rightButtonDown()) return this.cancel();
      if (over.length > 0) return; // Click handled by the HUD.
      const pos = pickTile(this.state, ORIGIN, { x: p.worldX, y: p.worldY });
      if (pos) this.onTileClicked(pos);
    });
    const kb = this.input.keyboard;
    kb?.on('keydown-ONE', () => this.movesPanel.pick(0));
    kb?.on('keydown-TWO', () => this.movesPanel.pick(1));
    kb?.on('keydown-THREE', () => this.movesPanel.pick(2));
    kb?.on('keydown-ESC', () => this.cancel());
    kb?.on('keydown-D', () => this.damageHovered());
    kb?.on('keydown-R', () => this.over && this.scene.restart());

    // The wild Pokémon make the first move: they close in and telegraph their attacks.
    void this.enemyPhase(true);
  }

  private fitCamera(): void {
    const { width, height } = this.scale.gameSize;
    const cam = this.cameras.main;
    cam.setZoom(Math.min(width / GAME_WIDTH, height / GAME_HEIGHT));
    cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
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
    const bar = new HealthBar(this, u.hp, u.maxHp, speciesOf(u.species)).setDepth(UI_DEPTH);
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
      if (u.side === 'player') this.squad.setStatus(u.id, u.acted ? 'DONE' : u.moved ? 'MOVED' : '');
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
    if (this.busy || this.over) return;
    void this.enemyPhase(false);
  }

  /**
   * Enemy phase, as in Into the Breach: telegraphed attacks resolve in order, then the
   * survivors move and telegraph their next attacks, then the player's turn starts.
   */
  private async enemyPhase(initial: boolean): Promise<void> {
    this.busy = true;
    this.select(null);
    await this.banner('ENEMY TURN', '#ff6a5c');

    if (!initial) {
      for (const intent of this.state.intents ?? []) await this.runIntent(intent);
      this.state = { ...this.state, intents: [] };
      if (this.checkEnd()) return;
    }

    const before = this.state;
    const { state: planned, plans } = planTurn(before, 'wild');
    for (const plan of plans) {
      const view = this.views.get(plan.unitId);
      if (view && plan.path.length > 0) {
        await this.animateWalk(view, getUnit(before, plan.unitId).pos, plan.path);
        this.animate(view, 'Idle');
      }
      const target = plan.intent && intentTarget(planned, plan.intent);
      if (view && target) {
        // Turn to face the telegraphed target.
        view.facing = lineDirection(getUnit(planned, plan.unitId).pos, target) ?? view.facing;
        this.animate(view, 'Idle');
      }
    }
    this.state = startTurn(planned, 'player');
    this.refreshUnitStates();
    this.busy = false;
    this.drawOverlay();
    await this.banner('YOUR TURN', '#6fb7ff');
  }

  /** Resolves one telegraphed enemy attack with its animation. */
  private async runIntent(intent: Intent): Promise<void> {
    const result = resolveIntent(this.state, intent);
    if (!result) return;
    const user = getUnit(this.state, intent.unitId);
    await this.playAttack(intent.unitId, intent.moveId as MoveId, user.pos, result.target, result);
  }

  /** Victory when every wild Pokémon is down, defeat when the whole squad is. Returns true if over. */
  private checkEnd(): boolean {
    const alive = (side: 'player' | 'wild') => this.state.units.some((u) => u.side === side && u.hp > 0);
    const result = !alive('player') ? 'DEFEAT' : !alive('wild') ? 'VICTORY' : null;
    if (!result) return false;
    this.over = true;
    this.busy = true;
    this.select(null);
    this.drawOverlay();
    const color = result === 'VICTORY' ? '#ffe066' : '#ff6a5c';
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 10, result, textStyle(28, color, { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 5 }))
      .setOrigin(0.5)
      .setDepth(UI_DEPTH + 50);
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 16, 'Press R to restart', textStyle(9, '#e6ebf2', { stroke: '#0b0d12', strokeThickness: 3 }))
      .setOrigin(0.5)
      .setDepth(UI_DEPTH + 50);
    return true;
  }

  /** Big centered phase label that fades in and out. */
  private async banner(text: string, color: string): Promise<void> {
    const label = this.add
      .text(GAME_WIDTH / 2, 34, text, textStyle(16, color, { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 4 }))
      .setOrigin(0.5)
      .setDepth(UI_DEPTH + 40)
      .setAlpha(0);
    await this.tween({ targets: label, alpha: 1, duration: 200 });
    await this.wait(450);
    await this.tween({ targets: label, alpha: 0, duration: 250 });
    label.destroy();
  }

  // ---------------------------------------------------------------- movement

  private walk(unitId: string, path: Position[]): void {
    const view = this.views.get(unitId);
    const from = getUnit(this.state, unitId).pos;
    if (!view) return;
    this.state = moveUnit(this.state, unitId, path[path.length - 1]!);
    this.busy = true;
    this.drawOverlay();
    void this.animateWalk(view, from, path).then(() => {
      this.animate(view, 'Idle');
      this.busy = false;
      this.refreshUnitStates();
      // Stay selected so the player can attack right after moving.
      this.select(unitId);
    });
  }

  /** Walks a unit view tile by tile along `path` (start tile excluded). */
  private async animateWalk(view: UnitView, start: Position, path: readonly Position[]): Promise<void> {
    let prev = start;
    for (const to of path) {
      const from = prev;
      prev = to;
      const target = surfaceAt(this.state, ORIGIN, to);
      const intoWater = this.isWater(to);
      view.facing = directionBetween(from, to);
      // Climbing out: show the feet as soon as the step starts.
      if (!intoWater) this.setInWater(view, false);
      this.animate(view, 'Walk');
      // Depth of the front-most of the two tiles while crossing between them.
      view.container.setDepth(Math.max(depthOf(from, 5), depthOf(to, 5)));
      await this.tween({ targets: view.container, x: target.x, y: target.y, duration: STEP_MS });
      // Wading in: sink once the step lands in the water.
      if (intoWater) this.setInWater(view, true);
    }
    view.container.setDepth(depthOf(prev, 5));
  }

  // ---------------------------------------------------------------- attacks

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => this.tweens.add({ ...config, onComplete: () => resolve() }));
  }

  private async runMove(unitId: string, moveId: MoveId, target: Position): Promise<void> {
    const user = getUnit(this.state, unitId);
    const result = useMove(this.state, unitId, moveId, target);
    this.busy = true;
    this.armedMove = null;
    this.movesPanel.setArmed(null);
    this.drawOverlay();

    await this.playAttack(unitId, moveId, user.pos, target, result);
    this.squad.setXp(unitId, getUnit(this.state, unitId).xp ?? 0);
    if (this.checkEnd()) return;
    this.busy = false;
    this.refreshUnitStates();
    this.select(null);
  }

  /** Animates a resolved attack (player move or enemy intent) and commits its resulting state. */
  private async playAttack(
    unitId: string,
    moveId: MoveId,
    from: Position,
    target: Position,
    result: { state: GameState; events: BattleEvent[]; effects: Effect[] },
  ): Promise<void> {
    const move = MOVES[moveId];
    const view = this.views.get(unitId);
    if (!view) return;
    this.clearPreview();
    view.facing = lineDirection(from, target) ?? view.facing;
    this.animateOnce(view, 'Attack');
    await this.wait(220);

    // Visual for ranged moves: a type-colored shot to the tile that gets hit.
    const hitTile = result.effects[0]?.at ?? target;
    if (move.pattern === 'projectile' || move.pattern === 'pull') {
      await this.shoot(from, hitTile, TYPE_COLORS[move.type], false);
    } else if (move.pattern === 'artillery') {
      await this.shoot(from, target, TYPE_COLORS[move.type], true);
    }

    this.state = result.state;
    for (const event of result.events) await this.playEvent(event);
    for (const u of this.state.units) {
      const v = this.views.get(u.id);
      if (u.hp <= 0 && v) this.knockOut(u.id, v);
    }
    await this.wait(200);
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

  /** Effectiveness and defense tags for a damage event, e.g. ["SUPER", "BARRIER"]. */
  private damageTags(e: Extract<BattleEvent, { kind: 'damage' }>): string[] {
    const tags: string[] = [];
    if (e.effectiveness === 'super') tags.push('SUPER');
    if (e.effectiveness === 'resisted') tags.push('RESIST');
    if (e.effectiveness === 'immune') tags.push('IMMUNE');
    if (e.reducedBy) tags.push(e.reducedBy.toUpperCase());
    return tags;
  }

  /** Floating "-N" with optional tags above a unit. */
  private damageLabel(x: number, y: number, amount: number, tags: readonly string[]): Phaser.GameObjects.Text {
    const color = tags.includes('SUPER') ? '#ffb347' : amount === 0 ? '#c8cdd8' : '#ff6a5c';
    const text = tags.includes('IMMUNE') ? 'IMMUNE' : [`-${amount}`, tags.join(' ')].filter(Boolean).join('\n');
    return this.add
      .text(x, y, text, textStyle(9, color, { fontStyle: 'bold', align: 'center', stroke: '#0b0d12', strokeThickness: 2 }))
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH + 1);
  }

  private hurt(unitId: string, hp: number, amount: number, tags: readonly string[] = []): void {
    const view = this.views.get(unitId);
    if (!view) return;
    view.bar.setHp(hp);
    this.squad.setHp(unitId, hp);
    if (amount > 0) this.animateOnce(view, 'Hurt');
    const label = this.damageLabel(view.container.x, view.container.y + view.barOffset - 12, amount, tags);
    void this.tween({ targets: label, y: label.y - 12, alpha: 0, delay: 250, duration: 450 }).then(() => label.destroy());
  }

  private async playEvent(e: BattleEvent): Promise<void> {
    const view = this.views.get(e.unitId);
    if (!view) return;
    switch (e.kind) {
      case 'damage':
        this.hurt(e.unitId, e.hp, e.amount, this.damageTags(e));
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
    // One label per damaged unit: total HP lost plus the tags of its damage events.
    const tagsByUnit = new Map<string, Set<string>>();
    for (const e of events) {
      if (e.kind === 'damage') {
        const set = tagsByUnit.get(e.unitId) ?? new Set<string>();
        for (const t of this.damageTags(e)) set.add(t);
        tagsByUnit.set(e.unitId, set);
      }
      if (e.kind === 'bump') {
        tagsByUnit.set(e.unitId, tagsByUnit.get(e.unitId) ?? new Set());
        if (e.other) tagsByUnit.set(e.other.unitId, tagsByUnit.get(e.other.unitId) ?? new Set());
      }
    }
    for (const [id, tags] of tagsByUnit) {
      const view = this.views.get(id);
      if (!view) continue;
      const lost = getUnit(this.state, id).hp - getUnit(after, id).hp;
      this.previewLabels.push(this.damageLabel(view.container.x, view.container.y + view.barOffset - 12, lost, [...tags]));
    }
    for (const e of events) {
      if (e.kind === 'push') this.drawArrow(e.from, e.to, 0xffffff, false);
      if (e.kind === 'bump') this.drawArrow(e.at, step(e.at, e.dir), 0xff5a4a, true);
    }
    return new Map(after.units.map((u) => [u.id, u.hp]));
  }

  private drawArrow(from: Position, to: Position, color: number, blocked: boolean, g = this.arrows): void {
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

  /** Red striped tile marking where a telegraphed attack will deal damage. */
  private dangerTile(g: Phaser.GameObjects.Graphics, pos: Position): void {
    const pts = visibleSurface(this.state, ORIGIN, pos);
    g.fillStyle(0xff3b30, 0.28).fillPoints(pts.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
    if (pts.length === 4) {
      const [t, r, b, l] = pts as [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
      const lerp = (a: ScreenPoint, c: ScreenPoint, k: number) => ({ x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k });
      g.lineStyle(2, 0xff3b30, 0.45);
      for (const k of [0.2, 0.4, 0.6, 0.8]) {
        const a = lerp(t, l, k);
        const c = lerp(r, b, k);
        g.lineBetween(a.x, a.y, c.x, c.y);
      }
    }
    g.lineStyle(1, 0xff6a5c, 0.9).strokePoints(pts.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
  }

  /** Draws every telegraphed enemy attack as it would land right now (it follows pushed enemies). */
  private drawIntents(): void {
    const g = this.intentsG;
    g.clear();
    for (const l of this.intentLabels) l.destroy();
    this.intentLabels = [];
    if (this.busy) return;

    (this.state.intents ?? []).forEach((intent, i) => {
      const target = intentTarget(this.state, intent);
      if (!target) return;
      const effects = intentEffects(this.state, intent);
      const user = getUnit(this.state, intent.unitId);
      const move = MOVES[intent.moveId as MoveId];

      for (const e of effects) if (e.kind === 'damage') this.dangerTile(g, e.at);
      if (move.pattern !== 'melee' && move.pattern !== 'around') {
        // Aim line from the attacker to where the shot lands.
        const a = surfaceAt(this.state, ORIGIN, user.pos);
        const b = surfaceAt(this.state, ORIGIN, effects[0]?.at ?? target);
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        g.lineStyle(1, 0xff6a5c, 0.9);
        for (let d = 6; d < len - 4; d += 6) {
          const k1 = d / len;
          const k2 = Math.min(1, (d + 3) / len);
          g.lineBetween(a.x + (b.x - a.x) * k1, a.y + (b.y - a.y) * k1, a.x + (b.x - a.x) * k2, a.y + (b.y - a.y) * k2);
        }
      }
      for (const e of applyEffects(this.state, effects).events) {
        if (e.kind === 'push') this.drawArrow(e.from, e.to, 0xffc2bb, false, g);
        if (e.kind === 'bump') this.drawArrow(e.at, step(e.at, e.dir), 0xff5a4a, true, g);
      }

      // Attack order badge next to the attacker.
      const p = surfaceAt(this.state, ORIGIN, user.pos);
      const badge = this.add.circle(p.x - 15, p.y - 2, 5, 0xc0392b).setStrokeStyle(1, 0x0b0d12).setDepth(UI_DEPTH - 2);
      const num = this.add
        .text(p.x - 15, p.y - 2, `${i + 1}`, textStyle(7, '#ffffff', { fontStyle: 'bold' }))
        .setOrigin(0.5)
        .setDepth(UI_DEPTH - 2);
      this.intentLabels.push(badge, num);
    });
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
    for (const l of this.previewLabels) l.destroy();
    this.previewLabels = [];
    const shown = (this.hovered && unitAt(this.state, this.hovered)) || (this.selectedId ? getUnit(this.state, this.selectedId) : null);
    this.unitInfo.show(shown || null);
    let hpAfter = new Map<string, number>();
    this.drawIntents();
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
    } else if (this.hoveredIntent()) {
      hpAfter = this.drawPreview(intentEffects(this.state, this.hoveredIntent()!));
    }
    if (this.selectedId && !this.armedMove) {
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

  /** Telegraphed attack of the enemy under the cursor, if any. */
  private hoveredIntent(): Intent | undefined {
    const unit = this.hovered && unitAt(this.state, this.hovered);
    return unit ? this.state.intents?.find((i) => i.unitId === unit.id) : undefined;
  }

  private diamondPoints(pos: Position): Phaser.Math.Vector2[] {
    return visibleSurface(this.state, ORIGIN, pos).map((p) => new Phaser.Math.Vector2(p.x, p.y));
  }
}
