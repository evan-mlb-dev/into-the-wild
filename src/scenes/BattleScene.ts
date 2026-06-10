import Phaser from 'phaser';
import {
  advanceSpawns,
  announceSpawns,
  missionOutcome,
  trustLabel,
  nextTurn,
  spawnAt,
  speciesOf as speciesInfo,
  applyEffects,
  intentEffects,
  intentTarget,
  planTurn,
  resolveIntent,
  canAct,
  applyBattle,
  type RunNode,
  DEFAULT_SQUAD,
  type BoxEntry,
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
  type Pattern,
  type Position,
  type Spawn,
  type Structure,
  type Unit,
} from '../engine';
import { bakeHouseTextures, HOUSE_ORIGIN, houseState, houseTextureKey, houseTop } from '../render/houses';
import { drawBoard } from '../render/board';
import {
  depthOf,
  directionBetween,
  gridToScreen,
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
import { TileInfo } from '../ui/TileInfo';
import { TrustMeter } from '../ui/TrustMeter';
import { TurnBox } from '../ui/TurnBox';
import { UnitInfo } from '../ui/UnitInfo';
import type { ChoiceSetup } from './ChoiceScene';
import { getRun, setRun } from './runStore';
import { missionFor, type BattleSetup } from './TeamSelectScene';

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

const ORIGIN: IsoOrigin = { x: GAME_WIDTH / 2, y: 40 };
const STEP_MS = 170;
/** Px of the sprite hidden under the water surface. */
const SUBMERGE = 6;
/** Depth of UI drawn above the board and units. */
const UI_DEPTH = 900;
/** Peak height of a lobbed shot's arc, growing with the distance in tiles. */
const arcHeight = (tiles: number) => 14 + tiles * 7;
/** Wine-red palette for tiles about to take damage. */
const DANGER = { fill: 0x7b1e34, hatch: 0xb0324e, edge: 0xc4475f, tint: 0xd08090 };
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
  /** Flat arrows lying on the tiles (pushes, straight shots), under the units. */
  private groundArrows!: Phaser.GameObjects.Graphics;
  private squad!: SquadPanel;
  private movesPanel!: MovesPanel;
  private unitInfo!: UnitInfo;
  /** "-2 SUPER"-style labels shown while aiming. */
  private previewLabels: Phaser.GameObjects.Text[] = [];
  private readonly views = new Map<string, UnitView>();
  /** Enemy telegraphs: danger tiles, push arrows and attack order. */
  private intentsG!: Phaser.GameObjects.Graphics;
  private intentLabels: Phaser.GameObjects.GameObject[] = [];
  /** Enemy aim lines and arcs, drawn above the units since shots travel in the air. */
  private aimG!: Phaser.GameObjects.Graphics;
  private readonly structureViews = new Map<string, { image: Phaser.GameObjects.Image; bar: HealthBar }>();
  private trust!: TrustMeter;
  /** Trust left after the action being previewed, if it would cost any. */
  private trustPreview: number | null = null;
  /** Markers for announced spawns: silhouette, ground swirl and countdown badge. */
  private spawnMarkers = new Map<string, { objects: Phaser.GameObjects.GameObject[]; turnsLeft: number }>();
  private turnBox!: TurnBox;
  private tileInfo!: TileInfo;
  private undoButton!: Button;
  /** Last walk of the current turn, undoable until that Pokémon acts. */
  private lastMove: { unitId: string; from: Position; before: GameState } | null = null;
  /** Seed of the current random battle, or null for the handmade demo mission. */
  private seed: number | null = null;
  private team: readonly BoxEntry[] = DEFAULT_SQUAD;
  /** Run node this battle belongs to (absent for quick battles). */
  private node: RunNode | undefined;
  /** Set once the battle is won or lost. */
  private over = false;

  constructor() {
    super('battle');
  }

  create(data?: Partial<BattleSetup>): void {
    this.seed = data?.seed ?? null;
    this.team = data?.squad ?? DEFAULT_SQUAD;
    this.node = data?.node;
    this.state = missionFor(this, data ?? {}, this.team);
    // Scene restarts reuse this instance: reset per-battle fields.
    this.views.clear();
    this.structureViews.clear();
    this.spawnMarkers = new Map();
    this.trustPreview = null;
    this.selectedId = null;
    this.armedMove = null;
    this.hovered = null;
    this.busy = false;
    this.over = false;
    this.previewLabels = [];
    this.intentLabels = [];
    this.lastMove = null;
    drawBoard(this, this.state, ORIGIN, GAME_WIDTH, GAME_HEIGHT);
    bakeHouseTextures(this, this.state.structures ?? []);
    for (const b of this.state.structures ?? []) this.spawnStructure(b);
    this.overlay = this.add.graphics().setDepth(1);
    this.arrows = this.add.graphics().setDepth(UI_DEPTH - 5);
    this.groundArrows = this.add.graphics().setDepth(3);
    this.intentsG = this.add.graphics().setDepth(2);
    this.aimG = this.add.graphics().setDepth(UI_DEPTH - 6);
    for (const u of this.state.units) this.spawnUnit(u);

    // Top-left, as in Into the Breach: trust gauge, End Turn + Undo Move, then the squad.
    this.trust = new TrustMeter(this, 8, 4, this.state.trust ?? 0, this.state.maxTrust ?? 0, 152, trustLabel(this.state.region)).setDepth(UI_DEPTH + 10);
    this.trust.setVisible(this.state.maxTrust !== undefined);
    new Button(this, 8, 27, 98, 22, 'END TURN', () => this.endTurn(), 11).setDepth(UI_DEPTH + 10);
    this.undoButton = new Button(this, 110, 27, 50, 22, 'UNDO\nMOVE', () => this.undoMove(), 7).setDepth(UI_DEPTH + 10);
    const players = this.state.units.filter((u) => u.side === 'player');
    this.squad = new SquadPanel(this, 8, 56, players, (id) => {
      if (!this.busy) this.select(id === this.selectedId ? null : id);
    }).setDepth(UI_DEPTH + 10);
    this.movesPanel = new MovesPanel(this, 8, 234, (id) => this.arm(id)).setDepth(UI_DEPTH + 10);

    // Top-right: turns left, random battle, map seed.
    this.turnBox = new TurnBox(this, GAME_WIDTH - 128, 8, 120, 26).setDepth(UI_DEPTH + 10);
    if (!this.node) new Button(this, GAME_WIDTH - 128, 40, 120, 15, 'RANDOM BATTLE', () => this.randomBattle()).setDepth(UI_DEPTH + 10);
    this.add
      .text(GAME_WIDTH - 8, 58, this.seed === null ? 'DEMO MISSION' : `MAP #${this.seed}`, textStyle(7, '#8a95a8'))
      .setOrigin(1, 0)
      .setDepth(UI_DEPTH + 10);

    // Bottom-right: hovered tile, with the hovered unit's card above it.
    this.tileInfo = new TileInfo(this, GAME_WIDTH - 8, GAME_HEIGHT - 8).setDepth(UI_DEPTH + 10);
    this.unitInfo = new UnitInfo(this, GAME_WIDTH - 8, GAME_HEIGHT - 54).setDepth(UI_DEPTH + 10);
    this.refreshUndo();
    this.updateTurnLabel();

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
    kb?.on('keydown-U', () => this.undoMove());
    // R replays the same battle once it is over.
    kb?.on('keydown-R', () => this.over && this.scene.restart({ seed: this.seed, squad: this.team } satisfies BattleSetup));

    const onDebugEnd = (won: boolean) => this.forceEnd(won);
    this.game.events.on('debug:end-battle', onDebugEnd);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off('debug:end-battle', onDebugEnd));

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
    const tier = speciesInfo(u.species).tier;
    const ringColor = u.side === 'player' ? 0x6fb7ff : tier === 'legendary' ? 0xffd25a : tier === 'boss' ? 0xb07cff : u.alpha ? 0xffc83d : 0xff6a5c;
    const ring = this.add.ellipse(0, 0, TILE_W * 0.55, TILE_H * 0.5).setStrokeStyle(u.alpha ? 2 : 1.5, ringColor, 0.9);
    const shadow = this.add.ellipse(0, 0, TILE_W * 0.38, TILE_H * 0.3, 0x000000, 0.35);
    // Team-colored footing: blue for your Pokémon, red for wild ones.
    const footing = this.add.ellipse(0, 0, TILE_W * 0.55, TILE_H * 0.5, u.side === 'player' ? 0x2f7de0 : 0xd0402f, 0.28);
    const ripple = this.add.ellipse(0, -SUBMERGE + 1, TILE_W * 0.42, TILE_H * 0.32).setStrokeStyle(1, 0xd6ecfa, 0.8);
    // Alphas are a bit bigger, as in Into the Breach.
    const sprite = this.add.sprite(0, 0, '__DEFAULT').setScale(tier === 'legendary' ? 1.5 : tier === 'boss' ? 1.35 : u.alpha ? 1.15 : 1);
    const container = this.add.container(p.x, p.y, [footing, shadow, ring, sprite, ripple]).setDepth(depthOf(u.pos, 5));
    const bar = new HealthBar(this, u.hp, u.maxHp, speciesOf(u.species), u.side).setDepth(UI_DEPTH);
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

  private spawnStructure(b: Structure): void {
    const p = gridToScreen(ORIGIN, b.pos);
    const image = this.add
      .image(p.x, p.y, houseTextureKey(b, houseState(b)))
      .setOrigin(HOUSE_ORIGIN.x, HOUSE_ORIGIN.y)
      .setDepth(depthOf(b.pos, 3));
    const bar = new HealthBar(this, b.hp, b.maxHp).setDepth(UI_DEPTH - 1);
    bar.follow(p.x, p.y - houseTop(b.kind) - 3);
    bar.setVisible(b.hp > 0);
    this.structureViews.set(b.id, { image, bar });
  }

  /** A building takes damage: shake, debris, new texture, HP bar and trust meter update. */
  private async hitStructure(structureId: string, hp: number, amount: number): Promise<void> {
    const view = this.structureViews.get(structureId);
    const b = this.state.structures?.find((x) => x.id === structureId);
    if (!view || !b || amount <= 0) return;
    const p = gridToScreen(ORIGIN, b.pos);
    view.bar.setHp(hp);
    this.trust.setValue(this.state.trust ?? 0);
    this.cameras.main.shake(140, 0.005);
    void this.tween({ targets: view.image, x: p.x + 1.5, duration: 40, yoyo: true, repeat: 2 });

    // Debris and dust.
    for (let i = 0; i < 10; i++) {
      const bit = this.add
        .rectangle(p.x + Phaser.Math.Between(-8, 8), p.y - Phaser.Math.Between(6, 22), 2, 2, Phaser.Math.RND.pick([0xcdbb94, 0x9a9283, 0x6e4a2e]))
        .setDepth(UI_DEPTH - 3);
      void this.tween({
        targets: bit,
        x: bit.x + Phaser.Math.Between(-14, 14),
        y: bit.y + Phaser.Math.Between(4, 16),
        alpha: 0,
        duration: Phaser.Math.Between(350, 600),
        ease: 'Quad.easeOut',
      }).then(() => bit.destroy());
    }
    const label = this.add
      .text(p.x, p.y - houseTop(b.kind) - 10, `-${amount}\nTRUST`, textStyle(8, '#ffd25a', { fontStyle: 'bold', align: 'center', stroke: '#0b0d12', strokeThickness: 2 }))
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH + 1);
    void this.tween({ targets: label, y: label.y - 12, alpha: 0, delay: 350, duration: 450 }).then(() => label.destroy());

    view.image.setTexture(houseTextureKey(b, houseState({ ...b, hp })));
    if (hp <= 0) {
      void this.tween({ targets: view.bar, alpha: 0, delay: 300, duration: 300 });
      for (let i = 0; i < 4; i++) {
        const puff = this.add.circle(p.x + Phaser.Math.Between(-6, 6), p.y - 4, 4, 0x6b6660, 0.7).setDepth(UI_DEPTH - 3);
        void this.tween({ targets: puff, y: puff.y - 22, scale: 2.2, alpha: 0, delay: i * 90, duration: 800 }).then(() => puff.destroy());
      }
    }
    await this.wait(320);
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

  /** Starts a new generated battle; available any time except during animations. */
  /** Back to the team screen with a newly generated area (keeping the current squad preselected). */
  private randomBattle(): void {
    if (this.busy && !this.over) return;
    this.scene.start('team', { seed: Math.floor(Math.random() * 1_000_000), squad: this.team } satisfies BattleSetup);
  }

  private endTurn(): void {
    if (this.busy || this.over) return;
    this.lastMove = null;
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
      if (this.checkEnd(true)) return;
    }

    // Reinforcements whose countdown ends emerge now (and act this same phase), unless blocked.
    const { state: spawned, results } = advanceSpawns(this.state);
    this.state = spawned;
    for (const r of results) {
      this.removeSpawnMarker(r.spawn.id);
      if (r.kind === 'emerged') await this.emerge(getUnit(this.state, r.unitId));
      else await this.blockSpawn(r.blockerId, r.hp, r.spawn);
    }
    if (this.checkEnd()) return;

    // New arrivals for the coming turns, then everyone moves and telegraphs.
    this.state = announceSpawns(this.state).state;
    this.syncSpawnMarkers();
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
    this.state = startTurn(nextTurn(planned), 'player');
    this.refreshUnitStates();
    this.updateTurnLabel();
    this.busy = false;
    this.drawOverlay();
    await this.banner(this.turnsLeft() === 1 ? 'LAST TURN' : 'YOUR TURN', '#6fb7ff');
  }

  /** Player turns left including the current one, or null without a turn limit. */
  private turnsLeft(): number | null {
    const { maxTurns, turn } = this.state;
    return maxTurns === undefined ? null : maxTurns - Math.max(1, turn ?? 0) + 1;
  }

  private updateTurnLabel(): void {
    if (this.state.bossId) {
      const boss = this.state.units.find((u) => u.id === this.state.bossId);
      if (boss) return this.turnBox.setGoal(`Knock out ${speciesInfo(boss.species).name}`);
    }
    this.turnBox.setTurns(this.turnsLeft());
  }

  /** Creates, updates or removes the spawn markers to match the announced spawns. */
  private syncSpawnMarkers(): void {
    const spawns = this.state.spawns ?? [];
    for (const id of [...this.spawnMarkers.keys()]) if (!spawns.some((sp) => sp.id === id)) this.removeSpawnMarker(id);
    for (const sp of spawns) {
      const existing = this.spawnMarkers.get(sp.id);
      if (existing?.turnsLeft === sp.turnsLeft) continue;
      if (existing) this.removeSpawnMarker(sp.id);
      this.spawnMarkers.set(sp.id, { objects: this.createSpawnMarker(sp), turnsLeft: sp.turnsLeft });
    }
  }

  /** Purple swirl on the ground, the Pokémon's shadowy silhouette and a countdown badge. */
  private createSpawnMarker(sp: Spawn): Phaser.GameObjects.GameObject[] {
    const p = surfaceAt(this.state, ORIGIN, sp.pos);
    const swirl = this.add.ellipse(p.x, p.y, TILE_W * 0.62, TILE_H * 0.56, 0x3a1d4a, 0.55).setDepth(1.5);
    const ring = this.add.ellipse(p.x, p.y, TILE_W * 0.62, TILE_H * 0.56).setStrokeStyle(1.5, 0xb07cff, 0.9).setDepth(1.5);
    this.tweens.add({ targets: ring, scaleX: 0.75, scaleY: 0.75, alpha: 0.3, duration: 900, repeat: -1 });
    const ghost = this.add.sprite(p.x, p.y, '__DEFAULT').setDepth(depthOf(sp.pos, 4));
    playAnim(ghost, sp.species, 'Idle', 'down');
    ghost.setTint(0x1a0d24).setAlpha(0.55);
    if (sp.alpha) ghost.setScale(1.15);
    const badge = this.add.circle(p.x + 14, p.y - 6, 6, sp.alpha ? 0xc9962a : 0x7d3cc8).setStrokeStyle(1, 0x0b0d12).setDepth(UI_DEPTH - 2);
    const num = this.add
      .text(p.x + 14, p.y - 6, `${sp.turnsLeft}`, textStyle(8, '#ffffff', { fontStyle: 'bold' }))
      .setOrigin(0.5)
      .setDepth(UI_DEPTH - 2);
    return [swirl, ring, ghost, badge, num];
  }

  private removeSpawnMarker(id: string): void {
    for (const o of this.spawnMarkers.get(id)?.objects ?? []) o.destroy();
    this.spawnMarkers.delete(id);
  }

  /** A wild Pokémon rises out of its spawn tile in a burst of dust. */
  private async emerge(unit: Unit): Promise<void> {
    this.spawnUnit(unit);
    const view = this.views.get(unit.id);
    if (!view) return;
    const p = surfaceAt(this.state, ORIGIN, unit.pos);
    view.container.setAlpha(0).setY(p.y + 10);
    view.bar.setAlpha(0);
    for (let i = 0; i < 8; i++) {
      const dust = this.add.circle(p.x + Phaser.Math.Between(-10, 10), p.y + Phaser.Math.Between(-3, 3), 3, 0x8a7a66, 0.8).setDepth(UI_DEPTH - 3);
      void this.tween({ targets: dust, y: dust.y - 10, scale: 2, alpha: 0, duration: 600, delay: i * 30 }).then(() => dust.destroy());
    }
    await this.tween({ targets: view.container, alpha: 1, y: p.y, duration: 350, ease: 'Back.easeOut' });
    view.bar.setAlpha(1);
    await this.wait(150);
  }

  /** A unit standing on a spawn tile stops the emergence and takes damage. */
  private async blockSpawn(blockerId: string, hp: number, sp: Spawn): Promise<void> {
    const p = surfaceAt(this.state, ORIGIN, sp.pos);
    const burst = this.add.circle(p.x, p.y, 6, 0xb07cff, 0.8).setDepth(UI_DEPTH - 3);
    void this.tween({ targets: burst, scale: 3, alpha: 0, duration: 300 }).then(() => burst.destroy());
    this.cameras.main.shake(120, 0.004);
    this.hurt(blockerId, hp, 1, ['BLOCKED']);
    const view = this.views.get(blockerId);
    if (hp <= 0 && view) this.knockOut(blockerId, view);
    await this.wait(400);
  }

  /** Resolves one telegraphed enemy attack with its animation. */
  private async runIntent(intent: Intent): Promise<void> {
    const result = resolveIntent(this.state, intent);
    if (!result) return;
    const user = getUnit(this.state, intent.unitId);
    await this.playAttack(intent.unitId, intent.moveId as MoveId, user.pos, result.target, result);
  }

  /** Ends the battle when the mission is won or lost. `turnSurvived` after the enemy attacks resolve. */
  private checkEnd(turnSurvived = false): boolean {
    const outcome = missionOutcome(this.state, turnSurvived);
    const result = outcome === 'victory' ? 'VICTORY' : outcome === 'defeat' ? 'DEFEAT' : null;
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
    if (this.node) {
      // Run battle: carry the result over to the run.
      new Button(this, GAME_WIDTH / 2 - 60, GAME_HEIGHT / 2 + 10, 120, 22, 'CONTINUE', () => this.finishRunBattle(result === 'VICTORY'), 10).setDepth(
        UI_DEPTH + 50,
      );
    } else {
      this.add
        .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 16, 'Press R to restart', textStyle(9, '#e6ebf2', { stroke: '#0b0d12', strokeThickness: 3 }))
        .setOrigin(0.5)
        .setDepth(UI_DEPTH + 50);
    }
    return true;
  }

  /** Applies the battle to the run, then shows the reward (or the end of the run). */
  private finishRunBattle(won: boolean): void {
    const run = getRun(this);
    if (!run || !this.node) return;
    const { run: after, money, offers } = applyBattle(run, this.node, this.state, won);
    setRun(this, after);
    if (after.status !== 'active') this.scene.start('choice', { mode: 'end' } satisfies ChoiceSetup);
    else this.scene.start('choice', { mode: 'reward', node: this.node, money, offers } satisfies ChoiceSetup);
  }

  /** Debug menu: end the battle right now. */
  private forceEnd(won: boolean): void {
    if (this.over) return;
    if (won) {
      this.state = { ...this.state, units: this.state.units.map((u) => (u.side === 'wild' ? { ...u, hp: 0 } : u)), spawns: [], reinforcements: [] };
    } else {
      this.state = { ...this.state, units: this.state.units.map((u) => (u.side === 'player' ? { ...u, hp: 0 } : u)) };
    }
    this.busy = false;
    this.checkEnd(true);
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
    this.lastMove = { unitId, from, before: this.state };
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

  /** Undo Move: puts the last Pokémon that walked back where it was, if it hasn't acted since. */
  private undoMove(): void {
    const last = this.lastMove;
    if (!last || this.busy || this.over) return;
    const view = this.views.get(last.unitId);
    if (!view) return;
    this.state = last.before;
    this.lastMove = null;
    const p = surfaceAt(this.state, ORIGIN, last.from);
    view.container.setPosition(p.x, p.y).setDepth(depthOf(last.from, 5));
    this.setInWater(view, this.isWater(last.from));
    view.container.setAlpha(0);
    this.tweens.add({ targets: view.container, alpha: 1, duration: 150 });
    this.animate(view, 'Idle');
    this.refreshUnitStates();
    this.select(last.unitId);
  }

  private refreshUndo(): void {
    this.undoButton?.setEnabled(this.lastMove !== null && !this.busy && !this.over);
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
    this.lastMove = null;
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
        const lift = arc ? Math.sin(t.v * Math.PI) * arcHeight(dist) : 0;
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
    if (e.kind === 'structure') return this.hitStructure(e.structureId, e.hp, e.amount);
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
        if (e.structure) await this.hitStructure(e.structure.structureId, e.structure.hp, 1);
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
  /** Applies (or clears, with an empty map) blinking HP previews on units and buildings, and the trust preview. */
  private applyHpPreview(hpAfter: ReadonlyMap<string, number>): void {
    for (const [id, view] of this.views) {
      const hp = hpAfter.get(id) ?? null;
      view.bar.setPreview(hp);
      this.squad.setPreview(id, hp);
    }
    for (const [id, view] of this.structureViews) view.bar.setPreview(hpAfter.get(id) ?? null);
    this.trust.setPreview(this.trustPreview);
  }

  private clearPreview(): void {
    this.arrows.clear();
    this.groundArrows.clear();
    this.applyHpPreview(new Map());
  }

  /** Shows what the armed move would do on the hovered tile: hit tiles and push arrows. Returns HP after. */
  private drawPreview(effects: Effect[]): Map<string, number> {
    const { state: after, events } = applyEffects(this.state, effects);
    for (const e of effects) {
      if (e.kind === 'damage') this.dangerTile(this.overlay, e.at);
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
    for (const b of after.structures ?? []) {
      const before = this.state.structures?.find((x) => x.id === b.id)?.hp ?? b.hp;
      if (b.hp < before) {
        const p = gridToScreen(ORIGIN, b.pos);
        this.previewLabels.push(
          this.add
            .text(p.x, p.y - houseTop(b.kind) - 12, `-${before - b.hp}`, textStyle(9, '#ffd25a', { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 2 }))
            .setOrigin(0.5, 1)
            .setDepth(UI_DEPTH + 1),
        );
      }
    }
    if (after.trust !== undefined && after.trust < (this.state.trust ?? 0)) this.trustPreview = after.trust;
    return new Map<string, number>([
      ...after.units.map((u) => [u.id, u.hp] as const),
      ...(after.structures ?? []).map((b) => [b.id, b.hp] as const),
    ]);
  }

  /** Screen point of a continuous grid coordinate (tile (x, y) spans [x, x+1] x [y, y+1]). */
  private projectGrid(gx: number, gy: number): ScreenPoint {
    return { x: ORIGIN.x + ((gx - gy) * TILE_W) / 2, y: ORIGIN.y + ((gx + gy) * TILE_H) / 2 };
  }

  /**
   * Arrow lying flat on the board, drawn in grid space then projected, so it runs parallel
   * to the tile edges (Into the Breach style). Coordinates are continuous grid positions.
   * `dashed` draws the shaft as separate dashes (aim lines).
   */
  private flatArrow(
    g: Phaser.GameObjects.Graphics,
    from: { x: number; y: number },
    to: { x: number; y: number },
    color: number,
    { width = 0.16, headWidth = 0.42, headLength = 0.3, dashed = false } = {},
  ): void {
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    if (len < 0.05) return;
    const u = { x: (to.x - from.x) / len, y: (to.y - from.y) / len };
    const p = { x: -u.y, y: u.x };
    const at = (along: number, side: number) => this.projectGrid(from.x + u.x * along + p.x * side, from.y + u.y * along + p.y * side);
    const neck = Math.max(0, len - headLength);
    const shapes: ScreenPoint[][] = [];
    if (dashed) {
      for (let d = 0; d < neck - 0.05; d += 0.42) {
        const e = Math.min(neck, d + 0.26);
        shapes.push([at(d, width / 2), at(e, width / 2), at(e, -width / 2), at(d, -width / 2)]);
      }
      shapes.push([at(neck, headWidth / 2), at(len, 0), at(neck, -headWidth / 2)]);
    } else {
      shapes.push([at(0, width / 2), at(neck, width / 2), at(neck, headWidth / 2), at(len, 0), at(neck, -headWidth / 2), at(neck, -width / 2), at(0, -width / 2)]);
    }
    const vec = (pts: ScreenPoint[], dy = 0) => pts.map((q) => new Phaser.Math.Vector2(q.x, q.y + dy));
    for (const shape of shapes) g.fillStyle(0x000000, 0.35).fillPoints(vec(shape, 1.5), true);
    for (const shape of shapes) {
      g.fillStyle(color).fillPoints(vec(shape), true);
      g.lineStyle(1, 0x0b0d12, 0.9).strokePoints(vec(shape), true);
    }
  }

  /** Push arrow from a unit's tile into the next one; a blocked push stops short with a cross. */
  private drawArrow(from: Position, to: Position, color: number, blocked: boolean, g = this.groundArrows): void {
    const c = { x: from.x + 0.5, y: from.y + 0.5 };
    const u = { x: to.x - from.x, y: to.y - from.y };
    const reach = blocked ? 0.5 : 0.95;
    this.flatArrow(g, { x: c.x + u.x * 0.18, y: c.y + u.y * 0.18 }, { x: c.x + u.x * reach, y: c.y + u.y * reach }, color);
    if (blocked) {
      const x = this.projectGrid(c.x + u.x * 0.62, c.y + u.y * 0.62);
      g.lineStyle(3, 0x0b0d12).lineBetween(x.x - 3, x.y - 3, x.x + 3, x.y + 3).lineBetween(x.x - 3, x.y + 3, x.x + 3, x.y - 3);
      g.lineStyle(1.5, 0xff5a4a).lineBetween(x.x - 3, x.y - 3, x.x + 3, x.y + 3).lineBetween(x.x - 3, x.y + 3, x.x + 3, x.y - 3);
    }
  }


  /** Wine-red tile with horizontal hatching, marking where an attack will deal damage. */
  /**
   * Trajectory of a ranged move: a dashed straight line for shots, a dashed parabola with an
   * arrowhead for lobbed (artillery) moves, as in Into the Breach. Nothing for melee moves.
   */
  private drawAim(g: Phaser.GameObjects.Graphics, pattern: Pattern, from: Position, to: Position, color: number, ground = this.groundArrows): void {
    if (pattern === 'melee' || pattern === 'around') return;
    if (pattern !== 'artillery') {
      // Straight shot: dashed flat arrow along the row/column, from the user's tile edge into the hit tile.
      const len = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
      const u = { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) };
      const c = { x: from.x + 0.5, y: from.y + 0.5 };
      this.flatArrow(ground, { x: c.x + u.x * 0.45, y: c.y + u.y * 0.45 }, { x: c.x + u.x * (len - 0.1), y: c.y + u.y * (len - 0.1) }, color, {
        width: 0.12,
        headWidth: 0.36,
        headLength: 0.26,
        dashed: true,
      });
      return;
    }
    const a = surfaceAt(this.state, ORIGIN, from);
    const b = surfaceAt(this.state, ORIGIN, to);
    const arc = pattern === 'artillery';
    const h = arc ? arcHeight(Math.abs(from.x - to.x) + Math.abs(from.y - to.y)) : 0;
    const at = (t: number): ScreenPoint => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t - SHOT_HEIGHT * (1 - t) - Math.sin(t * Math.PI) * h,
    });
    const steps = 40;
    const pts = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
    // Dashes: 2 segments on, 1 off, outlined so they read on any terrain.
    for (const [width, c] of [[3, 0x0b0d12], [1.5, color]] as const) {
      g.lineStyle(width, c, 0.95);
      for (let i = 0; i < steps - 1; i++) {
        if (i % 3 === 2) continue;
        g.lineBetween(pts[i]!.x, pts[i]!.y, pts[i + 1]!.x, pts[i + 1]!.y);
      }
    }
    // Arrowhead along the final tangent.
    const end = pts[steps]!;
    const prev = pts[steps - 2]!;
    const ang = Math.atan2(end.y - prev.y, end.x - prev.x);
    const tip = (len: number, spread: number) => new Phaser.Math.Vector2(end.x - Math.cos(ang + spread) * len, end.y - Math.sin(ang + spread) * len);
    const tri = [new Phaser.Math.Vector2(end.x, end.y), tip(6, 0.55), tip(6, -0.55)];
    g.fillStyle(0x0b0d12).fillTriangle(tri[0]!.x, tri[0]!.y + 1, tri[1]!.x, tri[1]!.y + 1, tri[2]!.x, tri[2]!.y + 1);
    g.fillStyle(color).fillPoints(tri, true);
  }

  private dangerTile(g: Phaser.GameObjects.Graphics, pos: Position): void {
    const pts = visibleSurface(this.state, ORIGIN, pos);
    const vecs = pts.map((p) => new Phaser.Math.Vector2(p.x, p.y));
    g.fillStyle(DANGER.fill, 0.38).fillPoints(vecs, true);
    // Horizontal hatching: one line every 3 px, clipped to the (convex) tile outline.
    const ys = pts.map((p) => p.y);
    g.lineStyle(1, DANGER.hatch, 0.75);
    for (let y = Math.ceil(Math.min(...ys)) + 1.5; y < Math.max(...ys) - 1; y += 3) {
      const xs: number[] = [];
      pts.forEach((a, i) => {
        const b = pts[(i + 1) % pts.length]!;
        if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      });
      if (xs.length >= 2) g.lineBetween(Math.min(...xs) + 1, y, Math.max(...xs) - 1, y);
    }
    g.lineStyle(1, DANGER.edge, 0.95).strokePoints(vecs, true);
  }

  /** Draws every telegraphed enemy attack as it would land right now (it follows pushed enemies). */
  private drawIntents(): void {
    const g = this.intentsG;
    g.clear();
    this.aimG.clear();
    for (const l of this.intentLabels) l.destroy();
    this.intentLabels = [];
    if (this.busy) return;

    for (const { image } of this.structureViews.values()) image.clearTint();
    // Units blocking a spawn about to emerge will take damage.
    for (const sp of this.state.spawns ?? []) if (sp.turnsLeft === 1 && unitAt(this.state, sp.pos)) this.dangerTile(g, sp.pos);
    (this.state.intents ?? []).forEach((intent, i) => {
      const target = intentTarget(this.state, intent);
      if (!target) return;
      const effects = intentEffects(this.state, intent);
      // Threatened houses glow red, since their danger tile is hidden under them.
      for (const e of effects) {
        const b = e.kind === 'damage' ? this.state.structures?.find((x) => x.hp > 0 && samePos(x.pos, e.at)) : undefined;
        if (b) this.structureViews.get(b.id)?.image.setTint(DANGER.tint);
      }
      const user = getUnit(this.state, intent.unitId);
      const move = MOVES[intent.moveId as MoveId];

      for (const e of effects) if (e.kind === 'damage') this.dangerTile(g, e.at);
      this.drawAim(this.aimG, move.pattern, user.pos, effects[0]?.at ?? target, DANGER.edge, g);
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
    this.groundArrows.clear();
    for (const l of this.previewLabels) l.destroy();
    this.previewLabels = [];
    this.tileInfo.show(this.state, this.hovered);
    this.refreshUndo();
    const hoveredSpawn = this.hovered ? spawnAt(this.state, this.hovered) : undefined;
    const shown = (this.hovered && unitAt(this.state, this.hovered)) || (this.selectedId ? getUnit(this.state, this.selectedId) : null);
    if (hoveredSpawn && !(this.hovered && unitAt(this.state, this.hovered))) {
      const def = speciesInfo(hoveredSpawn.species);
      const hp = def.hp + (hoveredSpawn.alpha ? 1 : 0);
      const preview: Unit = {
        id: hoveredSpawn.id,
        species: def.id,
        side: 'wild',
        pos: hoveredSpawn.pos,
        hp,
        maxHp: hp,
        movement: def.movement,
        ...(hoveredSpawn.alpha ? { alpha: true } : {}),
      };
      const when = hoveredSpawn.turnsLeft === 1 ? 'next enemy turn' : `in ${hoveredSpawn.turnsLeft} turns`;
      this.unitInfo.show(preview, `EMERGES ${when.toUpperCase()} · stand on the tile to block it (-1 HP)`);
    } else {
      this.unitInfo.show(shown || null);
    }
    let hpAfter = new Map<string, number>();
    this.trustPreview = null;
    this.drawIntents();
    if (this.busy) return this.applyHpPreview(hpAfter);

    if (this.selectedId && this.armedMove) {
      const targets = validTargets(this.state, this.selectedId, this.armedMove);
      for (const p of targets) {
        this.fillTile(g, p, 0xffa040, 0.18);
        this.strokeTile(g, p, 0xffc070, 0.5);
      }
      if (this.hovered && targets.some((p) => samePos(p, this.hovered!))) {
        const effects = resolveMove(this.state, this.selectedId, this.armedMove, this.hovered);
        const from = getUnit(this.state, this.selectedId).pos;
        this.drawAim(this.arrows, MOVES[this.armedMove].pattern, from, effects[0]?.at ?? this.hovered, 0xffe066);
        hpAfter = this.drawPreview(effects);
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
