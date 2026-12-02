import Phaser from 'phaser';
import { audio } from '../audio/audio';
import {
  advanceSpawns,
  endOfTurnStatuses,
  STATUS_NAMES,
  hurryReinforcements,
  canDeploy,
  deployTiles,
  deployUnit,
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
  resolveEvent,
  EVENT_INFO,
  objectiveStatus,
  objectiveText,
  OPPOSITE,
  type Terrain,
  MOVES,
  moveUnit,
  knownMoves,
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
import { addAmbientLife } from '../render/ambient';
import { playMoveVfx } from '../render/vfx';
import { portraitKey } from '../render/pmdSprites';
import { bakeMountainTextures, MOUNTAIN_ORIGIN, mountainTextureKey } from '../render/mountains';
import { bakeHouseTextures, HOUSE_ORIGIN, houseState, houseTextureKey, houseTop, type HouseLook } from '../render/houses';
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
  WATER_DIP,
  type ScreenPoint,
} from '../render/iso';
import { getManifest, playAnim, type PmdAnim } from '../render/pmdSprites';
import { Button } from '../ui/Button';

import { HealthBar } from '../ui/HealthBar';
import { MovesPanel } from '../ui/MovesPanel';
import { SquadPanel } from '../ui/SquadPanel';
import { STATUS_STYLE } from '../ui/statusStyle';
import { textStyle } from '../ui/text';
import { TileInfo } from '../ui/TileInfo';
import { TrustMeter } from '../ui/TrustMeter';
import { TurnBox } from '../ui/TurnBox';
import { UnitInfo } from '../ui/UnitInfo';
import type { ChoiceSetup } from './ChoiceScene';
import { getRun, NODE_LABEL, setRun } from './runStore';
import { missionFor, type BattleSetup } from './TeamSelectScene';

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

const ORIGIN: IsoOrigin = { x: GAME_WIDTH / 2, y: 40 };
const STEP_MS = 170;
/** Px of the sprite hidden under the water surface. */
const SUBMERGE = 6;
/** Depth of UI drawn above the board and units. */
const UI_DEPTH = 900;
/** Objects at this depth or above are the HUD: drawn by the UI camera, at the 640x360 layout scale. */
const HUD_DEPTH = UI_DEPTH + 10;
/** Scale of the left-hand squad cards and moves panel. */
const SQUAD_SCALE = 0.72;
const MOVES_SCALE = 0.8;
/** Room kept above the back corner of the board for mountains and Pokémon heads, in layout px. */
const BOARD_HEADROOM = 30;
/** Peak height of a lobbed shot's arc, growing with the distance in tiles. */
const arcHeight = (tiles: number) => 14 + tiles * 7;
/** Spacing of the danger hatch lines, in px. */
const HATCH_SPACING = 4;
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
  /** Coils drawn around a Pokémon held by Wrap: back halves behind the sprite, front halves over it. */
  readonly bindBack: Phaser.GameObjects.Graphics;
  readonly bindFront: Phaser.GameObjects.Graphics;
  /** Body height in pixels (ground to head), to place the coils. */
  readonly bodyHeight: number;
  bound: boolean;
  /** Aqua Ring bubble / Acid Armor glow. */
  readonly aura: Phaser.GameObjects.Graphics;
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
  private uiCamera: Phaser.Cameras.Scene2D.Camera | undefined;
  private overlay!: Phaser.GameObjects.Graphics;
  private arrows!: Phaser.GameObjects.Graphics;
  /** Scrolling hatch over danger tiles, and the tiles it covers. */
  private hatchG!: Phaser.GameObjects.Graphics;
  private hatchTiles: ScreenPoint[][] = [];
  private hatchPhase = 0;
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
  private readonly structureViews = new Map<string, { image: Phaser.GameObjects.Image; bar: HealthBar; bubble: Phaser.GameObjects.Graphics }>();
  private boardImage: Phaser.GameObjects.Image | undefined;
  /** Glowing lava embers (Slugma). */
  private embersG!: Phaser.GameObjects.Graphics;
  /** Bonus objective and event lines (top-right). */
  private missionText!: Phaser.GameObjects.Text;
  /** Cage bars, Poké Ball, leader and landmark markers, event warnings. */
  private propsG!: Phaser.GameObjects.Graphics;
  private cageImage: Phaser.GameObjects.Image | undefined;
  /** Pick-ups already announced with a floating label. */
  private announced = new Set<string>();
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
  /** Deployment phase: the squad is placed in its zone before the first enemy turn. */
  private deploying = false;
  private endTurnButton!: Button;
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
    audio.music(this.node?.kind === 'legendary' ? 'legendary' : this.node?.kind === 'boss' ? 'boss' : 'battle');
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
    this.announced = new Set();
    this.cageImage = undefined;
    this.previewLabels = [];
    this.intentLabels = [];
    this.lastMove = null;
    // A darker backdrop inside Golem's cave.
    this.cameras.main.setBackgroundColor(this.state.arena === 'cave' ? 0x0e0d0f : this.state.arena === 'peak' ? 0x1f2733 : 0x1b1f2a);
    this.boardImage = drawBoard(this, this.state, ORIGIN, GAME_WIDTH, GAME_HEIGHT);
    bakeHouseTextures(this, this.state.structures ?? [], (b) => this.lookOf(b));
    for (const b of this.state.structures ?? []) this.spawnStructure(b);
    addAmbientLife(this, this.state, ORIGIN, 1.6, WATER_DIP);
    // Impassable mountains, depth-sorted like houses.
    bakeMountainTextures(this);
    this.state.tiles.forEach((t, i) => {
      if (t.terrain !== 'rock') return;
      const pos = { x: i % this.state.width, y: Math.floor(i / this.state.width) };
      const p = gridToScreen(ORIGIN, pos);
      this.add.image(p.x, p.y, mountainTextureKey(i * 7 + pos.y)).setOrigin(MOUNTAIN_ORIGIN.x, MOUNTAIN_ORIGIN.y).setDepth(depthOf(pos, 3));
    });
    this.overlay = this.add.graphics().setDepth(1);
    this.embersG = this.add.graphics().setDepth(1.5);
    this.arrows = this.add.graphics().setDepth(UI_DEPTH - 5);
    this.groundArrows = this.add.graphics().setDepth(3);
    this.intentsG = this.add.graphics().setDepth(2);
    this.hatchG = this.add.graphics().setDepth(2.5);
    this.hatchTiles = [];
    // Danger stripes slide down one pixel at a time, in small jerky steps.
    this.time.addEvent({
      delay: 160,
      loop: true,
      callback: () => {
        this.hatchPhase = (this.hatchPhase + 1) % HATCH_SPACING;
        if (this.hatchTiles.length) this.drawHatch();
      },
    });
    this.aimG = this.add.graphics().setDepth(UI_DEPTH - 6);
    for (const u of this.state.units) this.spawnUnit(u);

    // Top-left, as in Into the Breach: trust gauge, End Turn + Undo Move, then the squad.
    this.trust = new TrustMeter(this, 8, 4, this.state.trust ?? 0, this.state.maxTrust ?? 0, 152, trustLabel(this.state.region)).setDepth(UI_DEPTH + 10);
    this.trust.setVisible(this.state.maxTrust !== undefined);
    // Above the rest of the HUD so its pulsing halo is never covered.
    this.endTurnButton = new Button(this, 8, 27, 98, 22, 'END TURN', () => this.endTurn(), 11).setDepth(UI_DEPTH + 15);
    this.undoButton = new Button(this, 110, 27, 50, 22, 'UNDO\nMOVE', () => this.undoMove(), 7).setDepth(UI_DEPTH + 10);
    const players = this.state.units.filter((u) => u.side === 'player');
    // Squad and moves panels are drawn smaller so they stay clear of the zoomed board's left corner.
    this.squad = new SquadPanel(this, 8, 56, players, (id) => {
      if (!this.busy) this.select(id === this.selectedId ? null : id);
    })
      .setScale(SQUAD_SCALE)
      .setDepth(UI_DEPTH + 10);
    const squadBottom = 56 + (players.length * 58 - 4) * SQUAD_SCALE;
    this.movesPanel = new MovesPanel(this, 8, Math.round(squadBottom + 6), (id) => this.arm(id))
      .setScale(MOVES_SCALE)
      .setDepth(UI_DEPTH + 10);

    // Top-right: turns left, random battle, map seed.
    this.turnBox = new TurnBox(this, GAME_WIDTH - 128, 8, 120, 26).setDepth(UI_DEPTH + 10);
    if (!this.node) new Button(this, GAME_WIDTH - 128, 40, 120, 15, 'RANDOM BATTLE', () => this.randomBattle()).setDepth(UI_DEPTH + 10);
    this.add
      .text(GAME_WIDTH - 8, 58, this.node ? `${NODE_LABEL[this.node.kind].toUpperCase()} · FLOOR ${this.node.floor + 1}` : this.seed === null ? 'DEMO MISSION' : `MAP #${this.seed}`, textStyle(7, '#8a95a8'))
      .setOrigin(1, 0)
      .setDepth(UI_DEPTH + 10);
    // Bonus objective and environmental event, under the turn counter.
    this.missionText = this.add.text(GAME_WIDTH - 8, 70, '', textStyle(7, '#c8cdd8', { align: 'right', wordWrap: { width: 150 } })).setOrigin(1, 0).setDepth(UI_DEPTH + 10);
    // Cage, Poké Ball and markers drawn on the board.
    this.propsG = this.add.graphics().setDepth(UI_DEPTH - 7);
    const cage = this.state.objective?.kind === 'rescue' ? this.state.objective : undefined;
    if (cage?.pos && cage.species) {
      const p = surfaceAt(this.state, ORIGIN, cage.pos);
      this.cageImage = this.add.image(p.x, p.y - 12, portraitKey(cage.species)).setDisplaySize(18, 18).setDepth(depthOf(cage.pos, 4));
    }

    // Bottom-right: hovered tile, with the hovered unit's card above it.
    this.tileInfo = new TileInfo(this, GAME_WIDTH - 8, GAME_HEIGHT - 8).setDepth(UI_DEPTH + 10);
    this.unitInfo = new UnitInfo(this, GAME_WIDTH - 8, GAME_HEIGHT - 54).setDepth(UI_DEPTH + 10);
    this.refreshUndo();
    this.updateTurnLabel();

    // The canvas matches the window; the camera zooms the 640x360 scene to fill it, so text
    // (rasterized at high resolution) stays sharp instead of being upscaled as pixels.
    this.uiCamera = undefined;
    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.fitCamera());
    this.routeToCameras();
    const route = () => this.routeToCameras();
    this.events.on(Phaser.Scenes.Events.PRE_RENDER, route);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.PRE_RENDER, route));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE));

    this.input.mouse?.disableContextMenu();
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      this.hovered = pickTile(this.state, ORIGIN, this.boardPoint(p)) ?? null;
      this.drawOverlay();
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (p.rightButtonDown()) return this.cancel();
      if (over.length > 0) return; // Click handled by the HUD.
      const pos = pickTile(this.state, ORIGIN, this.boardPoint(p));
      if (pos) this.onTileClicked(pos);
    });
    const kb = this.input.keyboard;
    kb?.on('keydown-ONE', () => this.movesPanel.pick(0));
    kb?.on('keydown-TWO', () => this.movesPanel.pick(1));
    kb?.on('keydown-THREE', () => this.movesPanel.pick(2));
    // AZERTY top row: A Z E R T pick the 1st to 5th move.
    (['A', 'Z', 'E', 'R', 'T'] as const).forEach((key, i) => kb?.on(`keydown-${key}`, () => !this.over && this.movesPanel.pick(i)));
    kb?.on('keydown-ESC', () => this.cancel());
    kb?.on('keydown-D', () => this.damageHovered());
    kb?.on('keydown-U', () => this.undoMove());
    // Space ends the turn, but only once none of your Pokémon can still act.
    kb?.on('keydown-SPACE', () => {
      if (!this.busy && !this.over && !this.deploying && this.noActionsLeft()) this.endTurn();
    });
    // R replays the same battle once it is over.
    kb?.on('keydown-R', () => this.over && this.scene.restart({ seed: this.seed, squad: this.team } satisfies BattleSetup));

    const onDebugEnd = (won: boolean) => this.forceEnd(won);
    this.game.events.on('debug:end-battle', onDebugEnd);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off('debug:end-battle', onDebugEnd));

    // The wild Pokémon make the first move: they close in and telegraph their attacks.
    // First, as in Into the Breach, the player deploys the squad in its zone.
    this.startDeployment();
  }

  /**
   * Two cameras: the main one zooms on the board so its surface fills the window height (the
   * slab base runs off the bottom edge, as in Into the Breach); the UI camera draws the HUD at
   * the regular 640x360 layout scale, on top. Objects are routed to one or the other by depth.
   */
  private fitCamera(): void {
    const { width, height } = this.scale.gameSize;
    const fit = Math.min(width / GAME_WIDTH, height / GAME_HEIGHT);
    const top = ORIGIN.y - BOARD_HEADROOM;
    const bottom = ORIGIN.y + ((this.state.width + this.state.height) * TILE_H) / 2;
    const board = this.cameras.main;
    board.setSize(width, height);
    board.setZoom(height / (bottom - top));
    board.centerOn(ORIGIN.x + ((this.state.width - this.state.height) * TILE_W) / 4, (top + bottom) / 2);
    // Reused across scene restarts (Random Battle, R).
    this.uiCamera = this.cameras.getCamera('ui') ?? this.cameras.add(0, 0, width, height, false, 'ui');
    this.uiCamera.setSize(width, height);
    this.uiCamera.setZoom(fit);
    this.uiCamera.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
  }

  /** Sends HUD objects to the UI camera and everything else to the board camera. */
  private routeToCameras(): void {
    const board = this.cameras.main;
    const ui = this.uiCamera;
    if (!ui) return;
    for (const obj of this.children.list) {
      const depth = (obj as Phaser.GameObjects.GameObject & { depth: number }).depth;
      obj.cameraFilter = depth >= HUD_DEPTH ? board.id : ui.id;
    }
  }

  /** The board's world point under the pointer (the board camera, not the HUD one). */
  private boardPoint(p: Phaser.Input.Pointer): ScreenPoint {
    const w = this.cameras.main.getWorldPoint(p.x, p.y);
    return { x: w.x, y: w.y };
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
    const ringColor = u.side === 'player' ? 0x6fb7ff : u.side === 'neutral' ? 0x5fd34a : tier === 'legendary' ? 0xffd25a : tier === 'boss' ? 0xb07cff : u.alpha ? 0xffc83d : 0xff6a5c;
    const ring = this.add.ellipse(0, 0, TILE_W * 0.55, TILE_H * 0.5).setStrokeStyle(u.alpha ? 2 : 1.5, ringColor, 0.9);
    const shadow = this.add.ellipse(0, 0, TILE_W * 0.38, TILE_H * 0.3, 0x000000, 0.35);
    // Team-colored footing: blue for your Pokémon, red for wild ones.
    const footing = this.add.ellipse(0, 0, TILE_W * 0.55, TILE_H * 0.5, u.side === 'player' ? 0x2f7de0 : 0xd0402f, 0.28);
    const ripple = this.add.ellipse(0, -SUBMERGE + 1, TILE_W * 0.42, TILE_H * 0.32).setStrokeStyle(1, 0xd6ecfa, 0.8);
    // Alphas are a bit bigger, as in Into the Breach.
    const sprite = this.add.sprite(0, 0, '__DEFAULT').setScale(tier === 'legendary' ? 1.5 : tier === 'boss' ? 1.35 : u.alpha ? 1.15 : 1);
    const bindBack = this.add.graphics().setVisible(false);
    const bindFront = this.add.graphics().setVisible(false);
    const aura = this.add.graphics();
    const container = this.add.container(p.x, p.y, [footing, shadow, ring, bindBack, sprite, ripple, bindFront, aura]).setDepth(depthOf(u.pos, 5));
    const bar = new HealthBar(this, u.hp, u.maxHp, speciesOf(u.species), u.side === 'neutral' ? undefined : u.side).setDepth(UI_DEPTH);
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
      bindBack,
      bindFront,
      bodyHeight: -head,
      bound: false,
      aura,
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
      .image(p.x, p.y, houseTextureKey(b, houseState(b), this.lookOf(b)))
      .setOrigin(HOUSE_ORIGIN.x, HOUSE_ORIGIN.y)
      .setDepth(depthOf(b.pos, 3));
    // Yellow, and only shown when hovering the building or previewing a hit on it.
    const bar = new HealthBar(this, b.hp, b.maxHp, {}, undefined, true).setDepth(UI_DEPTH - 1);
    bar.follow(p.x, p.y - houseTop(this.lookOf(b)) - 3);
    bar.setVisible(false);
    // Aqua Ring bubble, shown while the building is shielded.
    const bubble = this.add.graphics().setDepth(depthOf(b.pos, 3.5)).setVisible(false);
    bubble.fillStyle(0x7fd0ff, 0.18).fillEllipse(p.x, p.y - houseTop(this.lookOf(b)) / 2, TILE_W * 0.85, houseTop(this.lookOf(b)) + 14);
    bubble.lineStyle(1.5, 0xbfe8ff, 0.9).strokeEllipse(p.x, p.y - houseTop(this.lookOf(b)) / 2, TILE_W * 0.85, houseTop(this.lookOf(b)) + 14);
    this.structureViews.set(b.id, { image, bar, bubble });
  }

  /** A building takes damage: shake, debris, new texture, HP bar and trust meter update. */
  private async hitStructure(structureId: string, hp: number, amount: number): Promise<void> {
    audio.play('building');
    const view = this.structureViews.get(structureId);
    const b = this.state.structures?.find((x) => x.id === structureId);
    if (!view || !b || amount <= 0) return;
    const p = gridToScreen(ORIGIN, b.pos);
    // Show the bar while it takes the hit; the overlay hides it again afterwards.
    view.bar.setVisible(true).setAlpha(1);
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
      .text(p.x, p.y - houseTop(this.lookOf(b)) - 10, `-${amount}\nTRUST`, textStyle(8, '#ffd25a', { fontStyle: 'bold', align: 'center', stroke: '#0b0d12', strokeThickness: 2 }))
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH + 1);
    void this.tween({ targets: label, y: label.y - 12, alpha: 0, delay: 350, duration: 450 }).then(() => label.destroy());

    view.image.setTexture(houseTextureKey(b, houseState({ ...b, hp }), this.lookOf(b)));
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
    // Idle Pokémon breathe slowly; whoever acts moves snappier, which draws the eye to it.
    view.sprite.anims.timeScale = anim === 'Idle' ? 0.55 : 1.35;
    return playAnim(view.sprite, view.species, anim, view.facing, view.inWater ? SUBMERGE : 0);
  }

  /** Plays a one-shot animation, then goes back to Idle. */
  private animateOnce(view: UnitView, anim: PmdAnim): void {
    if (this.animate(view, anim) === 'Idle') return;
    view.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.animate(view, 'Idle'));
  }

  /**
   * Shows or hides the coils of a bind (Wrap): two purple scaly loops around the body that
   * squeeze slowly. Front halves cover the sprite, back halves are hidden behind it.
   */
  private setBound(unitId: string, bound: boolean): void {
    const view = this.views.get(unitId);
    if (!view || view.bound === bound) return;
    view.bound = bound;
    this.tweens.killTweensOf([view.bindBack, view.bindFront]);
    if (!bound) {
      view.bindBack.setVisible(false).clear();
      view.bindFront.setVisible(false).clear();
      return;
    }
    const COIL = { dark: 0x3b2150, body: 0x9a62b8, light: 0xd2a6e6, belly: 0xe8d27a };
    const rx = TILE_W * 0.24;
    const ry = TILE_H * 0.13;
    /** Points of an ellipse arc around the body at height `y` (angles: 0 = right, PI/2 = front). */
    const arc = (y: number, from: number, to: number) => {
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k <= 16; k++) {
        const a = from + ((to - from) * k) / 16;
        pts.push(new Phaser.Math.Vector2(Math.cos(a) * rx, y + Math.sin(a) * ry));
      }
      return pts;
    };
    const back = view.bindBack.clear();
    const front = view.bindFront.clear();
    for (const f of [0.18, 0.42]) {
      const y = -Math.max(6, view.bodyHeight * f);
      // Back half: darker, mostly hidden by the sprite.
      back.lineStyle(3, COIL.dark, 0.9).strokePoints(arc(y, Math.PI, Math.PI * 2));
      // Front half: outline, scaly body, a light ridge on top and belly speckles.
      front.lineStyle(4, COIL.dark).strokePoints(arc(y, 0, Math.PI));
      front.lineStyle(2, COIL.body).strokePoints(arc(y, 0.05, Math.PI - 0.05));
      front.lineStyle(1, COIL.light, 0.9).strokePoints(arc(y - 1, 0.4, Math.PI - 0.4));
      for (let a = 0.45; a < Math.PI - 0.3; a += 0.45) front.fillStyle(COIL.belly).fillRect(Math.round(Math.cos(a) * rx), Math.round(y + Math.sin(a) * ry), 1, 1);
    }
    back.setVisible(true).setScale(1);
    front.setVisible(true).setScale(1);
    // Slow squeeze.
    this.tweens.add({ targets: [view.bindBack, view.bindFront], scaleX: 0.88, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  /** Aqua Ring: a light-blue bubble. Acid Armor: a violet liquid sheen. */
  private drawAura(u: Unit): void {
    const view = this.views.get(u.id);
    if (!view) return;
    const g = view.aura.clear();
    const h = Math.max(20, view.bodyHeight + 6);
    if (u.shielded) {
      g.fillStyle(0x7fd0ff, 0.16).fillEllipse(0, -h / 2 + 2, TILE_W * 0.62, h);
      g.lineStyle(1.5, 0xbfe8ff, 0.9).strokeEllipse(0, -h / 2 + 2, TILE_W * 0.62, h);
      g.fillStyle(0xffffff, 0.8).fillCircle(-7, -h + 9, 1.5);
    }
    if (u.invulnerable) {
      g.fillStyle(0xb15bff, 0.22).fillEllipse(0, -h / 2 + 2, TILE_W * 0.55, h - 4);
      g.lineStyle(1, 0xe3c2ff, 0.8).strokeEllipse(0, -h / 2 + 2, TILE_W * 0.55, h - 4);
    }
    if (u.charged) g.lineStyle(1.5, 0x8e6bff, 0.9).strokeEllipse(0, 0, TILE_W * 0.6, TILE_H * 0.55);
  }

  /** The board changed under a tile (Whirlpool floods it, Rock Slide drops a boulder). */
  private changeTerrain(at: Position, terrain: Terrain): void {
    this.boardImage?.destroy();
    this.boardImage = drawBoard(this, this.state, ORIGIN, GAME_WIDTH, GAME_HEIGHT);
    if (terrain === 'rock') {
      const p = gridToScreen(ORIGIN, at);
      const rock = this.add.image(p.x, p.y, mountainTextureKey(at.x * 7 + at.y)).setOrigin(MOUNTAIN_ORIGIN.x, MOUNTAIN_ORIGIN.y).setDepth(depthOf(at, 3));
      rock.setY(p.y - 40).setAlpha(0);
      void this.tween({ targets: rock, y: p.y, alpha: 1, duration: 220, ease: 'Quad.easeIn' }).then(() => this.cameras.main.shake(120, 0.005));
    }
    for (const u of this.state.units) {
      const v = this.views.get(u.id);
      if (v && u.hp > 0 && samePos(u.pos, at)) {
        const s = surfaceAt(this.state, ORIGIN, at);
        v.container.setPosition(s.x, s.y);
        this.setInWater(v, this.isWater(at));
      }
    }
  }

  /** Moves a unit's view to a new tile: a dash, a jump (leap, toss) or a teleport (swap, Emergency Exit). */
  private async moveView(view: UnitView, from: Position, to: Position, how: 'dash' | 'leap' | 'swap' | 'teleport' | 'toss'): Promise<void> {
    const end = surfaceAt(this.state, ORIGIN, to);
    if (how === 'swap' || how === 'teleport') {
      audio.play('select');
      await this.tween({ targets: view.container, alpha: 0, scaleX: 0.3, duration: 140 });
      view.container.setPosition(end.x, end.y).setDepth(depthOf(to, 5));
      this.setInWater(view, this.isWater(to));
      await this.tween({ targets: view.container, alpha: 1, scaleX: 1, duration: 160 });
      return;
    }
    view.container.setDepth(Math.max(depthOf(from, 5), depthOf(to, 5)) + (how === 'dash' ? 0 : 50));
    if (!this.isWater(to)) this.setInWater(view, false);
    if (how === 'dash') {
      await this.tween({ targets: view.container, x: end.x, y: end.y, duration: 160, ease: 'Quad.easeIn' });
    } else {
      // An arc: the height follows a parabola along the way.
      const start = { x: view.container.x, y: view.container.y };
      const height = how === 'leap' ? 46 : 30;
      const t = { v: 0 };
      await this.tween({
        targets: t,
        v: 1,
        duration: how === 'leap' ? 420 : 300,
        ease: 'Sine.InOut',
        onUpdate: () => {
          const k = t.v;
          view.container.setPosition(start.x + (end.x - start.x) * k, start.y + (end.y - start.y) * k - Math.sin(Math.PI * k) * height);
        },
      });
      this.cameras.main.shake(100, 0.003);
    }
    view.container.setDepth(depthOf(to, 5));
    this.setInWater(view, this.isWater(to));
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
      this.views.get(u.id)?.bar.setStatuses(u.status);
      this.setBound(u.id, !!u.boundBy);
      this.drawAura(u);
      // HP can change outside attacks (Water Absorb at the start of a turn).
      this.views.get(u.id)?.bar.setHp(u.hp, false);
      if (u.side === 'player') {
        this.squad.setHp(u.id, u.hp);
        this.squad.setStatus(u.id, u.acted ? (reachableTiles(this.state, u.id).length ? 'MOVE' : 'DONE') : u.moved ? 'MOVED' : '');
      }
    }
    for (const b of this.state.structures ?? []) this.structureViews.get(b.id)?.bubble.setVisible(!!b.shielded && b.hp > 0);
  }

  // ---------------------------------------------------------------- selection & input

  private select(id: string | null): void {
    if (id && id !== this.selectedId) audio.play('select');
    this.selectedId = id;
    this.armedMove = null;
    this.squad.setSelected(id);
    const unit = id ? getUnit(this.state, id) : null;
    this.movesPanel.show(unit?.species ?? null, unit ? knownMoves(unit) : [], unit ? canAct(this.state, unit.id) && !this.deploying : false);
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
    if (this.deploying) return this.onDeployClick(pos);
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

  // ---------------------------------------------------------------- deployment

  private startDeployment(): void {
    this.deploying = true;
    this.endTurnButton.setLabel('START BATTLE');
    this.turnBox.setGoal('Deploy your team');
    this.drawOverlay();
    void this.banner('DEPLOY YOUR TEAM', '#6fb7ff');
  }

  /** Click a squad member to pick it up, then a zone tile to place it (teammates swap). */
  private onDeployClick(pos: Position): void {
    const clicked = unitAt(this.state, pos);
    if (this.selectedId && canDeploy(this.state, this.selectedId, pos) && clicked?.id !== this.selectedId) {
      const before = this.state;
      this.state = deployUnit(this.state, this.selectedId, pos);
      for (const u of this.state.units) {
        const was = getUnit(before, u.id).pos;
        if (!samePos(was, u.pos)) this.teleportView(u.id, u.pos);
      }
      this.select(null);
      return;
    }
    this.select(clicked?.side === 'player' && clicked.id !== this.selectedId ? clicked.id : null);
  }

  /** Instantly moves a unit view to a tile with a short fade, for deployment. */
  private teleportView(unitId: string, pos: Position): void {
    const view = this.views.get(unitId);
    if (!view) return;
    const p = surfaceAt(this.state, ORIGIN, pos);
    view.container.setPosition(p.x, p.y).setDepth(depthOf(pos, 5)).setAlpha(0);
    this.setInWater(view, this.isWater(pos));
    this.tweens.add({ targets: view.container, alpha: 1, duration: 160 });
  }

  private confirmDeployment(): void {
    this.deploying = false;
    this.select(null);
    this.endTurnButton.setLabel('END TURN');
    this.updateTurnLabel();
    // The wild Pokémon make the first move: they close in and telegraph their attacks.
    void this.enemyPhase(true);
  }

  private endTurn(): void {
    if (this.deploying && !this.busy) return this.confirmDeployment();
    if (this.busy || this.over) return;
    this.lastMove = null;
    void this.endPlayerTurn();
  }

  /** End of the player's turn: your Pokémon's statuses tick (poison, binds), then the enemy phase. */
  private async endPlayerTurn(): Promise<void> {
    this.busy = true;
    this.select(null);
    await this.playStatusTicks('player');
    if (this.checkEnd()) return;
    await this.enemyPhase(false);
  }

  /** Poison damage and status countdowns for `side`, with labels; KOs fall. */
  private async playStatusTicks(side: 'player' | 'wild'): Promise<void> {
    const { state, ticks } = endOfTurnStatuses(this.state, side);
    this.state = state;
    for (const t of ticks) {
      const view = this.views.get(t.unitId);
      if (!view) continue;
      if (t.kind === 'damage') {
        this.hurt(t.unitId, t.hp, 1, [STATUS_STYLE[t.status].short]);
        if (t.hp <= 0) this.knockOut(t.unitId, view);
        await this.wait(320);
      } else {
        this.floatLabel(view, `${STATUS_STYLE[t.status].short} OVER`, '#c8cdd8');
      }
    }
    this.refreshUnitStates();
  }

  private floatLabel(view: UnitView, text: string, color: string): void {
    const label = this.add
      .text(view.container.x, view.container.y + view.barOffset - 12, text, textStyle(8, color, { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 2 }))
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH + 1);
    void this.tween({ targets: label, y: label.y - 12, alpha: 0, delay: 300, duration: 450 }).then(() => label.destroy());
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
      // The environment strikes first (marked tiles), then the wild Pokémon's telegraphed attacks.
      if (this.state.event) {
        const { state: struck, events } = resolveEvent(this.state);
        if (events.length) await this.banner(EVENT_INFO[this.state.event.kind].name.toUpperCase(), '#ffd25a');
        this.state = struck;
        for (const e of events) await this.playEvent(e);
        for (const u of this.state.units) {
          const v = this.views.get(u.id);
          if (u.hp <= 0 && v) this.knockOut(u.id, v);
        }
        this.refreshUnitStates();
        this.drawOverlay();
        if (this.checkEnd()) return;
      }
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

    // Board cleared but more are coming: bring them in now rather than leave the player idle.
    const hurried = hurryReinforcements(this.state);
    if (hurried !== this.state) {
      const { state: arrived, results: early } = advanceSpawns(hurried);
      this.state = arrived;
      for (const r of early) {
        this.removeSpawnMarker(r.spawn.id);
        if (r.kind === 'emerged') await this.emerge(getUnit(this.state, r.unitId));
        else await this.blockSpawn(r.blockerId, r.hp, r.spawn);
      }
      if (this.checkEnd()) return;
    }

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
      // Instant moves (Wrap) land right away, before the player's turn.
      if (plan.instant && plan.intent) {
        this.state = plan.instant.before;
        await this.playAttack(plan.unitId, plan.intent.moveId as MoveId, getUnit(plan.instant.before, plan.unitId).pos, plan.instant.target, { state: plan.instant.after, events: plan.instant.events, effects: plan.instant.effects });
        this.refreshUnitStates();
        continue;
      }
      const target = plan.intent && intentTarget(planned, plan.intent);
      if (view && target) {
        // Turn to face the telegraphed target.
        view.facing = lineDirection(getUnit(planned, plan.unitId).pos, target) ?? view.facing;
        this.animate(view, 'Idle');
      }
    }
    // End of the wild turn: their statuses tick. A Pokémon that faints drops its telegraphed attack.
    this.state = planned;
    await this.playStatusTicks('wild');
    if (this.checkEnd()) return;
    this.state = startTurn(nextTurn(this.state), 'player');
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
    audio.play('spawn');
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
    audio.play(result === 'VICTORY' ? 'victory' : 'defeat');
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
    const { run: after, money, offers, fainted, bonus } = applyBattle(run, this.node, this.state, won);
    setRun(this, after);
    if (after.status !== 'active') this.scene.start('choice', { mode: 'end' } satisfies ChoiceSetup);
    else this.scene.start('choice', { mode: 'reward', node: this.node, money, offers, fainted, bonus } satisfies ChoiceSetup);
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
    audio.play('turn');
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
    this.endTurnButton?.setHighlight(!this.busy && !this.over && !this.deploying && this.noActionsLeft());
  }

  /** True when none of your Pokémon can still move or attack this turn. */
  private noActionsLeft(): boolean {
    return this.state.units
      .filter((u) => u.side === 'player' && u.hp > 0)
      .every((u) => !canAct(this.state, u.id) && reachableTiles(this.state, u.id).length === 0);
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
      audio.play('step');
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
    audio.attack(move.type, move.damage >= 3);
    await this.wait(220);

    // Each move has its own effect (beam, bolt, lob, slash, bite, shockwave...).
    const hitTile = result.effects[0]?.at ?? target;
    await playMoveVfx(
      {
        scene: this,
        depth: UI_DEPTH - 1,
        from: surfaceAt(this.state, ORIGIN, from),
        hit: surfaceAt(this.state, ORIGIN, hitTile),
        target: surfaceAt(this.state, ORIGIN, target),
        around: (['up', 'down', 'left', 'right'] as const)
          .map((d) => step(from, d))
          .filter((p) => p.x >= 0 && p.y >= 0 && p.x < this.state.width && p.y < this.state.height)
          .map((p) => surfaceAt(this.state, ORIGIN, p)),
        shotHeight: SHOT_HEIGHT,
      },
      move,
    );

    this.state = result.state;
    for (const event of result.events) await this.playEvent(event);
    for (const u of this.state.units) {
      const v = this.views.get(u.id);
      if (u.hp <= 0 && v) this.knockOut(u.id, v);
    }
    await this.wait(200);
  }

  /** Effectiveness and defense tags for a damage event, e.g. ["SUPER", "BARRIER"]. */
  private damageTags(e: Extract<BattleEvent, { kind: 'damage' }>): string[] {
    const tags: string[] = [];
    if (e.cause === 'splash') return ['SPLASH'];
    if (e.cause === 'retaliate') return ['RETALIATE'];
    if (e.cause === 'earthshaker') return ['EARTHSHAKER'];
    if (e.cause === 'invulnerable') return ['ACID ARMOR'];
    if (e.effectiveness === 'super') tags.push('SUPER');
    if (e.effectiveness === 'resisted') tags.push('RESIST');
    if (e.effectiveness === 'immune') tags.push('IMMUNE');
    if (e.reducedBy) tags.push(e.reducedBy.toUpperCase());
    return tags;
  }

  /** Floating "-N" with optional tags above a unit. */
  private damageLabel(x: number, y: number, amount: number, tags: readonly string[]): Phaser.GameObjects.Text {
    const color = tags.includes('SUPER') ? '#ffb347' : amount === 0 ? '#c8cdd8' : '#ff6a5c';
    const text =
      tags.includes('IMMUNE') && amount === 0
        ? 'IMMUNE'
        : amount === 0 && tags.length > 0
          ? tags.join(' ')
          : [`-${amount}`, tags.join(' ')].filter(Boolean).join('\n');
    return this.add
      .text(x, y, text, textStyle(9, color, { fontStyle: 'bold', align: 'center', stroke: '#0b0d12', strokeThickness: 2 }))
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH + 1);
  }

  private hurt(unitId: string, hp: number, amount: number, tags: readonly string[] = []): void {
    audio.play(tags.includes('SUPER') ? 'superHit' : amount === 0 ? 'weakHit' : 'hit');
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
    if (e.kind === 'status') {
      const v = this.views.get(e.unitId);
      if (v) {
        audio.play(e.immune ? 'weakHit' : 'status');
        const label = e.immune ? 'IMMUNE' : `${STATUS_NAMES[e.status]} ${e.turns}`;
        this.floatLabel(v, label, e.immune ? '#c8cdd8' : STATUS_STYLE[e.status].css);
        v.bar.setStatuses(getUnit(this.state, e.unitId).status);
      }
      await this.wait(200);
      return;
    }
    if (e.kind === 'terrain') {
      audio.play('bump');
      this.changeTerrain(e.at, e.terrain);
      await this.wait(160);
      return;
    }
    if (e.kind === 'embers') {
      audio.play('status');
      this.drawEmbers();
      await this.wait(150);
      return;
    }
    if (e.kind === 'shield') {
      audio.play(e.broken ? 'weakHit' : 'status');
      if (e.unitId) {
        const v = this.views.get(e.unitId);
        if (v) this.floatLabel(v, e.broken ? 'BLOCKED' : 'SHIELD', '#bfe8ff');
      }
      this.refreshUnitStates();
      await this.wait(200);
      return;
    }
    const view = this.views.get(e.unitId);
    if (!view) return;
    switch (e.kind) {
      case 'relocate':
        await this.moveView(view, e.from, e.to, e.how);
        if (e.how === 'teleport') this.floatLabel(view, 'EMERGENCY EXIT', '#c79bff');
        return;
      case 'flip':
        audio.play('status');
        this.floatLabel(view, 'CONFUSED', '#ff9ad5');
        view.facing = OPPOSITE[view.facing];
        this.animate(view, 'Idle');
        this.drawOverlay();
        await this.wait(200);
        return;
      case 'buff':
        audio.play('status');
        this.floatLabel(view, e.buff === 'invulnerable' ? 'ACID ARMOR' : 'POWER UP', e.buff === 'invulnerable' ? '#e3c2ff' : '#b3a0ff');
        this.refreshUnitStates();
        await this.wait(200);
        return;
      case 'damage':
        this.hurt(e.unitId, e.hp, e.amount, this.damageTags(e));
        await this.wait(260);
        return;
      case 'push': {
        if (e.toss) {
          await this.moveView(view, e.from, e.to, 'toss');
          return;
        }
        const to = surfaceAt(this.state, ORIGIN, e.to);
        view.container.setDepth(Math.max(depthOf(e.from, 5), depthOf(e.to, 5)));
        if (!this.isWater(e.to)) this.setInWater(view, false);
        await this.tween({ targets: view.container, x: to.x, y: to.y, duration: 140, ease: 'Quad.easeOut' });
        view.container.setDepth(depthOf(e.to, 5));
        this.setInWater(view, this.isWater(e.to));
        return;
      }
      case 'bump': {
        audio.play('bump');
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
        this.hurt(e.unitId, e.hp, e.amount);
        if (e.other) this.hurt(e.other.unitId, e.other.hp, e.amount);
        if (e.structure) await this.hitStructure(e.structure.structureId, e.structure.hp, e.amount);
        await this.wait(260);
        return;
      }
    }
  }

  private knockOut(unitId: string, view: UnitView): void {
    audio.play('ko');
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
    for (const [id, view] of this.structureViews) {
      const b = this.state.structures?.find((x) => x.id === id);
      const preview = hpAfter.get(id);
      const threatened = preview !== undefined && b !== undefined && preview < b.hp;
      const hovered = !!(b && this.hovered && samePos(b.pos, this.hovered));
      view.bar.setPreview(preview ?? null);
      view.bar.setVisible(!!b && b.hp > 0 && (hovered || threatened));
    }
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
      if (e.kind === 'status') {
        const set = tagsByUnit.get(e.unitId) ?? new Set<string>();
        set.add(e.immune ? 'IMMUNE' : STATUS_STYLE[e.status].short);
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
      if (e.kind === 'relocate') this.drawArrow(e.from, e.to, 0x9fd0ff, false);
      if (e.kind === 'bump') this.drawArrow(e.at, step(e.at, e.dir), 0xff5a4a, true);
    }
    for (const b of after.structures ?? []) {
      const before = this.state.structures?.find((x) => x.id === b.id)?.hp ?? b.hp;
      if (b.hp < before) {
        const p = gridToScreen(ORIGIN, b.pos);
        this.previewLabels.push(
          this.add
            .text(p.x, p.y - houseTop(this.lookOf(b)) - 12, `-${before - b.hp}`, textStyle(9, '#ffd25a', { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 2 }))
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
    g.lineStyle(1, DANGER.edge, 0.95).strokePoints(vecs, true);
    // The hatching is drawn by the hatch layer, which scrolls it down in small steps.
    this.hatchTiles.push(pts);
    this.drawHatch();
  }

  /** Horizontal hatching on every danger tile, offset by the current scroll phase. */
  private drawHatch(): void {
    const g = this.hatchG;
    g.clear();
    g.lineStyle(1, DANGER.hatch, 0.8);
    for (const pts of this.hatchTiles) {
      const ys = pts.map((p) => p.y);
      for (let y = Math.ceil(Math.min(...ys)) + 0.5 + this.hatchPhase; y < Math.max(...ys) - 1; y += HATCH_SPACING) {
        const xs: number[] = [];
        pts.forEach((a, i) => {
          const b = pts[(i + 1) % pts.length]!;
          if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
        });
        if (xs.length >= 2) g.lineBetween(Math.min(...xs) + 1, y, Math.max(...xs) - 1, y);
      }
    }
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
        if (e.kind === 'relocate') this.drawArrow(e.from, e.to, 0x9fd0ff, false, g);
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

  /** Lava embers: an orange glow with sparks on each tile that burns. */
  private drawEmbers(): void {
    const g = this.embersG.clear();
    for (const e of this.state.embers ?? []) {
      const c = surfaceAt(this.state, ORIGIN, e.pos);
      const d = [
        { x: c.x, y: c.y - TILE_H / 2 + 3 },
        { x: c.x + TILE_W / 2 - 4, y: c.y },
        { x: c.x, y: c.y + TILE_H / 2 - 3 },
        { x: c.x - TILE_W / 2 + 4, y: c.y },
      ];
      g.fillStyle(0xff6a1f, 0.22 + 0.12 * e.turns).fillPoints(d.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
      g.lineStyle(1, 0xffb347, 0.8).strokePoints(d.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
      for (const [dx, dy] of [[-6, 1], [4, -3], [7, 3], [-2, 5]] as const) g.fillStyle(0xffe08a).fillRect(c.x + dx, c.y + dy, 1, 1);
    }
  }

  /** Objective and event: the HUD lines, the props on the board and the tiles the event will hit. */
  private drawMission(): void {
    const s = this.state;
    const lines: string[] = [];
    if (s.objective) {
      const status = objectiveStatus(s);
      const mark = status === 'done' ? ' ✓' : status === 'failed' ? ' ✗' : '';
      lines.push(`BONUS · ${objectiveText(s.objective, (sp) => speciesInfo(sp).name)}${mark}`);
    }
    if (s.event) {
      const dir = s.event.kind === 'wind' && s.event.dir ? ` (${s.event.dir})` : '';
      lines.push(`EVENT · ${EVENT_INFO[s.event.kind].name}${dir}`);
    }
    if (s.pokeball && !s.pokeball.picked) lines.push('A Poké Ball lies on the board!');
    this.missionText.setText(lines.join('\n'));
    this.missionText.setColor(s.objective && objectiveStatus(s) === 'failed' ? '#8a95a8' : '#ffe066');

    const g = this.propsG.clear();
    const o0 = s.objective;
    const diamond = (pos: Position, inset = 3) => {
      const c = surfaceAt(s, ORIGIN, pos);
      return [
        new Phaser.Math.Vector2(c.x, c.y - TILE_H / 2 + inset),
        new Phaser.Math.Vector2(c.x + TILE_W / 2 - inset, c.y),
        new Phaser.Math.Vector2(c.x, c.y + TILE_H / 2 - inset),
        new Phaser.Math.Vector2(c.x - TILE_W / 2 + inset, c.y),
      ];
    };
    // Announce pick-ups once: the Poké Ball, the freed Pokémon.
    const announce = (key: string, pos: Position | undefined, text: string) => {
      if (this.announced.has(key) || !pos) return;
      const who = s.units.find((u) => u.side === 'player' && u.hp > 0 && samePos(u.pos, pos));
      const v = who && this.views.get(who.id);
      if (!v) return;
      this.announced.add(key);
      audio.play('levelUp');
      this.floatLabel(v, text, '#ffe066');
    };
    if (s.pokeball?.picked) announce('ball', s.pokeball.pos, 'POKÉ BALL!');
    if (o0?.kind === 'rescue' && objectiveStatus(s) === 'done') announce('cage', o0.pos, 'FREED!');

    // Tiles the event hits next turn.
    const EVENT_COLOR: Record<string, number> = { tide: 0x4aa3df, storm: 0xffe066, rockfall: 0xa07850, wildfire: 0xff7a2f };
    for (const pos of s.event?.marked ?? []) {
      const color = EVENT_COLOR[s.event!.kind] ?? 0xffffff;
      g.fillStyle(color, 0.25).fillPoints(diamond(pos), true);
      g.lineStyle(1.5, color, 0.95).strokePoints(diamond(pos), true);
      const c = surfaceAt(s, ORIGIN, pos);
      g.fillStyle(color).fillTriangle(c.x - 3, c.y - 1, c.x + 3, c.y - 1, c.x, c.y + 3);
    }
    // Cage around the Pokémon to free.
    const o = s.objective;
    if (o?.kind === 'rescue' && o.pos) {
      const freed = objectiveStatus(s) === 'done';
      this.cageImage?.setVisible(!freed);
      if (!freed) {
        const c = surfaceAt(s, ORIGIN, o.pos);
        g.lineStyle(1.5, 0x8a95a8).strokeRect(c.x - 10, c.y - 22, 20, 20);
        for (let x = -6; x <= 6; x += 4) g.lineBetween(c.x + x, c.y - 22, c.x + x, c.y - 2);
      }
    }
    // Poké Ball out of the way.
    if (s.pokeball && !s.pokeball.picked) {
      const c = surfaceAt(s, ORIGIN, s.pokeball.pos);
      g.fillStyle(0x0b0d12).fillCircle(c.x, c.y - 4, 5.5);
      g.fillStyle(0xe8453c).slice(c.x, c.y - 4, 4.5, Math.PI, 0, false).fillPath();
      g.fillStyle(0xf4f4f4).slice(c.x, c.y - 4, 4.5, 0, Math.PI, false).fillPath();
      g.lineStyle(1, 0x0b0d12).lineBetween(c.x - 4.5, c.y - 4, c.x + 4.5, c.y - 4);
      g.fillStyle(0xf4f4f4).fillCircle(c.x, c.y - 4, 1.4);
    }
    // Landmark to protect: a star above it. Pack leader: a crown.
    if (o?.kind === 'landmark') {
      const b = s.structures?.find((x) => x.id === o.target);
      if (b && b.hp > 0) {
        const p = gridToScreen(ORIGIN, b.pos);
        this.star(g, p.x, p.y - houseTop(this.lookOf(b)) - 8, 0x5fd34a);
      }
    }
    if (o?.kind === 'leader') {
      const v = this.views.get(o.target ?? '');
      if (v && objectiveStatus(s) !== 'done') this.star(g, v.container.x, v.container.y + v.barOffset - 10, 0xffc83d);
    }
  }

  /** The landmark to protect is drawn as a Pokémon Center. */
  private lookOf(b: Structure): HouseLook {
    const o = this.state.objective;
    return o?.kind === 'landmark' && o.target === b.id ? 'center' : b.kind;
  }

  private star(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number): void {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 2 : 4.5;
      return new Phaser.Math.Vector2(x + Math.cos(a) * r, y + Math.sin(a) * r);
    });
    g.fillStyle(0x0b0d12).fillCircle(x, y, 5.5);
    g.fillStyle(color).fillPoints(pts, true);
  }

  private drawOverlay(): void {
    const g = this.overlay;
    g.clear();
    this.drawEmbers();
    this.drawMission();
    this.hatchTiles = [];
    this.hatchG.clear();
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
    if (this.deploying) {
      for (const p of deployTiles(this.state)) {
        // Blue stands out against the grass.
        this.fillTile(g, p, 0x2f7de0, 0.4);
        this.strokeTile(g, p, 0x9fd0ff, 0.9);
      }
      if (this.selectedId) this.strokeTile(g, getUnit(this.state, this.selectedId).pos, 0xffe066);
      if (this.hovered) this.strokeTile(g, this.hovered, 0xffffff, 0.9);
      return this.applyHpPreview(hpAfter);
    }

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
